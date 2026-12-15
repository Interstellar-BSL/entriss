import type { Prisma, PreCheckIn, PreCheckInStatus } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import {
  completionPercentage,
  preCheckDraftProblems,
  sanitizePreCheckDraft,
} from "@/lib/rack-centre/precheckin-draft";
import { projectRequestVisitor } from "@/lib/rack-centre/visit-projection.service";
import {
  decideInvitationAccess,
  generateInvitationToken,
  hashInvitationToken,
  invitationExpiry,
  resolveInvitationStatus,
  PRECHECK_INVALID_MESSAGE,
  type InvitationAccessDecision,
} from "@/lib/rack-centre/precheckin-token";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { syncPreCheckInHse, visitorHseSnapshot } from "@/lib/rack-centre/hse.service";
import {
  IDENTITY_QR_MESSAGE,
  identityBlocksQr,
  identityRequired,
  visitorIdentitySnapshot,
  type IdentitySnapshot,
} from "@/lib/rack-centre/identity.service";
import { sendArrivalQrEmail } from "@/lib/rack-centre/arrival-qr-email";
import { sendPreCheckInInvitationEmail } from "@/lib/rack-centre/invitation-email";
import {
  RETURNING_AUDIT,
  assessReturningVisitor,
  prefillVisitorProfile,
  readVisitorDesignation,
  type ReturningAssessment,
} from "@/lib/rack-centre/returning-visitor";
import { storedImageUrl } from "@/lib/rack-centre/stored-image";
import { issueVisitQrAfterPreCheckIn } from "@/lib/services/qr.service";
import { recordVisitEvent } from "@/lib/services/internal/visit-events";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";
import type { PreCheckInDraft } from "@/components/rack-centre/precheckin/types";

import { AccessRequestNotFoundError, ServiceError } from "@/lib/services/errors";

const visitorSelect = {
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  company: true,
  photoUrl: true,
  isActive: true,
  deletedAt: true,
} as const;

export interface PreCheckInView {
  reference: string | null;
  company: string | null;
  host: string | null;
  location: string | null;
  status: PreCheckInStatus;
  currentStep: number;
  completionPercentage: number;
  draft: PreCheckInDraft;
  qrAvailable: boolean;
  expiresAt: string;
  hse: {
    status: string;
    title: string;
    courseVersion: string;
    validityDays: number;
    completedAt: string | null;
    validUntil: string | null;
  } | null;
  identity: IdentitySnapshot;
  identityRequired: boolean;
  returning: {
    recognised: boolean;
    identityReuse: ReturningAssessment["identityReuse"];
    hseReuse: boolean;
    hseValidUntil: string | null;
  };
}

export type LoadedPreCheckIn =
  | { ok: true; view: PreCheckInView }
  | { ok: false; decision: InvitationAccessDecision & { ok: false } };

function deniedAccess(
  decision: InvitationAccessDecision,
): Extract<InvitationAccessDecision, { ok: false }> {
  if (!decision.ok) {
    return decision;
  }
  return { ok: false, code: "PRECHECK_INVALID", message: PRECHECK_INVALID_MESSAGE };
}

function asDraftJson(draft: PreCheckInDraft): Prisma.InputJsonValue {
  return { ...draft } as unknown as Prisma.InputJsonValue;
}

function personName(visitor: { firstName: string; lastName: string }) {
  return `${visitor.firstName} ${visitor.lastName}`.trim();
}

async function recordReturningAudit(
  row: {
    id: string;
    organizationId: string;
    visitorId: string;
    accessRequest: { reference: string | null; odooId: string };
  },
  view: PreCheckInView,
) {
  if (!view.returning.recognised && view.returning.identityReuse !== "reverify") {
    return;
  }
  const existing = await prisma.auditLog.findFirst({
    where: {
      organizationId: row.organizationId,
      resourceType: "pre_check_in",
      resourceId: row.id,
      action: { in: Object.values(RETURNING_AUDIT) },
    },
    select: { id: true },
  });
  if (existing) {
    return;
  }
  const metadata = {
    visitorId: row.visitorId,
    reference: row.accessRequest.reference || row.accessRequest.odooId,
  };
  const write = (action: string, extra?: Record<string, string | null>) =>
    writeAuditLog({
      organizationId: row.organizationId,
      action,
      resourceType: "pre_check_in",
      resourceId: row.id,
      metadata: { ...metadata, ...extra },
    });
  if (view.returning.recognised) {
    await write(RETURNING_AUDIT.recognised);
  }
  if (view.returning.hseReuse) {
    await write(RETURNING_AUDIT.hseReused, { validUntil: view.returning.hseValidUntil });
  }
  if (view.returning.identityReuse === "reuse") {
    await write(RETURNING_AUDIT.identityReused, {
      provider: view.identity.provider,
      status: view.identity.status,
    });
  }
  if (view.returning.identityReuse === "reverify") {
    await write(RETURNING_AUDIT.reverificationRequired, { status: view.identity.status });
  }
}

