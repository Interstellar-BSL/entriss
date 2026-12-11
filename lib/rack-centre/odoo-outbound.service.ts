import { Prisma } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit/logger";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { prisma } from "@/lib/db/client";
import { deliverOutbound } from "@/lib/rack-centre/odoo-outbound-adapter";
import {
  OUTBOUND_MAX_ATTEMPTS,
  applyDeliveryResult,
  checkInKey,
  checkOutKey,
  decideOutboundDelivery,
  outboundEventLabel,
  outboundStatusLabel,
  parseOutboundMode,
  visitorAddedKey,
  type OutboundEventType,
  type OutboundMode,
  type OutboundStatus,
} from "@/lib/rack-centre/odoo-outbound";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { ServiceError } from "@/lib/services/errors";
import { recordVisitEvent } from "@/lib/services/internal/visit-events";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

export interface OutboundEventView {
  id: string;
  eventType: string;
  status: string;
  mode: string;
  reference: string | null;
  attemptedAt: string | null;
  detail: string | null;
}

export interface OutboundSyncSummary {
  mode: OutboundMode;
  lastOutboundAt: string | null;
  total: number;
  succeeded: number;
  failed: number;
  pending: number;
  recent: OutboundEventView[];
}

export const EMPTY_OUTBOUND_SUMMARY: OutboundSyncSummary = {
  mode: "SIMULATED",
  lastOutboundAt: null,
  total: 0,
  succeeded: 0,
  failed: 0,
  pending: 0,
  recent: [],
};

interface EnqueueInput {
  eventType: OutboundEventType;
  idempotencyKey: string;
  accessRequestId?: string | null;
  visitorId?: string | null;
  visitId?: string | null;
  reference?: string | null;
  payload: Record<string, unknown>;
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function messageFrom(body: Record<string, unknown>) {
  return typeof body.message === "string" ? body.message.slice(0, 500) : null;
}

async function rackCentreEnabled(organizationId: string) {
  return isRackCentrePocEnabled(organizationId);
}

async function assertEnabled(ctx: TenantContext) {
  if (!(await rackCentreEnabled(ctx.organizationId))) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }
}

async function currentMode(organizationId: string): Promise<OutboundMode> {
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId },
    select: { odooOutboundMode: true },
  });
  return parseOutboundMode(settings?.odooOutboundMode) ?? "SIMULATED";
}

async function writeOutboundAudit(
  ctx: TenantContext,
  event: {
    id: string;
    eventType: OutboundEventType;
    status: OutboundStatus;
    mode: OutboundMode;
    attemptCount: number;
    reference: string | null;
    visitId: string | null;
    errorSummary: string | null;
  },
  statusCode: number,
) {
  const action =
    event.status === "SUCCEEDED"
      ? "ODOO_OUTBOUND_SUCCEEDED"
      : event.status === "FAILED"
        ? "ODOO_OUTBOUND_FAILED"
        : "ODOO_OUTBOUND_QUEUED";

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action,
    resourceType: "odoo_outbound_event",
    resourceId: event.id,
    metadata: {
      eventType: event.eventType,
      mode: event.mode,
      status: event.status,
      attemptCount: event.attemptCount,
      reference: event.reference,
      statusCode,
    },
  });

  if (!event.visitId) {
    return;
  }

  const summary =
    event.status === "SUCCEEDED"
      ? event.mode === "SIMULATED"
        ? "Accepted by the simulated Odoo endpoint."
        : "Accepted."
      : event.errorSummary ?? "Outbound delivery did not complete.";

  try {
    await recordVisitEvent(
      ctx.organizationId,
      event.visitId,
      "odoo.outbound",
      {
        eventType: event.eventType,
        status: event.status,
        mode: event.mode,
        summary,
      },
      ctx.userId,
    );
  } catch (error) {
    console.error("[odoo-outbound] visit event failed", error);
  }
}

async function deliverEvent(ctx: TenantContext, eventId: string) {
  const event = await prisma.odooOutboundEvent.findFirst({
    where: { id: eventId, organizationId: ctx.organizationId },
  });
  if (!event) {
    return null;
  }

  const now = new Date();
  const decision = decideOutboundDelivery(
    {
      status: event.status,
      attemptCount: event.attemptCount,
      retryable: event.retryable,
      nextAttemptAt: event.nextAttemptAt,
    },
    now,
  );
  if (decision === "skip") {
    return event;
  }

  const mode = await currentMode(ctx.organizationId);
  const attemptCount = event.attemptCount + 1;
  let result;
  try {
    result = await deliverOutbound(mode, event.payload, now);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Outbound delivery failed.";
    result = {
      accepted: false,
      retryable: true,
      statusCode: 500,
      body: { sent: false, accepted: false, error: "delivery_error", message },
    };
  }

  const next = applyDeliveryResult({
    accepted: result.accepted,
    retryable: result.retryable,
    attemptCount,
    now,
  });
  const errorSummary = next.status === "SUCCEEDED" ? null : messageFrom(result.body);

  const updated = await prisma.odooOutboundEvent.update({
    where: { id: event.id },
    data: {
      status: next.status,
      mode,
      attemptCount,
      retryable: next.retryable,
      response: asJson({ statusCode: result.statusCode, body: result.body }),
      errorSummary,
      lastAttemptAt: now,
      nextAttemptAt: next.nextAttemptAt,
      succeededAt: next.succeededAt,
    },
  });

  await writeOutboundAudit(
    ctx,
    {
      id: updated.id,
      eventType: updated.eventType,
      status: updated.status,
      mode: updated.mode,
      attemptCount: updated.attemptCount,
      reference: updated.reference,
      visitId: updated.visitId,
      errorSummary: updated.errorSummary,
    },
    result.statusCode,
  );

  return updated;
}

