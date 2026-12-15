import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import {
  IDENTITY_CHECK_IN_MESSAGE,
  IDENTITY_PROVIDER,
  IDENTITY_QR_MESSAGE,
  identityAllowsCheckIn,
  identityAllowsQr,
  identityAuditMetadata,
  identityResultMessage,
  identityStatusLabel,
  isNinShape,
  mapPremblyOutcome,
  verifiedNameMatchesVisitor,
  type IdentityStatusLabel,
  type IdentityVerificationStatus,
} from "@/lib/rack-centre/identity";
import { PolicyError } from "@/lib/server/errors/policy.errors";
import { verifyNinBasic } from "@/lib/rack-centre/prembly-nin-basic";
import {
  decideInvitationAccess,
  hashInvitationToken,
  PRECHECK_INVALID_MESSAGE,
} from "@/lib/rack-centre/precheckin-token";
import { ServiceError } from "@/lib/services/errors";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

export interface IdentitySnapshot {
  status: IdentityStatusLabel;
  provider: string | null;
  reference: string | null;
  checkedAt: string | null;
}

export const IDENTITY_NOT_STARTED: IdentitySnapshot = {
  status: "Not started",
  provider: null,
  reference: null,
  checkedAt: null,
};

function toSnapshot(row: {
  status: IdentityVerificationStatus;
  provider: string;
  reference: string | null;
  checkedAt: Date | null;
} | null): IdentitySnapshot {
  if (!row || row.status === "NOT_STARTED") {
    return IDENTITY_NOT_STARTED;
  }
  return {
    status: identityStatusLabel(row.status),
    provider: row.provider,
    reference: row.reference,
    checkedAt: row.checkedAt ? row.checkedAt.toISOString() : null,
  };
}

export async function identityRequired(organizationId: string) {
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId },
    select: { identityVerificationRequired: true },
  });
  return settings?.identityVerificationRequired ?? false;
}

export async function visitorIdentitySnapshot(
  organizationId: string,
  visitorId: string,
): Promise<IdentitySnapshot> {
  const row = await prisma.identityVerification.findUnique({
    where: { organizationId_visitorId: { organizationId, visitorId } },
    select: { status: true, provider: true, reference: true, checkedAt: true },
  });
  return toSnapshot(row);
}

export async function identityByVisitorId(organizationId: string, visitorIds: string[]) {
  const map = new Map<string, IdentitySnapshot>();
  if (visitorIds.length === 0) {
    return map;
  }
  const rows = await prisma.identityVerification.findMany({
    where: { organizationId, visitorId: { in: visitorIds } },
    select: {
      visitorId: true,
      status: true,
      provider: true,
      reference: true,
      checkedAt: true,
    },
  });
  for (const row of rows) {
    map.set(row.visitorId, toSnapshot(row));
  }
  return map;
}

export async function identityBlocksQr(organizationId: string, visitorId: string) {
  if (!(await isRackCentrePocEnabled(organizationId))) {
    return false;
  }
  const required = await identityRequired(organizationId);
  if (!required) {
    return false;
  }
  const row = await prisma.identityVerification.findUnique({
    where: { organizationId_visitorId: { organizationId, visitorId } },
    select: { status: true },
  });
  return !identityAllowsQr({
    required: true,
    status: row?.status ?? "NOT_STARTED",
  });
}

/** Server-side check-in gate aligned with reception and kiosk confirmation rules. */
export async function assertIdentityForCheckIn(
  ctx: TenantContext,
  target: { visitorId: string },
) {
  if (!(await isRackCentrePocEnabled(ctx.organizationId))) {
    return;
  }
  const required = await identityRequired(ctx.organizationId);
  const row = await prisma.identityVerification.findUnique({
    where: {
      organizationId_visitorId: {
        organizationId: ctx.organizationId,
        visitorId: target.visitorId,
      },
    },
    select: { status: true },
  });
  const allowed = identityAllowsCheckIn({
    required,
    status: row?.status ?? "NOT_STARTED",
  });
  if (!allowed) {
    throw new PolicyError("IDENTITY_REQUIRED", IDENTITY_CHECK_IN_MESSAGE);
  }
}