function qrIsAvailable(row: Pick<PreCheckIn, "status" | "qrToken" | "qrExpiresAt">, now: Date) {
  return (
    row.status === "COMPLETED" &&
    Boolean(row.qrToken) &&
    (!row.qrExpiresAt || row.qrExpiresAt.getTime() > now.getTime())
  );
}

async function findByToken(token: string) {
  const tokenHash = hashInvitationToken(token);
  return prisma.preCheckIn.findUnique({
    where: { tokenHash },
    include: {
      accessRequest: {
        select: {
          reference: true,
          odooId: true,
          companyName: true,
          hostLabel: true,
          locationCode: true,
          organizationId: true,
          rawSnapshot: true,
        },
      },
      visitor: { select: visitorSelect },
      requestVisitor: { select: { id: true, visitId: true } },
    },
  });
}

async function touchAccess(id: string) {
  await prisma.preCheckIn.update({
    where: { id },
    data: { lastAccessedAt: new Date() },
  });
}

async function present(
  row: Parameters<typeof toView>[0] & {
    organizationId: string;
    visitorId: string;
    requestVisitor: { visitId: string | null };
    visitor: { email: string | null };
    accessRequest: { rawSnapshot: unknown };
  },
  now: Date,
): Promise<PreCheckInView> {
  const [hse, identity, required, priorCompleted, priorCheckIns, exception] = await Promise.all([
    visitorHseSnapshot(row.organizationId, row.visitorId, now).catch(() => null),
    visitorIdentitySnapshot(row.organizationId, row.visitorId).catch(() => null),
    identityRequired(row.organizationId).catch(() => false),
    prisma.preCheckIn.count({
      where: {
        organizationId: row.organizationId,
        visitorId: row.visitorId,
        id: { not: row.id },
        status: "COMPLETED",
        revokedAt: null,
      },
    }),
    prisma.visit.count({
      where: {
        organizationId: row.organizationId,
        visitorId: row.visitorId,
        checkedInAt: { not: null },
        ...(row.requestVisitor.visitId ? { id: { not: row.requestVisitor.visitId } } : {}),
      },
    }),
    prisma.registrationException.findFirst({
      where: {
        organizationId: row.organizationId,
        visitorId: row.visitorId,
        designation: { not: null },
      },
      orderBy: { createdAt: "desc" },
      select: { designation: true },
    }),
  ]);
  const designation =
    readVisitorDesignation(row.accessRequest.rawSnapshot, row.visitor.email) ||
    exception?.designation?.trim().slice(0, 120) ||
    "";
  const assessment = assessReturningVisitor({
    priorCompletedPreCheckIns: priorCompleted,
    priorCheckIns,
    identityStatus: identity?.status ?? null,
    hseDisplayStatus: hse?.status ?? null,
  });
  return toView(row, now, { hse, identity, required, assessment, designation });
}

function toView(
  row: PreCheckIn & {
    accessRequest: {
      reference: string | null;
      odooId: string;
      companyName: string | null;
      hostLabel: string | null;
      locationCode: string | null;
    };
    visitor: {
      firstName: string;
      lastName: string;
      email: string | null;
      phone: string | null;
      company: string | null;
      photoUrl?: string | null;
    };
  },
  now: Date,
  extras: {
    hse: PreCheckInView["hse"];
    identity: IdentitySnapshot | null;
    required: boolean;
    assessment: ReturningAssessment;
    designation: string;
  },
): PreCheckInView {
  const reference = row.accessRequest.reference || row.accessRequest.odooId;
  const draft = prefillVisitorProfile(sanitizePreCheckDraft(row.draftData, reference), {
    visitorName: personName(row.visitor),
    email: row.visitor.email ?? "",
    phone: row.visitor.phone ?? "",
    company: row.visitor.company ?? row.accessRequest.companyName ?? "",
    designation: extras.designation,
  });
  const profilePhoto = storedImageUrl(row.visitor.photoUrl);
  if (!storedImageUrl(draft.photoDataUrl) && profilePhoto) {
    draft.photoDataUrl = profilePhoto;
    draft.photoName = draft.photoName || "Profile photo on file";
  }
  draft.step = row.currentStep;
  draft.submitted = row.status === "COMPLETED";
  return {
    reference,
    company: row.accessRequest.companyName,
    host: row.accessRequest.hostLabel,
    location: row.accessRequest.locationCode,
    status: row.status,
    currentStep: row.currentStep,
    completionPercentage: row.completionPercentage,
    draft,
    qrAvailable: qrIsAvailable(row, now),
    expiresAt: row.expiresAt.toISOString(),
    hse: extras.hse,
    identity: extras.identity ?? {
      status: "Not started",
      provider: null,
      reference: null,
      checkedAt: null,
    },
    identityRequired: extras.required,
    returning: {
      recognised: extras.assessment.returning,
      identityReuse: extras.assessment.identityReuse,
      hseReuse: extras.assessment.hseReuse,
      hseValidUntil: extras.hse?.validUntil ?? null,
    },
  };
}