async function enqueueOutboundEvent(ctx: TenantContext, input: EnqueueInput) {
  if (!(await rackCentreEnabled(ctx.organizationId))) {
    return null;
  }

  const now = new Date();
  const existing = await prisma.odooOutboundEvent.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId: ctx.organizationId,
        idempotencyKey: input.idempotencyKey,
      },
    },
  });
  const decision = decideOutboundDelivery(
    existing
      ? {
          status: existing.status,
          attemptCount: existing.attemptCount,
          retryable: existing.retryable,
          nextAttemptAt: existing.nextAttemptAt,
        }
      : null,
    now,
  );
  if (decision === "skip") {
    return existing;
  }

  let eventId = existing?.id ?? null;
  if (decision === "create") {
    try {
      const created = await prisma.odooOutboundEvent.create({
        data: {
          organizationId: ctx.organizationId,
          idempotencyKey: input.idempotencyKey,
          eventType: input.eventType,
          status: "PENDING",
          mode: await currentMode(ctx.organizationId),
          accessRequestId: input.accessRequestId ?? null,
          visitorId: input.visitorId ?? null,
          visitId: input.visitId ?? null,
          reference: input.reference ?? null,
          payload: asJson(input.payload),
        },
      });
      eventId = created.id;
      await writeAuditLog({
        organizationId: ctx.organizationId,
        actorId: ctx.userId,
        action: "ODOO_OUTBOUND_QUEUED",
        resourceType: "odoo_outbound_event",
        resourceId: created.id,
        metadata: {
          eventType: input.eventType,
          reference: input.reference ?? null,
          idempotencyKey: input.idempotencyKey,
        },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
        throw error;
      }
      const raced = await prisma.odooOutboundEvent.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: ctx.organizationId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (!raced || decideOutboundDelivery(raced, now) === "skip") {
        return raced;
      }
      eventId = raced.id;
    }
  }

  if (!eventId) {
    return existing;
  }
  return deliverEvent(ctx, eventId);
}

export async function publishVisitorAdded(
  ctx: TenantContext,
  input: {
    requestVisitorId: string;
    accessRequestId: string;
    visitorId: string;
    visitId: string;
    reference: string | null;
    odooId: string | null;
    fullName: string;
    email: string | null;
    company: string | null;
    designation: string | null;
    reason: string;
  },
) {
  try {
    await enqueueOutboundEvent(ctx, {
      eventType: "VISITOR_ADDED",
      idempotencyKey: visitorAddedKey(input.requestVisitorId),
      accessRequestId: input.accessRequestId,
      visitorId: input.visitorId,
      visitId: input.visitId,
      reference: input.reference,
      payload: {
        event: "visitor.added",
        occurredAt: new Date().toISOString(),
        reference: input.reference,
        odooId: input.odooId,
        accessRequestId: input.accessRequestId,
        requestVisitorId: input.requestVisitorId,
        visitId: input.visitId,
        reason: input.reason,
        visitor: {
          id: input.visitorId,
          name: input.fullName,
          email: input.email,
          company: input.company,
          designation: input.designation,
        },
      },
    });
  } catch (error) {
    console.error("[odoo-outbound] visitor added event failed", error);
  }
}

