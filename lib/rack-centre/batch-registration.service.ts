import { randomUUID } from "node:crypto";

import { invalidateAnalyticsOnVisitChange } from "@/lib/analytics/cache/cache-invalidation";
import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import {
  LOCAL_PARTNER_PREFIX,
  addBatchVisitorSchema,
  batchDuplicateMessage,
  decideBatchDuplicate,
  splitVisitorName,
  type AddBatchVisitorInput,
} from "@/lib/rack-centre/batch-registration";
import { publishVisitorAdded } from "@/lib/rack-centre/odoo-outbound.service";
import type { InvitationEmailReceipt } from "@/lib/rack-centre/invitation-email";
import { issuePreCheckInInvitation } from "@/lib/rack-centre/precheckin.service";
import { projectRequestVisitor } from "@/lib/rack-centre/visit-projection.service";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { AccessRequestNotFoundError, ServiceError } from "@/lib/services/errors";
import { recordVisitEvent } from "@/lib/services/internal/visit-events";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

import { assertRackCentreEnabled } from "@/lib/services/access-request.service";

export interface AddedBatchVisitor {
  visitorId: string;
  requestVisitorId: string;
  visitId: string;
  reusedProfile: boolean;
  fullName: string;
  reference: string;
  originalVisitorCount: number;
  visitorCount: number;
  invitation: {
    expiresAt: string;
    emailStatus: InvitationEmailReceipt["status"];
    sentAt: string | null;
    error: string | null;
  } | null;
}