async function accessDecision(token: string, now = new Date()) {
  const row = await findByToken(token);
  if (!row) {
    return { row: null, decision: decideInvitationAccess(null, now) };
  }
  const enabled = await isRackCentrePocEnabled(row.organizationId);
  if (!enabled) {
    return { row: null, decision: decideInvitationAccess(null, now) };
  }
  await touchAccess(row.id);
  return { row, decision: decideInvitationAccess(row, now) };
}

export async function loadPreCheckIn(token: string): Promise<LoadedPreCheckIn> {
  const now = new Date();
  const { row, decision } = await accessDecision(token, now);
  if (!decision.ok || !row) {
    return { ok: false, decision: deniedAccess(decision) };
  }
  if (row.status === "COMPLETED" && !row.qrToken) {
    await attachCompletionQr(row);
    const refreshed = await findByToken(token);
    if (refreshed) {
      return { ok: true, view: await present(refreshed, now) };
    }
  }
  return { ok: true, view: await present(row, now) };
}

export async function confirmPreCheckInRegistration(
  token: string,
  reference: string,
  email: string,
): Promise<
  | { ok: true; view: PreCheckInView }
  | { ok: false; code: string; message: string }
> {
  const now = new Date();
  const { row, decision } = await accessDecision(token, now);
  if (!decision.ok || !row) {
    const denied = deniedAccess(decision);
    return { ok: false, code: denied.code, message: denied.message };
  }
  if (row.status === "COMPLETED") {
    return { ok: true, view: await present(row, now) };
  }

  const expected = (row.accessRequest.reference || row.accessRequest.odooId).trim().toLowerCase();
  const visitor = row.visitor;
  const visitorActive = visitor.isActive && visitor.deletedAt === null;
  const emailMatches =
    visitorActive &&
    (visitor.email?.trim().toLowerCase() === email.trim().toLowerCase() ||
      !visitor.email);
  if (reference.trim().toLowerCase() !== expected || !emailMatches) {
    return {
      ok: false,
      code: "PRECHECK_NOT_FOUND",
      message: "No active visitor was found for an approved request.",
    };
  }

  const draft = sanitizePreCheckDraft(row.draftData, expected);
  const next: PreCheckInDraft = {
    ...draft,
    step: Math.max(draft.step, 1),
    reference: row.accessRequest.reference || row.accessRequest.odooId,
    email: email.trim(),
    visitorName: personName(visitor),
    company: visitor.company ?? row.accessRequest.companyName ?? "",
    submitted: false,
  };
  const saved = await saveDraftRow(row.id, next);
  const view = await present({ ...row, ...saved }, now);
  await recordReturningAudit(row, view);
  return { ok: true, view };
}

async function saveDraftRow(id: string, draft: PreCheckInDraft) {
  const stored: PreCheckInDraft = { ...draft, submitted: false };
  return prisma.preCheckIn.update({
    where: { id },
    data: {
      currentStep: stored.step,
      completionPercentage: completionPercentage(stored.step, false),
      draftData: asDraftJson(stored),
      lastSavedAt: new Date(),
    },
  });
}

export async function savePreCheckInDraft(
  token: string,
  draftInput: unknown,
): Promise<
  | { ok: true; view: PreCheckInView }
  | { ok: false; code: string; message: string }