export async function publishVisitMovement(
  ctx: TenantContext,
  visitId: string,
  eventType: "CHECK_IN" | "CHECK_OUT",
) {
  try {
    if (!(await rackCentreEnabled(ctx.organizationId))) {
      return;
    }

    const visit = await prisma.visit.findFirst({
      where: { id: visitId, organizationId: ctx.organizationId },
      select: {
        id: true,
        visitorId: true,
        odooAccessRequestId: true,
        checkedInAt: true,
        checkedOutAt: true,
        visitor: {
          select: { firstName: true, lastName: true, email: true, company: true },
        },
        odooAccessRequest: {
          select: { reference: true, odooId: true },
        },
      },
    });
    if (!visit?.odooAccessRequestId) {
      return;
    }

    const occurredAt = eventType === "CHECK_IN" ? visit.checkedInAt : visit.checkedOutAt;
    const name = `${visit.visitor.firstName} ${visit.visitor.lastName}`.trim();
    await enqueueOutboundEvent(ctx, {
      eventType,
      idempotencyKey: eventType === "CHECK_IN" ? checkInKey(visit.id) : checkOutKey(visit.id),
      accessRequestId: visit.odooAccessRequestId,
      visitorId: visit.visitorId,
      visitId: visit.id,
      reference: visit.odooAccessRequest?.reference ?? visit.odooAccessRequest?.odooId ?? null,
      payload: {
        event: eventType === "CHECK_IN" ? "check_in" : "check_out",
        occurredAt: (occurredAt ?? new Date()).toISOString(),
        reference: visit.odooAccessRequest?.reference ?? null,
        odooId: visit.odooAccessRequest?.odooId ?? null,
        accessRequestId: visit.odooAccessRequestId,
        visitId: visit.id,
        visitor: {
          id: visit.visitorId,
          name,
          email: visit.visitor.email,
          company: visit.visitor.company,
        },
      },
    });
  } catch (error) {
    console.error("[odoo-outbound] visit movement event failed", error);
  }
}

function recentDetail(status: OutboundStatus, mode: OutboundMode, errorSummary: string | null) {
  if (status === "SUCCEEDED" && mode === "SIMULATED") {
    return "Accepted by the simulated Odoo endpoint.";
  }
  if (status === "SUCCEEDED") {
    return "Accepted.";
  }
  if (status === "PENDING") {
    return "Waiting for the next attempt.";
  }
  return errorSummary;
}

export async function readOutboundSummary(organizationId: string): Promise<OutboundSyncSummary> {
  const [mode, groups, recent, last] = await Promise.all([
    currentMode(organizationId),
    prisma.odooOutboundEvent.groupBy({
      by: ["status"],
      where: { organizationId },
      _count: { _all: true },
    }),
    prisma.odooOutboundEvent.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        eventType: true,
        status: true,
        mode: true,
        reference: true,
        lastAttemptAt: true,
        errorSummary: true,
      },
    }),
    prisma.odooOutboundEvent.findFirst({
      where: { organizationId, lastAttemptAt: { not: null } },
      orderBy: { lastAttemptAt: "desc" },
      select: { lastAttemptAt: true },
    }),
  ]);

  const countFor = (status: OutboundStatus) =>
    groups.find((group) => group.status === status)?._count._all ?? 0;
  const succeeded = countFor("SUCCEEDED");
  const failed = countFor("FAILED");
  const pending = countFor("PENDING");

  return {
    mode,
    lastOutboundAt: last?.lastAttemptAt ? formatDisplayDateTime(last.lastAttemptAt.toISOString()) : null,
    total: succeeded + failed + pending,
    succeeded,
    failed,
    pending,
    recent: recent.map((row) => ({
      id: row.id,
      eventType: outboundEventLabel(row.eventType),
      status: outboundStatusLabel(row.status),
      mode: row.mode === "LIVE" ? "Live" : "Simulated",
      reference: row.reference,
      attemptedAt: row.lastAttemptAt ? formatDisplayDateTime(row.lastAttemptAt.toISOString()) : null,
      detail: recentDetail(row.status, row.mode, row.errorSummary),
    })),
  };
}

export async function getOutboundSummary(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertEnabled(ctx);
  return readOutboundSummary(ctx.organizationId);
}

export async function setOutboundMode(ctx: TenantContext, mode: OutboundMode) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertEnabled(ctx);
  await prisma.organizationSettings.upsert({
    where: { organizationId: ctx.organizationId },
    update: { odooOutboundMode: mode },
    create: { organizationId: ctx.organizationId, odooOutboundMode: mode },
  });
  return readOutboundSummary(ctx.organizationId);
}

export async function retryOutboundEvents(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertEnabled(ctx);
  const now = new Date();
  const due = await prisma.odooOutboundEvent.findMany({
    where: {
      organizationId: ctx.organizationId,
      attemptCount: { lt: OUTBOUND_MAX_ATTEMPTS },
      retryable: true,
      OR: [
        { status: "FAILED" },
        { status: "PENDING", nextAttemptAt: null },
        { status: "PENDING", nextAttemptAt: { lte: now } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: { id: true },
  });

  let succeeded = 0;
  let failed = 0;
  for (const row of due) {
    const updated = await deliverEvent(ctx, row.id);
    if (updated?.status === "SUCCEEDED") {
      succeeded += 1;
    } else if (updated?.status === "FAILED") {
      failed += 1;
    }
  }

  return {
    attempted: due.length,
    succeeded,
    failed,
    summary: await readOutboundSummary(ctx.organizationId),
  };
}