export async function addVisitorToAccessRequest(
  ctx: TenantContext,
  requestId: string,
  raw: unknown,
): Promise<AddedBatchVisitor> {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  requirePermission(ctx, PERMISSIONS.VISITOR_CREATE);
  await assertRackCentreEnabled(ctx);

  const parsed = addBatchVisitorSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ServiceError(
      "BATCH_VALIDATION",
      parsed.error.issues[0]?.message ?? "Check the visitor details and try again.",
    );
  }
  const input = parsed.data;
  const name = splitVisitorName(input.fullName);
  if (!name) {
    throw new ServiceError("BATCH_VALIDATION", "Enter a first and last name.");
  }

  const request = await prisma.odooAccessRequest.findFirst({
    where: { id: requestId, organizationId: ctx.organizationId },
    select: {
      id: true,
      reference: true,
      odooId: true,
      windowStart: true,
      windowEnd: true,
    },
  });
  if (!request) {
    throw new AccessRequestNotFoundError(requestId);
  }

  const now = new Date();
  if (request.windowEnd && request.windowEnd.getTime() < now.getTime()) {
    throw new ServiceError(
      "BATCH_WINDOW",
      "This request is no longer inside its access window.",
    );
  }

  const reference = request.reference || request.odooId;
  const existing = await findVisitor(ctx.organizationId, input);
  const links = existing
    ? await prisma.odooRequestVisitor.findMany({
        where: { organizationId: ctx.organizationId, visitorId: existing.id },
        select: {
          accessRequestId: true,
          accessRequest: { select: { reference: true, odooId: true, windowEnd: true } },
        },
      })
    : [];
  const decision = decideBatchDuplicate({
    matched: Boolean(existing),
    targetRequestId: request.id,
    links: links.map((link) => ({
      accessRequestId: link.accessRequestId,
      reference: link.accessRequest.reference || link.accessRequest.odooId,
      windowEnd: link.accessRequest.windowEnd,
    })),
    now,
  });
  const blocked = batchDuplicateMessage(decision);
  if (blocked) {
    throw new ServiceError("BATCH_DUPLICATE", blocked);
  }

  const localKey = `${LOCAL_PARTNER_PREFIX}${randomUUID()}`;
  const visitorId = existing?.id ?? randomUUID();
  const linkId = randomUUID();

  await prisma.$transaction(async (tx) => {
    if (!existing) {
      await tx.visitor.create({
        data: {
          id: visitorId,
          organizationId: ctx.organizationId,
          firstName: name.firstName,
          lastName: name.lastName,
          email: input.email,
          phone: input.phone,
          company: blankToNull(input.company),
          odooPartnerId: localKey,
        },
      });
    }
    await tx.odooRequestVisitor.create({
      data: {
        id: linkId,
        organizationId: ctx.organizationId,
        accessRequestId: request.id,
        visitorId,
        odooPartnerId: localKey,
        windowStart: request.windowStart,
        windowEnd: request.windowEnd,
        addedLocally: true,
      },
    });
  });

  const projected = await projectRequestVisitor(ctx.organizationId, linkId);
  if (!projected.visitId) {
    await prisma.odooRequestVisitor.delete({ where: { id: linkId } });
    if (!existing) {
      await prisma.visitor.delete({ where: { id: visitorId } });
    }
    throw new ServiceError(
      "BATCH_PROJECTION",
      projected.reason ?? "This visitor could not be added to a visit.",
    );
  }

  await prisma.registrationException.create({
    data: {
      organizationId: ctx.organizationId,
      accessRequestId: request.id,
      visitorId,
      requestVisitorId: linkId,
      visitId: projected.visitId,
      createdById: ctx.userId,
      reason: input.reason,
      designation: blankToNull(input.designation),
      status: "ADDED",
    },
  });

  await recordVisitEvent(
    ctx.organizationId,
    projected.visitId,
    "visitor.added",
    {
      reason: input.reason,
      accessRequestId: request.id,
      reference,
      visitorId,
      designation: blankToNull(input.designation),
    },
    ctx.userId,
  );
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "VISITOR_ADDED",
    resourceType: "access_request",
    resourceId: request.id,
    metadata: {
      visitorId,
      requestVisitorId: linkId,
      visitId: projected.visitId,
      reference,
      reason: input.reason,
      designation: blankToNull(input.designation),
      reusedProfile: Boolean(existing),
      operatorConfirmed: input.operatorConfirmed,
    },
  });
  invalidateAnalyticsOnVisitChange(ctx.organizationId);

  let invitation: AddedBatchVisitor["invitation"] = null;
  try {
    const issued = await issuePreCheckInInvitation(ctx, request.id, linkId);
    invitation = {
      expiresAt: issued.expiresAt.toISOString(),
      emailStatus: issued.email.status,
      sentAt: issued.email.sentAt,
      error: issued.email.error,
    };
  } catch {
    invitation = null;
  }

  await publishVisitorAdded(ctx, {
    requestVisitorId: linkId,
    accessRequestId: request.id,
    visitorId,
    visitId: projected.visitId,
    reference,
    odooId: request.odooId,
    fullName: `${name.firstName} ${name.lastName}`,
    email: input.email,
    company: blankToNull(input.company),
    designation: blankToNull(input.designation),
    reason: input.reason,
  });

  const [originalVisitorCount, visitorCount] = await Promise.all([
    prisma.odooRequestVisitor.count({
      where: { organizationId: ctx.organizationId, accessRequestId: request.id, addedLocally: false },
    }),
    prisma.odooRequestVisitor.count({
      where: { organizationId: ctx.organizationId, accessRequestId: request.id },
    }),
  ]);

  return {
    visitorId,
    requestVisitorId: linkId,
    visitId: projected.visitId,
    reusedProfile: Boolean(existing),
    fullName: `${name.firstName} ${name.lastName}`,
    reference,
    originalVisitorCount,
    visitorCount,
    invitation,
  };
}

async function findVisitor(organizationId: string, input: AddBatchVisitorInput) {
  const byEmail = await prisma.visitor.findFirst({
    where: {
      organizationId,
      deletedAt: null,
      email: input.email,
    },
    select: { id: true },
  });
  if (byEmail) {
    return byEmail;
  }
  if (!input.phone) {
    return null;
  }
  return prisma.visitor.findFirst({
    where: {
      organizationId,
      deletedAt: null,
      phone: input.phone,
    },
    select: { id: true },
  });
}

function blankToNull(value: string | undefined) {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}