> {
  const now = new Date();
  const { row, decision } = await accessDecision(token, now);
  if (!decision.ok || !row) {
    const denied = deniedAccess(decision);
    return { ok: false, code: denied.code, message: denied.message };
  }
  if (row.status === "COMPLETED") {
    return { ok: true, view: await present(row, now) };
  }

  const reference = row.accessRequest.reference || row.accessRequest.odooId;
  const draft = sanitizePreCheckDraft(draftInput, reference);
  const previousDraft = sanitizePreCheckDraft(
    row.draftData,
    reference,
  );

  const saved = await saveDraftRow(row.id, draft);

  const enteredHseStage =
    previousDraft.step < 3 && draft.step >= 3;

  const acknowledgementChanged =
    previousDraft.safetyAcknowledged !== draft.safetyAcknowledged;

  if (enteredHseStage || acknowledgementChanged) {
    await syncPreCheckInHse({
      organizationId: row.organizationId,
      visitorId: row.visitorId,
      visitId: row.requestVisitor.visitId,
      entered: draft.step >= 3,
      acknowledged: draft.safetyAcknowledged,
    });
  }

  return {
    ok: true,
    view: await present({ ...row, ...saved }, now),
  };
}

async function clearVisitQr(qrToken: string | null, organizationId: string) {
  if (!qrToken) {
    return;
  }
  await prisma.visit.updateMany({
    where: { organizationId, qrToken },
    data: { qrToken: null, qrExpiresAt: null },
  });
}

async function attachCompletionQr(row: {
  id: string;
  organizationId: string;
  visitorId: string;
  requestVisitor: { id: string; visitId: string | null };
}): Promise<{ ok: true } | { ok: false; message: string }> {
  if (await identityBlocksQr(row.organizationId, row.visitorId)) {
    return { ok: false, message: IDENTITY_QR_MESSAGE };
  }
  let visitId = row.requestVisitor.visitId;
  if (!visitId) {
    const projected = await projectRequestVisitor(row.organizationId, row.requestVisitor.id);
    visitId = projected.visitId;
    if (!visitId) {
      return {
        ok: false,
        message: projected.reason ?? "This visitor does not have a visit yet.",
      };
    }
  }

  const issued = await issueVisitQrAfterPreCheckIn(row.organizationId, visitId);
  await prisma.preCheckIn.update({
    where: { id: row.id },
    data: { qrToken: issued.token, qrExpiresAt: issued.expiresAt },
  });
  return { ok: true };
}

export async function completePreCheckIn(
  token: string,
  draftInput: unknown,
): Promise<
  | { ok: true; view: PreCheckInView }
  | { ok: false; code: string; message: string }
> {
  const now = new Date();
  const { row, decision } = await accessDecision(token, now);
  if (!decision.ok || !row) {
    const denied = deniedAccess(decision);
    return { ok: false, code: denied.code, message: denied.message };
  }
  if (row.status === "COMPLETED") {
    if (!row.qrToken) {
      await attachCompletionQr(row);
    }
    const refreshed = await findByToken(token);
    return { ok: true, view: await present(refreshed ?? row, now) };
  }

  const reference = row.accessRequest.reference || row.accessRequest.odooId;
  const projected = row.requestVisitor.visitId
    ? { visitId: row.requestVisitor.visitId, reason: null }
    : await projectRequestVisitor(row.organizationId, row.requestVisitor.id);
  if (!projected.visitId) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      message: projected.reason ?? "This visitor does not have a visit yet.",
    };
  }
  const draft = sanitizePreCheckDraft(draftInput, reference);
  draft.submitted = true;
  const problem = preCheckDraftProblems(draft);
  if (problem) {
    return { ok: false, code: "VALIDATION_ERROR", message: problem };
  }
  const expected = reference.trim().toLowerCase();
  const email = draft.email.trim().toLowerCase();
  const visitor = row.visitor;
  const emailMatches =
    visitor.isActive &&
    visitor.deletedAt === null &&
    (visitor.email?.trim().toLowerCase() === email || !visitor.email);
  if (draft.reference.trim().toLowerCase() !== expected || !emailMatches) {
    return {
      ok: false,
      code: "PRECHECK_NOT_FOUND",
      message: "No active visitor was found for an approved request.",
    };
  }

  if (await identityBlocksQr(row.organizationId, row.visitorId)) {
    return { ok: false, code: "IDENTITY_REQUIRED", message: IDENTITY_QR_MESSAGE };
  }

  await syncPreCheckInHse({
    organizationId: row.organizationId,
    visitorId: row.visitorId,
    visitId: projected.visitId,
    entered: true,
    acknowledged: true,
  });

  await persistPreCheckInMedia({
    organizationId: row.organizationId,
    visitorId: row.visitorId,
    visitId: projected.visitId,
    draft,
  });

  await prisma.preCheckIn.update({
    where: { id: row.id },
    data: {
      status: "COMPLETED",
      completedAt: now,
      currentStep: 4,
      completionPercentage: 100,
      draftData: asDraftJson({
        ...draft,
        step: 4,
        submitted: true,
        visitorName: personName(visitor),
        // Keep the data URL for the completed record so kiosk/media can recover it.
        photoDataUrl: storedImageUrl(draft.photoDataUrl) ?? draft.photoDataUrl,
      }),
      lastSavedAt: now,
    },
  });
  try {
    await writeAuditLog({
      organizationId: row.organizationId,
      action: "PRECHECKIN_COMPLETED",
      resourceType: "pre_check_in",
      resourceId: row.id,
      metadata: {
        visitorId: row.visitorId,
        visitorName: personName(visitor),
        reference,
        visitId: projected.visitId,
        photoPersisted: Boolean(storedImageUrl(draft.photoDataUrl)),
        documentCount: draft.documents.length,
      },
    });
  } catch (error) {
    console.error("[precheckin] completion audit failed", error);
  }
  await attachCompletionQr(row);
  try {
    await sendArrivalQrEmail({
      organizationId: row.organizationId,
      preCheckInId: row.id,
      kind: "initial",
    });
  } catch (error) {
    console.error("[precheckin] arrival QR email failed", error);
  }
  const refreshed = await findByToken(token);
  return { ok: true, view: await present(refreshed ?? row, now) };
}

