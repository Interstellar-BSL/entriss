import { randomUUID } from "node:crypto";

import { invalidateAnalyticsOnVisitChange } from "@/lib/analytics/cache/cache-invalidation";
import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import {
  isAuthorizedLiveOutboundEnabled,
  isOdooWriteConfigured,
} from "@/lib/integrations/odoo/odoo-config";
import {
  LOCAL_PARTNER_PREFIX,
  addBatchVisitorSchema,
  batchDuplicateMessage,
  decideBatchDuplicate,
  evaluateBatchIdentity,
  isApprovedAccessRequest,
  splitVisitorName,
  type AddBatchVisitorInput,
} from "@/lib/rack-centre/batch-registration";
import {
  publishVisitorAdded,
  type VisitorAddedOutboundResult,
} from "@/lib/rack-centre/odoo-outbound.service";
import type { InvitationEmailReceipt } from "@/lib/rack-centre/invitation-email";
import { issuePreCheckInInvitation } from "@/lib/rack-centre/precheckin.service";
import { personDisplayName } from "@/lib/rack-centre/visitor-identity-match";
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
  odooSync: {
    status: VisitorAddedOutboundResult["status"];
    mode: VisitorAddedOutboundResult["mode"];
    odooVisitorId: string | null;
    errorSummary: string | null;
    invitationDeferred: boolean;
  };
}

type MatchedVisitor = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  matchedBy: "email" | "phone";
};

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
  const liveAuthorized = Boolean(input.authorizeLiveOdooSync);
  if (liveAuthorized) {
    requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
    if (!isAuthorizedLiveOutboundEnabled()) {
      throw new ServiceError(
        "BATCH_LIVE_NOT_AUTHORIZED",
        "Live Odoo visitor sync is not authorized for this environment.",
      );
    }
    if (!isOdooWriteConfigured()) {
      throw new ServiceError(
        "BATCH_LIVE_NOT_CONFIGURED",
        "Live Odoo visitor sync requires a configured write token.",
      );
    }
  }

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
      sourceStatus: true,
      windowStart: true,
      windowEnd: true,
    },
  });
  if (!request) {
    throw new AccessRequestNotFoundError(requestId);
  }

  if (!isApprovedAccessRequest(request.sourceStatus)) {
    throw new ServiceError(
      "BATCH_NOT_APPROVED",
      "Visitors can only be added to an approved access request.",
    );
  }

  const now = new Date();
  if (request.windowEnd && request.windowEnd.getTime() < now.getTime()) {
    throw new ServiceError(
      "BATCH_WINDOW",
      "This request is no longer inside its access window.",
    );
  }

  const reference = request.reference || request.odooId;
  const enteredName = personDisplayName(name.firstName, name.lastName);
  const existing = await findVisitor(ctx.organizationId, input);
  const identity = evaluateBatchIdentity({
    enteredName,
    existing: existing
      ? { firstName: existing.firstName, lastName: existing.lastName }
      : null,
    matchedBy: existing?.matchedBy ?? "none",
  });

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
    identity,
    identityResolution: input.identityResolution ?? null,
  });
  const blocked = batchDuplicateMessage(decision);
  if (blocked) {
    if (decision.outcome === "identity-conflict") {
      throw new ServiceError("BATCH_IDENTITY_CONFLICT", blocked, {
        matchedBy: decision.matchedBy,
        existingVisitorId: existing?.id ?? null,
        existingName: decision.match.existingName,
        enteredName: decision.match.enteredName,
        email: input.email,
        phone: input.phone,
        resolutions: ["reuse_confirmed", "create_separate"],
      });
    }
    throw new ServiceError("BATCH_DUPLICATE", blocked);
  }

  const reuseProfile = decision.outcome === "reuse" && Boolean(existing);
  const localKey = `${LOCAL_PARTNER_PREFIX}${randomUUID()}`;
  const visitorId = reuseProfile ? existing!.id : randomUUID();
  const linkId = randomUUID();
  const storedName = reuseProfile
    ? personDisplayName(existing!.firstName, existing!.lastName)
    : enteredName;

  await prisma.$transaction(async (tx) => {
    if (!reuseProfile) {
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
    if (!reuseProfile) {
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
      reusedProfile: reuseProfile,
      operatorConfirmed: input.operatorConfirmed,
      identityResolution: input.identityResolution ?? null,
      enteredName,
      storedName,
      authorizeLiveOdooSync: liveAuthorized,
    },
  });
  invalidateAnalyticsOnVisitChange(ctx.organizationId);

  // Odoo first — do not invite claiming sync succeeded before acknowledgment.
  const odooSync = await publishVisitorAdded(ctx, {
    requestVisitorId: linkId,
    accessRequestId: request.id,
    visitorId,
    visitId: projected.visitId,
    reference,
    odooId: request.odooId,
    fullName: storedName,
    email: input.email,
    company: blankToNull(input.company),
    designation: blankToNull(input.designation),
    phone: input.phone,
    reason: input.reason,
    liveAuthorized,
  });

  const odooAccepted = odooSync.status === "SUCCEEDED";
  const invitationDeferred = liveAuthorized && !odooAccepted;

  let invitation: AddedBatchVisitor["invitation"] = null;
  if (!invitationDeferred) {
    try {
      const issued = await issuePreCheckInInvitation(ctx, request.id, linkId);
      invitation = {
        expiresAt: issued.expiresAt.toISOString(),
        emailStatus: issued.email.status,
        sentAt: issued.email.sentAt,
        error: issued.email.error,
      };
    } catch (error) {
      invitation = null;
      console.error("[batch-registration] invitation failed after Odoo sync", error);
    }
  }


  if (invitationDeferred) {
    await recordVisitEvent(
      ctx.organizationId,
      projected.visitId,
      "invitation.deferred",
      {
        reason: input.reason,
        reference,
        odooStatus: odooSync.status,
        odooMode: odooSync.mode,
        errorSummary: odooSync.errorSummary,
        note: "Invitation withheld until Odoo acknowledges the visitor addition.",
      },
      ctx.userId,
    );
  }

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
    reusedProfile: reuseProfile,
    fullName: storedName,
    reference,
    originalVisitorCount,
    visitorCount,
    invitation,
    odooSync: {
      status: odooSync.status,
      mode: odooSync.mode,
      odooVisitorId: odooSync.odooVisitorId,
      errorSummary: odooSync.errorSummary,
      invitationDeferred,
    },
  };
}

async function findVisitor(
  organizationId: string,
  input: AddBatchVisitorInput,
): Promise<MatchedVisitor | null> {
  const byEmail = await prisma.visitor.findFirst({
    where: {
      organizationId,
      deletedAt: null,
      email: input.email,
    },
    select: { id: true, firstName: true, lastName: true, email: true, phone: true },
  });
  if (byEmail) {
    return { ...byEmail, matchedBy: "email" };
  }
  if (!input.phone) {
    return null;
  }
  const byPhone = await prisma.visitor.findFirst({
    where: {
      organizationId,
      deletedAt: null,
      phone: input.phone,
    },
    select: { id: true, firstName: true, lastName: true, email: true, phone: true },
  });
  return byPhone ? { ...byPhone, matchedBy: "phone" } : null;
}

function blankToNull(value: string | undefined) {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}