export async function getVisitorIdentity(ctx: TenantContext, visitorId: string) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  if (!(await isRackCentrePocEnabled(ctx.organizationId))) {
    throw new ServiceError("RACK_CENTRE_DISABLED", "Rack Centre POC is not enabled for this organization");
  }
  const visitor = await prisma.visitor.findFirst({
    where: { id: visitorId, organizationId: ctx.organizationId },
    select: { id: true },
  });
  if (!visitor) {
    throw new ServiceError("VISITOR_NOT_FOUND", "Visitor not found");
  }
  return {
    identity: await visitorIdentitySnapshot(ctx.organizationId, visitorId),
    identityRequired: await identityRequired(ctx.organizationId),
  };
}

function auditAction(status: IdentityVerificationStatus) {
  switch (status) {
    case "VERIFIED":
      return "IDENTITY_VERIFICATION_VERIFIED";
    case "FAILED":
      return "IDENTITY_VERIFICATION_FAILED";
    case "PENDING":
      return "IDENTITY_VERIFICATION_PENDING";
    case "MANUAL_REVIEW":
      return "IDENTITY_VERIFICATION_REVIEW";
    default:
      return "IDENTITY_VERIFICATION_PENDING";
  }
}

export async function verifyPreCheckInIdentity(
  token: string,
  number: string,
): Promise<
  | { ok: true; identity: IdentitySnapshot; message: string }
  | { ok: false; code: string; message: string }
> {
  if (!isNinShape(number)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Enter the 11-digit identity number. It is not stored.",
    };
  }

  const tokenHash = hashInvitationToken(token);
  const row = await prisma.preCheckIn.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      organizationId: true,
      visitorId: true,
      status: true,
      revokedAt: true,
      expiresAt: true,
      qrExpiresAt: true,
      requestVisitor: { select: { visitId: true } },
    },
  });
  if (!row || !(await isRackCentrePocEnabled(row.organizationId))) {
    return { ok: false, code: "PRECHECK_INVALID", message: PRECHECK_INVALID_MESSAGE };
  }
  const access = decideInvitationAccess(row, new Date());
  if (!access.ok) {
    return { ok: false, code: access.code, message: access.message };
  }

  const visitor = await prisma.visitor.findFirst({
    where: {
      id: row.visitorId,
      organizationId: row.organizationId,
      isActive: true,
      deletedAt: null,
    },
    select: {
      firstName: true,
      lastName: true,
    },
  });

  if (!visitor) {
    return {
      ok: false,
      code: "VISITOR_NOT_FOUND",
      message: "The registered visitor could not be found.",
    };
  }

  const now = new Date();
  const outcome = await verifyNinBasic(number);
  const mapped = mapPremblyOutcome(outcome);

  if (mapped.status === "VERIFIED") {
    const matches = verifiedNameMatchesVisitor(
      outcome.verifiedName ?? null,
      visitor,
    );

    if (!matches) {
      mapped.status = "MANUAL_REVIEW";
    }
  };
  const responseCode = mapped.responseCode?.slice(0, 8) ?? null;
  const saved = await prisma.identityVerification.upsert({
    where: {
      organizationId_visitorId: {
        organizationId: row.organizationId,
        visitorId: row.visitorId,
      },
    },
    create: {
      organizationId: row.organizationId,
      visitorId: row.visitorId,
      visitId: row.requestVisitor.visitId,
      provider: IDENTITY_PROVIDER,
      status: mapped.status,
      reference: mapped.reference,
      responseCode,
      checkedAt: now,
    },
    update: {
      visitId: row.requestVisitor.visitId,
      provider: IDENTITY_PROVIDER,
      status: mapped.status,
      reference: mapped.reference,
      responseCode,
      checkedAt: now,
    },
  });

  await writeAuditLog({
    organizationId: row.organizationId,
    actorId: null,
    action: auditAction(saved.status),
    resourceType: "identity_verification",
    resourceId: saved.id,
    metadata: identityAuditMetadata({
      status: saved.status,
      reference: saved.reference,
      responseCode,
    }),
  });

  const message = identityResultMessage(saved.status);

  return {
    ok: true,
    identity: toSnapshot(saved),
    message,
  };
}

export { IDENTITY_QR_MESSAGE };