async function persistPreCheckInMedia(input: {
  organizationId: string;
  visitorId: string;
  visitId: string;
  draft: PreCheckInDraft;
}) {
  const photoUrl = storedImageUrl(input.draft.photoDataUrl);
  if (photoUrl) {
    await prisma.visitor.update({
      where: { id: input.visitorId },
      data: { photoUrl },
    });
  }

  const documents = input.draft.documents
    .map((document) => {
      const imageUrl = storedImageUrl(document.imageUrl);
      if (!imageUrl) {
        return null;
      }
      return {
        id: `precheck-doc-${document.label.slice(0, 24) || "id"}`,
        type: "document",
        imageUrl,
        label: document.label || "Identification document",
        capturedAt: new Date().toISOString(),
      };
    })
    .filter((document): document is NonNullable<typeof document> => document !== null);

  if (!photoUrl && documents.length === 0) {
    return;
  }

  await recordVisitEvent(
    input.organizationId,
    input.visitId,
    "check_in.capture",
    {
      source: "pre_check_in",
      photoUrl: photoUrl ?? undefined,
      documents: documents.length > 0 ? documents : undefined,
    },
  );
}

export async function readPreCheckInQr(token: string): Promise<
  | { ok: true; qrToken: string }
  | { ok: false; code: string; message: string }
> {
  const loaded = await loadPreCheckIn(token);
  if (!loaded.ok) {
    return { ok: false, code: loaded.decision.code, message: loaded.decision.message };
  }
  if (!loaded.view.qrAvailable) {
    return {
      ok: false,
      code: "PRECHECK_INCOMPLETE",
      message: "A QR code is available after pre-check-in is complete.",
    };
  }
  const row = await findByToken(token);
  if (!row?.qrToken) {
    return {
      ok: false,
      code: "PRECHECK_INCOMPLETE",
      message: "A QR code is available after pre-check-in is complete.",
    };
  }
  return { ok: true, qrToken: row.qrToken };
}

async function revokeActiveRows(
  organizationId: string,
  requestVisitorId: string,
) {
  const active = await prisma.preCheckIn.findMany({
    where: { organizationId, requestVisitorId, activeKey: requestVisitorId },
    select: { id: true, qrToken: true },
  });
  for (const row of active) {
    await clearVisitQr(row.qrToken, organizationId);
  }
  if (active.length === 0) {
    return;
  }
  await prisma.preCheckIn.updateMany({
    where: { id: { in: active.map((row) => row.id) } },
    data: {
      activeKey: null,
      revokedAt: new Date(),
      status: "REVOKED",
      qrToken: null,
      qrExpiresAt: null,
    },
  });
}

function visitAlreadyRecordedMessage(status: string | null | undefined) {
  if (status === "CHECKED_IN" || status === "CHECKED_OUT") {
    return status === "CHECKED_OUT"
      ? "This visit is already checked out. Another invitation was not sent."
      : "This visit is already checked in. Another invitation was not sent.";
  }
  return null;
}

function assertInvitationAllowed(status: string | null | undefined) {
  const message = visitAlreadyRecordedMessage(status);
  if (message) {
    throw new ServiceError("VISIT_ALREADY_RECORDED", message);
  }
}

async function deliverReplacementLink(
  ctx: TenantContext,
  row: { id: string; tokenHash: string; expiresAt: Date },
  input: { kind: "initial" | "resend"; expiresAt?: Date },
) {
  const rawToken = generateInvitationToken();
  const nextHash = hashInvitationToken(rawToken);
  const expiresAt = input.expiresAt ?? row.expiresAt;
  await prisma.preCheckIn.update({
    where: { id: row.id },
    data: { tokenHash: nextHash, expiresAt },
  });
  const email = await sendPreCheckInInvitationEmail(ctx, {
    preCheckInId: row.id,
    token: rawToken,
    kind: input.kind,
    tokenReplaced: true,
  });
  if (email.status === "failed") {
    await prisma.preCheckIn.updateMany({
      where: { id: row.id, tokenHash: nextHash },
      data: { tokenHash: row.tokenHash, expiresAt: row.expiresAt },
    });
    return { expiresAt: row.expiresAt, email };
  }
  return { expiresAt, email };
}

export async function issuePreCheckInInvitation(
  ctx: TenantContext,
  requestId: string,
  requestVisitorId: string,
  options?: {
    preservedDraft?: Prisma.InputJsonValue | null;
    preservedStep?: number;
    preservedPercent?: number;
  },
) {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  requirePermission(ctx, PERMISSIONS.VISITOR_CREATE);
  const enabled = await isRackCentrePocEnabled(ctx.organizationId);
  if (!enabled) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }

  const link = await prisma.odooRequestVisitor.findFirst({
    where: {
      id: requestVisitorId,
      accessRequestId: requestId,
      organizationId: ctx.organizationId,
    },
    include: {
      accessRequest: {
        select: { reference: true, odooId: true, windowEnd: true },
      },
      visitor: { select: { firstName: true, lastName: true, email: true, phone: true, company: true } },
      visit: { select: { status: true } },
    },
  });
  if (!link) {
    throw new AccessRequestNotFoundError(requestId);
  }
  assertInvitationAllowed(link.visit?.status);

  const now = new Date();
  const latest = await prisma.preCheckIn.findFirst({
    where: { organizationId: ctx.organizationId, requestVisitorId: link.id },
    orderBy: { createdAt: "desc" },
    select: { status: true, revokedAt: true, expiresAt: true, qrExpiresAt: true },
  });
  if (latest) {
    const display = resolveInvitationStatus(latest, now);
    if (display === "EXPIRED") {
      throw new ServiceError(
        "INVITATION_EXPIRED",
        "This invitation has expired. Send a new invitation from the visitor actions.",
      );
    }
    if (display === "IN_PROGRESS" || display === "COMPLETED") {
      throw new ServiceError(
        "INVITATION_ACTIVE",
        "This visitor already has a valid invitation. It was not replaced.",
      );
    }
  }

  const rawToken = generateInvitationToken();
  const expiresAt = invitationExpiry({ now, windowEnd: link.accessRequest.windowEnd });
  const reference = link.accessRequest.reference || link.accessRequest.odooId;
  const draft: PreCheckInDraft = prefillVisitorProfile(sanitizePreCheckDraft(null, reference), {
    visitorName: personName(link.visitor),
    email: link.visitor.email ?? "",
    phone: link.visitor.phone ?? "",
    company: link.visitor.company ?? "",
    designation: "",
  });

  await prisma.$transaction(async (tx) => {
    const active = await tx.preCheckIn.findMany({
      where: {
        organizationId: ctx.organizationId,
        requestVisitorId: link.id,
        activeKey: link.id,
      },
      select: { id: true, qrToken: true },
    });
    for (const row of active) {
      if (!row.qrToken) {
        continue;
      }
      await tx.visit.updateMany({
        where: { organizationId: ctx.organizationId, qrToken: row.qrToken },
        data: { qrToken: null, qrExpiresAt: null },
      });
    }
    if (active.length > 0) {
      await tx.preCheckIn.updateMany({
        where: { id: { in: active.map((row) => row.id) } },
        data: {
          activeKey: null,
          revokedAt: now,
          status: "REVOKED",
          qrToken: null,
          qrExpiresAt: null,
        },
      });
    }
    await tx.preCheckIn.create({
      data: {
        organizationId: ctx.organizationId,
        accessRequestId: link.accessRequestId,
        requestVisitorId: link.id,
        visitorId: link.visitorId,
        tokenHash: hashInvitationToken(rawToken),
        activeKey: link.id,
        expiresAt,
        status: "IN_PROGRESS",
        currentStep: options?.preservedStep ?? 0,
        completionPercentage: options?.preservedPercent ?? completionPercentage(0, false),
        draftData: options?.preservedDraft ?? asDraftJson(draft),
        lastSavedAt: now,
      },
    });
  });

  const created = await prisma.preCheckIn.findFirst({
    where: {
      organizationId: ctx.organizationId,
      tokenHash: hashInvitationToken(rawToken),
    },
    select: { id: true },
  });
  const email = created
    ? await sendPreCheckInInvitationEmail(ctx, {
        preCheckInId: created.id,
        token: rawToken,
        kind: "initial",
      })
    : {
        status: "failed" as const,
        sentAt: null,
        error: "The invitation email could not be sent.",
      };

  return { expiresAt, email };
}

export async function resendPreCheckInInvitation(
  ctx: TenantContext,
  requestId: string,
  requestVisitorId: string,
  options?: { acknowledgeReplacement?: boolean },
) {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  requirePermission(ctx, PERMISSIONS.VISITOR_CREATE);
  const enabled = await isRackCentrePocEnabled(ctx.organizationId);
  if (!enabled) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }
  if (!options?.acknowledgeReplacement) {
    throw new ServiceError(
      "INVITATION_TOKEN_UNAVAILABLE",
      "The original invitation link is stored only as a hash and cannot be sent again. Confirm a replacement link to continue. Saved registration is kept.",
    );
  }

  const link = await prisma.odooRequestVisitor.findFirst({
    where: {
      id: requestVisitorId,
      accessRequestId: requestId,
      organizationId: ctx.organizationId,
    },
    include: { visit: { select: { status: true } } },
  });
  if (!link) {
    throw new AccessRequestNotFoundError(requestId);
  }
  assertInvitationAllowed(link.visit?.status);

  const active = await prisma.preCheckIn.findFirst({
    where: {
      organizationId: ctx.organizationId,
      requestVisitorId: link.id,
      activeKey: link.id,
      revokedAt: null,
    },
    select: { id: true, tokenHash: true, expiresAt: true, status: true, revokedAt: true, qrExpiresAt: true },
  });
  if (!active) {
    throw new ServiceError(
      "INVITATION_MISSING",
      "This visitor does not have an invitation to resend.",
    );
  }
  const decision = decideInvitationAccess(active, new Date());
  if (!decision.ok) {
    throw new ServiceError(
      decision.code === "PRECHECK_EXPIRED" ? "INVITATION_EXPIRED" : "INVITATION_UNAVAILABLE",
      decision.code === "PRECHECK_EXPIRED"
        ? "This invitation has expired. Send a new invitation instead."
        : decision.message,
    );
  }

  // The raw token is not stored. Replacement is explicit, and the same pre-check-in row keeps its draft, status, and QR.
  return deliverReplacementLink(ctx, active, { kind: "resend" });
}

export async function sendNewPreCheckInInvitation(
  ctx: TenantContext,
  requestId: string,
  requestVisitorId: string,
) {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  requirePermission(ctx, PERMISSIONS.VISITOR_CREATE);
  const enabled = await isRackCentrePocEnabled(ctx.organizationId);
  if (!enabled) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }

  const link = await prisma.odooRequestVisitor.findFirst({
    where: {
      id: requestVisitorId,
      accessRequestId: requestId,
      organizationId: ctx.organizationId,
    },
    include: {
      visit: { select: { status: true } },
      accessRequest: { select: { windowEnd: true } },
      preCheckIns: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!link) {
    throw new AccessRequestNotFoundError(requestId);
  }
  assertInvitationAllowed(link.visit?.status);

  const latest = link.preCheckIns[0];
  if (!latest) {
    return issuePreCheckInInvitation(ctx, requestId, requestVisitorId);
  }
  const now = new Date();
  const display = resolveInvitationStatus(latest, now);
  if (display === "IN_PROGRESS" || display === "COMPLETED") {
    throw new ServiceError(
      "INVITATION_ACTIVE",
      "This visitor already has a valid invitation. It was not replaced.",
    );
  }
  if (display === "EXPIRED") {
    return deliverReplacementLink(ctx, latest, {
      kind: "initial",
      expiresAt: invitationExpiry({ now, windowEnd: link.accessRequest.windowEnd }),
    });
  }
  const preservedDraft =
    latest.draftData && typeof latest.draftData === "object" && !Array.isArray(latest.draftData)
      ? (latest.draftData as Prisma.InputJsonValue)
      : null;
  return issuePreCheckInInvitation(ctx, requestId, requestVisitorId, {
    preservedDraft,
    preservedStep: latest.currentStep,
    preservedPercent: latest.completionPercentage,
  });
}

export async function revokePreCheckInInvitation(
  ctx: TenantContext,
  requestId: string,
  requestVisitorId: string,
) {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  requirePermission(ctx, PERMISSIONS.VISITOR_CREATE);
  const enabled = await isRackCentrePocEnabled(ctx.organizationId);
  if (!enabled) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }
  const link = await prisma.odooRequestVisitor.findFirst({
    where: {
      id: requestVisitorId,
      accessRequestId: requestId,
      organizationId: ctx.organizationId,
    },
    select: { id: true },
  });
  if (!link) {
    throw new AccessRequestNotFoundError(requestId);
  }
  await revokeActiveRows(ctx.organizationId, link.id);
}

export interface VisitorPreCheckInStatus {
  preCheckInId: string | null;
  requestVisitorId: string;
  reference: string | null;
  status: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "REVOKED" | "EXPIRED";
  completionPercentage: number;
  completedAt: string | null;
  qrAvailable: boolean;
  devices: string | null;
}

function declaredDevices(draft: unknown) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) {
    return null;
  }
  const value = (draft as { devices?: unknown }).devices;
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim().slice(0, 500);
  return trimmed || null;
}

export async function listVisitorPreCheckIns(
  ctx: TenantContext,
  visitorId: string,
): Promise<VisitorPreCheckInStatus[]> {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  const enabled = await isRackCentrePocEnabled(ctx.organizationId);
  if (!enabled) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }

  const links = await prisma.odooRequestVisitor.findMany({
    where: { organizationId: ctx.organizationId, visitorId },
    include: {
      accessRequest: { select: { reference: true, odooId: true } },
      preCheckIns: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const now = new Date();
  return links.map((link) => {
    const row = link.preCheckIns[0];
    const reference = link.accessRequest.reference || link.accessRequest.odooId;
    if (!row) {
      return {
        preCheckInId: null,
        requestVisitorId: link.id,
        reference,
        status: "NOT_STARTED" as const,
        completionPercentage: 0,
        completedAt: null,
        qrAvailable: false,
        devices: null,
      };
    }
    return {
      preCheckInId: row.id,
      requestVisitorId: link.id,
      reference,
      status: resolveInvitationStatus(row, now),
      completionPercentage: row.completionPercentage,
      completedAt: row.completedAt?.toISOString() ?? null,
      qrAvailable: qrIsAvailable(row, now),
      devices: declaredDevices(row.draftData),
    };
  });
}

export async function preCheckInStatusByRequestVisitor(
  organizationId: string,
  requestVisitorIds: string[],
) {
  if (requestVisitorIds.length === 0) {
    return new Map<string, VisitorPreCheckInStatus>();
  }
  const rows = await prisma.preCheckIn.findMany({
    where: {
      organizationId,
      requestVisitorId: { in: requestVisitorIds },
    },
    orderBy: [{ createdAt: "desc" }],
    include: {
      accessRequest: { select: { reference: true, odooId: true } },
    },
  });
  const now = new Date();
  const map = new Map<string, VisitorPreCheckInStatus>();
  for (const row of rows) {
    if (map.has(row.requestVisitorId)) {
      continue;
    }
    map.set(row.requestVisitorId, {
      preCheckInId: row.id,
      requestVisitorId: row.requestVisitorId,
      reference: row.accessRequest.reference || row.accessRequest.odooId,
      status: resolveInvitationStatus(row, now),
      completionPercentage: row.completionPercentage,
      completedAt: row.completedAt?.toISOString() ?? null,
      qrAvailable: qrIsAvailable(row, now),
      devices: declaredDevices(row.draftData),
    });
  }
  return map;
}

export async function countPendingPreCheckIns(organizationId: string, now = new Date()) {
  const links = await prisma.odooRequestVisitor.findMany({
    where: {
      organizationId,
      accessRequest: {
        OR: [{ windowEnd: null }, { windowEnd: { gte: now } }],
      },
    },
    select: {
      preCheckIns: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { status: true, revokedAt: true, expiresAt: true, qrExpiresAt: true },
      },
    },
  });

  return links.filter((link) => {
    const latest = link.preCheckIns[0];
    if (!latest) {
      return true;
    }
    const status = resolveInvitationStatus(latest, now);
    return status !== "COMPLETED" && status !== "REVOKED";
  }).length;
}
