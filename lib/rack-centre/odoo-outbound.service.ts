import { createHash, randomUUID } from "node:crypto";

import { Prisma } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit/logger";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { prisma } from "@/lib/db/client";
import { isOdooWriteConfigured } from "@/lib/integrations/odoo/odoo-config";
import {
  readReturnedExternalRef,
  readReturnedOdooVisitorId,
} from "@/lib/integrations/odoo/odoo-write-client";
import { deliverOutbound } from "@/lib/rack-centre/odoo-outbound-adapter";
import {
  OUTBOUND_CONNECTIVITY_DELAY_MS,
  isConnectivityFailureResult,
} from "@/lib/rack-centre/odoo-connectivity";
import {
  markOdooReachable,
  markOdooUnavailable,
  readConnectivityState,
} from "@/lib/rack-centre/odoo-connectivity.service";
import {
  OUTBOUND_MAX_ATTEMPTS,
  applyDeliveryResult,
  cardIssuedKey,
  cardReturnedKey,
  checkInKey,
  checkOutKey,
  decideCardVisitorDependency,
  decideCheckoutDependency,
  decideOutboundDelivery,
  eventNeedsOdooVisitorId,
  outboundEventLabel,
  outboundStatusLabel,
  parseOutboundMode,
  visitorAddedKey,
  visitorUpdatedKey,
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
  visitorReference: string | null;
  attemptCount: number;
  attemptedAt: string | null;
  responseStatus: string | null;
  odooAcknowledgment: string | null;
  correlationId: string | null;
  detail: string | null;
}

export interface OutboundSyncSummary {
  mode: OutboundMode;
  writeConfigured: boolean;
  lastOutboundAt: string | null;
  lastLiveSuccessAt: string | null;
  total: number;
  succeeded: number;
  liveSucceeded: number;
  simulatedSucceeded: number;
  failed: number;
  pending: number;
  retrying: number;
  recent: OutboundEventView[];
}

export const EMPTY_OUTBOUND_SUMMARY: OutboundSyncSummary = {
  mode: "SIMULATED",
  writeConfigured: false,
  lastOutboundAt: null,
  lastLiveSuccessAt: null,
  total: 0,
  succeeded: 0,
  liveSucceeded: 0,
  simulatedSucceeded: 0,
  failed: 0,
  pending: 0,
  retrying: 0,
  recent: [],
};

interface EnqueueInput {
  eventType: OutboundEventType;
  idempotencyKey: string;
  accessRequestId?: string | null;
  visitorId?: string | null;
  visitId?: string | null;
  requestVisitorId?: string | null;
  reference?: string | null;
  payload: Record<string, unknown>;
  /** Freeze delivery mode on the event (authorized LIVE without flipping org mode). */
  modeOverride?: OutboundMode;
}

export interface VisitorAddedOutboundResult {
  eventId: string | null;
  status: OutboundStatus | "SKIPPED";
  mode: OutboundMode | null;
  odooVisitorId: string | null;
  errorSummary: string | null;
  correlationId: string | null;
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
    correlationId: string | null;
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
      correlationId: event.correlationId,
    },
  });

  if (!event.visitId) {
    return;
  }

  const summary =
    event.status === "SUCCEEDED"
      ? event.mode === "SIMULATED"
        ? "Accepted by the simulated Odoo endpoint (not delivered to Odoo)."
        : "Confirmed by Odoo."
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
        correlationId: event.correlationId,
      },
      ctx.userId,
    );
  } catch (error) {
    console.error("[odoo-outbound] visit event failed", error);
  }
}

async function resolveOdooVisitorId(input: {
  organizationId: string;
  requestVisitorId: string | null;
  visitorId: string | null;
  accessRequestId: string | null;
  payload: unknown;
}): Promise<string | null> {
  const payload = input.payload;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>;
    if (typeof record.odooVisitorId === "string" && record.odooVisitorId.trim()) {
      return record.odooVisitorId.trim();
    }
  }

  if (input.requestVisitorId) {
    const link = await prisma.odooRequestVisitor.findFirst({
      where: { id: input.requestVisitorId, organizationId: input.organizationId },
      select: { odooVisitorId: true },
    });
    if (link?.odooVisitorId) {
      return link.odooVisitorId;
    }
  }

  if (input.visitorId && input.accessRequestId) {
    const link = await prisma.odooRequestVisitor.findFirst({
      where: {
        organizationId: input.organizationId,
        visitorId: input.visitorId,
        accessRequestId: input.accessRequestId,
      },
      select: { odooVisitorId: true },
    });
    if (link?.odooVisitorId) {
      return link.odooVisitorId;
    }
  }

  return null;
}

async function visitorAdditionReady(organizationId: string, requestVisitorId: string | null) {
  if (!requestVisitorId) {
    return { ready: true as const };
  }
  const addition = await prisma.odooOutboundEvent.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId,
        idempotencyKey: visitorAddedKey(requestVisitorId),
      },
    },
    select: { status: true, retryable: true },
  });
  if (!addition) {
    return { ready: true as const };
  }
  if (addition.status === "SUCCEEDED") {
    return { ready: true as const };
  }
  if (addition.status === "FAILED" && !addition.retryable) {
    return {
      ready: false as const,
      permanent: true as const,
      message: "Visitor addition was not accepted by Odoo. Resolve the conflict before continuing.",
    };
  }
  return {
    ready: false as const,
    permanent: false as const,
    message: "Waiting for Odoo visitor id from the visitor addition.",
  };
}

/** Card issuance only. Check-in keeps visitorAdditionReady. */
async function cardVisitorDependency(organizationId: string, requestVisitorId: string | null) {
  if (!requestVisitorId) {
    return { ready: true as const };
  }
  const addition = await prisma.odooOutboundEvent.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId,
        idempotencyKey: visitorAddedKey(requestVisitorId),
      },
    },
    select: { status: true, retryable: true, errorSummary: true, response: true },
  });
  const decision = decideCardVisitorDependency({
    odooVisitorId: null,
    addition,
  });
  if (decision.action === "deliver") {
    return { ready: true as const };
  }
  return {
    ready: false as const,
    permanent: decision.action === "block",
    message: decision.message,
  };
}

async function reconcileVisitorFromAcknowledgment(
  organizationId: string,
  requestVisitorId: string | null,
  acknowledgment: Record<string, unknown> | null | undefined,
) {
  if (!requestVisitorId || !acknowledgment) {
    return;
  }
  const visitor =
    acknowledgment.visitor &&
    typeof acknowledgment.visitor === "object" &&
    !Array.isArray(acknowledgment.visitor)
      ? (acknowledgment.visitor as Record<string, unknown>)
      : acknowledgment;
  const odooVisitorId = readReturnedOdooVisitorId(visitor);
  const externalRef = readReturnedExternalRef(visitor);
  if (!odooVisitorId && !externalRef) {
    return;
  }
  await prisma.odooRequestVisitor.updateMany({
    where: { id: requestVisitorId, organizationId },
    data: {
      ...(odooVisitorId ? { odooVisitorId } : {}),
      ...(externalRef ? { externalRef } : {}),
    },
  });
}

async function deferForConnectivity(
  eventId: string,
  mode: OutboundMode,
  now: Date,
  message: string,
) {
  return prisma.odooOutboundEvent.update({
    where: { id: eventId },
    data: {
      status: "PENDING",
      mode,
      retryable: true,
      nextAttemptAt: new Date(now.getTime() + OUTBOUND_CONNECTIVITY_DELAY_MS),
      errorSummary: message.slice(0, 500),
      lastAttemptAt: now,
    },
  });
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

  // Deliver using the mode frozen on the event so SIMULATED history never
  // upgrades to LIVE, and authorized one-off LIVE ops stay LIVE.
  const mode = (parseOutboundMode(event.mode) ?? (await currentMode(ctx.organizationId))) as OutboundMode;
  if (mode === "LIVE") {
    const connectivity = await readConnectivityState(ctx.organizationId);
    if (connectivity === "UNAVAILABLE") {
      return deferForConnectivity(
        event.id,
        mode,
        now,
        "Odoo temporarily unavailable. Event retained for delivery on reconnection.",
      );
    }
  }

  const eventType = event.eventType as OutboundEventType;

  if (eventNeedsOdooVisitorId(eventType)) {
    const odooVisitorId = await resolveOdooVisitorId({
      organizationId: ctx.organizationId,
      requestVisitorId: event.requestVisitorId,
      visitorId: event.visitorId,
      accessRequestId: event.accessRequestId,
      payload: event.payload,
    });
    if (!odooVisitorId) {
      const dependency =
        eventType === "CARD_ISSUED"
          ? await cardVisitorDependency(ctx.organizationId, event.requestVisitorId)
          : await visitorAdditionReady(ctx.organizationId, event.requestVisitorId);
      if (!dependency.ready) {
        if (dependency.permanent) {
          const updated = await prisma.odooOutboundEvent.update({
            where: { id: event.id },
            data: {
              status: "FAILED",
              mode,
              retryable: false,
              errorSummary: dependency.message,
              lastAttemptAt: now,
              nextAttemptAt: null,
              response: asJson({
                statusCode: 409,
                body: { accepted: false, error: "dependency_failed", message: dependency.message },
              }),
            },
          });
          await writeOutboundAudit(
            ctx,
            {
              id: updated.id,
              eventType,
              status: updated.status,
              mode: updated.mode,
              attemptCount: updated.attemptCount,
              reference: updated.reference,
              visitId: updated.visitId,
              errorSummary: updated.errorSummary,
              correlationId: updated.correlationId,
            },
            409,
          );
          return updated;
        }

        const next = applyDeliveryResult({
          accepted: false,
          retryable: true,
          attemptCount: event.attemptCount,
          now,
          deferred: true,
        });
        return prisma.odooOutboundEvent.update({
          where: { id: event.id },
          data: {
            status: next.status,
            mode,
            retryable: next.retryable,
            nextAttemptAt: next.nextAttemptAt,
            errorSummary: dependency.message,
            lastAttemptAt: now,
          },
        });
      }

      const payload =
        event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
          ? { ...(event.payload as Record<string, unknown>), odooVisitorId }
          : { odooVisitorId };
      await prisma.odooOutboundEvent.update({
        where: { id: event.id },
        data: { payload: asJson(payload) },
      });
    } else {
      const payload =
        event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
          ? { ...(event.payload as Record<string, unknown>), odooVisitorId }
          : { odooVisitorId };
      if (
        !(
          event.payload &&
          typeof event.payload === "object" &&
          !Array.isArray(event.payload) &&
          (event.payload as Record<string, unknown>).odooVisitorId === odooVisitorId
        )
      ) {
        await prisma.odooOutboundEvent.update({
          where: { id: event.id },
          data: { payload: asJson(payload) },
        });
      }
    }
  }

  // LIVE checkout must wait for a confirmed Odoo check-in.
// Local Entriss checkout remains independent of Odoo availability.
if (mode === "LIVE" && eventType === "CHECK_OUT" && event.visitId) {
  const priorEvents = await prisma.odooOutboundEvent.findMany({
    where: {
      organizationId: ctx.organizationId,
      visitId: event.visitId,
      eventType: {
        in: ["CHECK_IN", "CARD_ISSUED"],
      },
    },
    select: {
      eventType: true,
      status: true,
      mode: true,
      retryable: true,
      odooAcknowledgment: true,
    },
  });

  const dependency = decideCheckoutDependency(
    priorEvents.map((prior) => ({
      eventType: prior.eventType as "CHECK_IN" | "CARD_ISSUED",
      status: prior.status,
      mode: prior.mode,
      retryable: prior.retryable,
      acknowledged: prior.odooAcknowledgment !== null,
    })),
  );

  if (dependency === "defer") {
    const next = applyDeliveryResult({
      accepted: false,
      retryable: true,
      attemptCount: event.attemptCount,
      now,
      deferred: true,
    });

    return prisma.odooOutboundEvent.update({
      where: { id: event.id },
      data: {
        status: next.status,
        mode,
        retryable: next.retryable,
        nextAttemptAt: next.nextAttemptAt,
        errorSummary: "Waiting for Odoo check-in acknowledgment.",
        lastAttemptAt: now,
      },
    });
  }

  if (dependency === "reconcile") {
    return prisma.odooOutboundEvent.update({
      where: { id: event.id },
      data: {
        status: "FAILED",
        mode,
        retryable: false,
        nextAttemptAt: null,
        errorSummary:
          "Odoo check-in is not confirmed. Reconciliation is required before checkout delivery.",
        lastAttemptAt: now,
      },
    });
  }
}

  const fresh = await prisma.odooOutboundEvent.findFirstOrThrow({
    where: { id: event.id },
  });

  const attemptCount = fresh.attemptCount + 1;
  let result;
  try {
    result = await deliverOutbound(mode, fresh.payload, now);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Outbound delivery failed.";
    result = {
      accepted: false,
      retryable: true,
      statusCode: 500,
      body: { sent: false, accepted: false, error: "delivery_error", message },
      acknowledgment: null,
    };
  }

  if (
    mode === "LIVE" &&
    isConnectivityFailureResult({
      accepted: result.accepted,
      retryable: result.retryable,
      statusCode: result.statusCode,
      body: result.body,
    })
  ) {
    const message = messageFrom(result.body) ?? "Odoo temporarily unavailable.";
    await markOdooUnavailable(ctx.organizationId, message, now);
    return deferForConnectivity(fresh.id, mode, now, message);
  }

  if (result.deferred) {
    const next = applyDeliveryResult({
      accepted: false,
      retryable: true,
      attemptCount: fresh.attemptCount,
      now,
      deferred: true,
    });
    return prisma.odooOutboundEvent.update({
      where: { id: fresh.id },
      data: {
        status: next.status,
        mode,
        retryable: next.retryable,
        nextAttemptAt: next.nextAttemptAt,
        errorSummary: messageFrom(result.body),
        lastAttemptAt: now,
        response: asJson({ statusCode: result.statusCode, body: result.body }),
      },
    });
  }

  const next = applyDeliveryResult({
    accepted: result.accepted,
    retryable: result.retryable,
    attemptCount,
    now,
  });
  const errorSummary = next.status === "SUCCEEDED" ? null : messageFrom(result.body);

  const updated = await prisma.odooOutboundEvent.update({
    where: { id: fresh.id },
    data: {
      status: next.status,
      mode,
      attemptCount: next.attemptCount,
      retryable: next.retryable,
      response: asJson({ statusCode: result.statusCode, body: result.body }),
      odooAcknowledgment: result.acknowledgment ? asJson(result.acknowledgment) : undefined,
      errorSummary,
      lastAttemptAt: now,
      nextAttemptAt: next.nextAttemptAt,
      succeededAt: next.succeededAt,
    },
  });

  if (updated.status === "SUCCEEDED" && mode === "LIVE") {
    await markOdooReachable(ctx.organizationId, now);
  }

  if (updated.status === "SUCCEEDED" && updated.eventType === "VISITOR_ADDED") {
    await reconcileVisitorFromAcknowledgment(
      ctx.organizationId,
      updated.requestVisitorId,
      result.acknowledgment,
    );
  }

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
      correlationId: updated.correlationId,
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

  const correlationId = existing?.correlationId ?? randomUUID();
  const payload = {
    ...input.payload,
    eventType: input.eventType,
    correlationId,
  };
  const mode = input.modeOverride ?? (await currentMode(ctx.organizationId));

  let eventId = existing?.id ?? null;
  if (decision === "create") {
    try {
      const created = await prisma.odooOutboundEvent.create({
        data: {
          organizationId: ctx.organizationId,
          idempotencyKey: input.idempotencyKey,
          eventType: input.eventType,
          status: "PENDING",
          mode,
          accessRequestId: input.accessRequestId ?? null,
          visitorId: input.visitorId ?? null,
          visitId: input.visitId ?? null,
          requestVisitorId: input.requestVisitorId ?? null,
          reference: input.reference ?? null,
          correlationId,
          payload: asJson(payload),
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
          correlationId,
          mode,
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

  // During an Odoo outage, keep LIVE events queued without burning delivery attempts.
  if (mode === "LIVE") {
    const connectivity = await readConnectivityState(ctx.organizationId);
    if (connectivity === "UNAVAILABLE") {
      return deferForConnectivity(
        eventId,
        "LIVE",
        now,
        "Odoo temporarily unavailable. Event retained for delivery on reconnection.",
      );
    }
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
    phone?: string | null;
    reason: string;
    liveAuthorized?: boolean;
  },
): Promise<VisitorAddedOutboundResult> {
  const empty: VisitorAddedOutboundResult = {
    eventId: null,
    status: "SKIPPED",
    mode: null,
    odooVisitorId: null,
    errorSummary: null,
    correlationId: null,
  };
  try {
    const externalRef = input.requestVisitorId;
    await prisma.odooRequestVisitor.updateMany({
      where: { id: input.requestVisitorId, organizationId: ctx.organizationId },
      data: { externalRef },
    });

    const modeOverride = input.liveAuthorized ? ("LIVE" as const) : undefined;
    const delivered = await enqueueOutboundEvent(ctx, {
      eventType: "VISITOR_ADDED",
      idempotencyKey: visitorAddedKey(input.requestVisitorId),
      accessRequestId: input.accessRequestId,
      visitorId: input.visitorId,
      visitId: input.visitId,
      requestVisitorId: input.requestVisitorId,
      reference: input.reference,
      modeOverride,
      payload: {
        event: "visitor.added",
        occurredAt: new Date().toISOString(),
        reference: input.reference,
        odooId: input.odooId,
        accessRequestId: input.accessRequestId,
        requestVisitorId: input.requestVisitorId,
        externalRef,
        visitId: input.visitId,
        reason: input.reason,
        liveAuthorized: Boolean(input.liveAuthorized),
        visitor: {
          id: input.visitorId,
          name: input.fullName,
          email: input.email,
          company: input.company,
          designation: input.designation,
          phone: input.phone ?? null,
          externalRef,
        },
      },
    });

    if (!delivered) {
      return empty;
    }

    const link = await prisma.odooRequestVisitor.findFirst({
      where: { id: input.requestVisitorId, organizationId: ctx.organizationId },
      select: { odooVisitorId: true },
    });

    return {
      eventId: delivered.id,
      status: delivered.status as OutboundStatus,
      mode: parseOutboundMode(delivered.mode) ?? modeOverride ?? null,
      odooVisitorId: link?.odooVisitorId ?? null,
      errorSummary: delivered.errorSummary,
      correlationId: delivered.correlationId,
    };
  } catch (error) {
    console.error("[odoo-outbound] visitor added event failed", error);
    return {
      ...empty,
      status: "FAILED",
      errorSummary: error instanceof Error ? error.message : "Outbound delivery failed.",
    };
  }
}

export async function publishVisitorDetailUpdate(
  ctx: TenantContext,
  input: {
    requestVisitorId: string;
    accessRequestId: string;
    visitorId: string;
    visitId?: string | null;
    reference: string | null;
    odooVisitorId: string;
    patch: {
      designation?: string | null;
      phone?: string | null;
      email?: string | null;
      tag_number?: string | null;
      laptop_model?: string | null;
      serial_number?: string | null;
      external_ref?: string | null;
    };
  },
) {
  try {
    const keys = Object.keys(input.patch).sort();
    if (keys.length === 0) {
      return;
    }
    const fieldHash = createHash("sha256")
      .update(JSON.stringify(input.patch))
      .digest("hex")
      .slice(0, 16);
    await enqueueOutboundEvent(ctx, {
      eventType: "VISITOR_UPDATED",
      idempotencyKey: visitorUpdatedKey(input.requestVisitorId, fieldHash),
      accessRequestId: input.accessRequestId,
      visitorId: input.visitorId,
      visitId: input.visitId ?? null,
      requestVisitorId: input.requestVisitorId,
      reference: input.reference,
      payload: {
        event: "visitor.updated",
        occurredAt: new Date().toISOString(),
        reference: input.reference,
        odooVisitorId: input.odooVisitorId,
        requestVisitorId: input.requestVisitorId,
        patch: input.patch,
      },
    });
  } catch (error) {
    console.error("[odoo-outbound] visitor update event failed", error);
  }
}

async function hasSucceededCardIssue(
  organizationId: string,
  visitId: string,
): Promise<boolean> {
  const row = await prisma.odooOutboundEvent.findFirst({
    where: {
      organizationId,
      visitId,
      eventType: "CARD_ISSUED",
      status: "SUCCEEDED",
    },
    select: { id: true },
  });
  return Boolean(row);
}

async function hasSucceededCardReturn(
  organizationId: string,
  visitId: string,
): Promise<boolean> {
  const row = await prisma.odooOutboundEvent.findFirst({
    where: {
      organizationId,
      visitId,
      eventType: "CARD_RETURNED",
      status: "SUCCEEDED",
    },
    select: { id: true },
  });
  return Boolean(row);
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
        odooRequestVisitor: {
          select: { id: true, odooVisitorId: true, externalRef: true, addedLocally: true },
        },
      },
    });
    if (!visit?.odooAccessRequestId) {
      return;
    }

    // Card issue auto check-in / card return auto check-out in Odoo — avoid duplicate status writes.
    if (eventType === "CHECK_IN" && (await hasSucceededCardIssue(ctx.organizationId, visit.id))) {
      return;
    }
    if (eventType === "CHECK_OUT" && (await hasSucceededCardReturn(ctx.organizationId, visit.id))) {
      return;
    }

    if (visit.odooRequestVisitor?.addedLocally && !visit.odooRequestVisitor.odooVisitorId) {
      const dependency = await visitorAdditionReady(
        ctx.organizationId,
        visit.odooRequestVisitor.id,
      );
      if (dependency.ready === false && dependency.permanent) {
        // Still queue so staff can see the blocked movement, but delivery will fail permanently.
      }
    }

    const occurredAt = eventType === "CHECK_IN" ? visit.checkedInAt : visit.checkedOutAt;
    const name = `${visit.visitor.firstName} ${visit.visitor.lastName}`.trim();
    await enqueueOutboundEvent(ctx, {
      eventType,
      idempotencyKey: eventType === "CHECK_IN" ? checkInKey(visit.id) : checkOutKey(visit.id),
      accessRequestId: visit.odooAccessRequestId,
      visitorId: visit.visitorId,
      visitId: visit.id,
      requestVisitorId: visit.odooRequestVisitor?.id ?? null,
      reference: visit.odooAccessRequest?.reference ?? visit.odooAccessRequest?.odooId ?? null,
      payload: {
        event: eventType === "CHECK_IN" ? "check_in" : "check_out",
        occurredAt: (occurredAt ?? new Date()).toISOString(),
        at: (occurredAt ?? new Date()).toISOString(),
        reference: visit.odooAccessRequest?.reference ?? null,
        odooId: visit.odooAccessRequest?.odooId ?? null,
        odooVisitorId: visit.odooRequestVisitor?.odooVisitorId ?? null,
        accessRequestId: visit.odooAccessRequestId,
        requestVisitorId: visit.odooRequestVisitor?.id ?? null,
        visitId: visit.id,
        visitor: {
          id: visit.visitorId,
          odooVisitorId: visit.odooRequestVisitor?.odooVisitorId ?? null,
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

export async function publishCardIssued(
  ctx: TenantContext,
  input: {
    visitId: string;
    cardNumber: string;
    holderName: string;
    issuedAt?: Date;
  },
) {
  try {
    if (!(await rackCentreEnabled(ctx.organizationId))) {
      return;
    }
    const cardNumber = input.cardNumber.trim();
    if (!cardNumber) {
      return;
    }

    const visit = await prisma.visit.findFirst({
      where: { id: input.visitId, organizationId: ctx.organizationId },
      select: {
        id: true,
        visitorId: true,
        odooAccessRequestId: true,
        odooAccessRequest: { select: { reference: true, odooId: true } },
        odooRequestVisitor: {
          select: { id: true, odooVisitorId: true },
        },
      },
    });
    if (!visit?.odooAccessRequestId || !visit.odooRequestVisitor) {
      return;
    }

    const at = (input.issuedAt ?? new Date()).toISOString();
    await enqueueOutboundEvent(ctx, {
      eventType: "CARD_ISSUED",
      idempotencyKey: cardIssuedKey(visit.id, cardNumber),
      accessRequestId: visit.odooAccessRequestId,
      visitorId: visit.visitorId,
      visitId: visit.id,
      requestVisitorId: visit.odooRequestVisitor.id,
      reference: visit.odooAccessRequest?.reference ?? null,
      payload: {
        event: "card.issued",
        occurredAt: at,
        at,
        cardNumber,
        holderName: input.holderName,
        reference: visit.odooAccessRequest?.reference ?? null,
        odooVisitorId: visit.odooRequestVisitor.odooVisitorId,
        requestVisitorId: visit.odooRequestVisitor.id,
        visitId: visit.id,
      },
    });
  } catch (error) {
    console.error("[odoo-outbound] card issued event failed", error);
  }
}

export async function publishCardReturned(
  ctx: TenantContext,
  input: {
    visitId: string;
    returnedAt?: Date;
  },
) {
  try {
    if (!(await rackCentreEnabled(ctx.organizationId))) {
      return;
    }

    const visit = await prisma.visit.findFirst({
      where: { id: input.visitId, organizationId: ctx.organizationId },
      select: {
        id: true,
        visitorId: true,
        odooAccessRequestId: true,
        odooAccessRequest: { select: { reference: true } },
        odooRequestVisitor: {
          select: { id: true, odooVisitorId: true },
        },
      },
    });
    if (!visit?.odooAccessRequestId || !visit.odooRequestVisitor) {
      return;
    }

    const at = (input.returnedAt ?? new Date()).toISOString();
    await enqueueOutboundEvent(ctx, {
      eventType: "CARD_RETURNED",
      idempotencyKey: cardReturnedKey(visit.id),
      accessRequestId: visit.odooAccessRequestId,
      visitorId: visit.visitorId,
      visitId: visit.id,
      requestVisitorId: visit.odooRequestVisitor.id,
      reference: visit.odooAccessRequest?.reference ?? null,
      payload: {
        event: "card.returned",
        occurredAt: at,
        at,
        reference: visit.odooAccessRequest?.reference ?? null,
        odooVisitorId: visit.odooRequestVisitor.odooVisitorId,
        requestVisitorId: visit.odooRequestVisitor.id,
        visitId: visit.id,
      },
    });
  } catch (error) {
    console.error("[odoo-outbound] card returned event failed", error);
  }
}

function recentDetail(
  status: OutboundStatus,
  mode: OutboundMode,
  errorSummary: string | null,
  retrying: boolean,
) {
  if (status === "SUCCEEDED" && mode === "SIMULATED") {
    return "Simulated success — not delivered to Odoo.";
  }
  if (status === "SUCCEEDED") {
    return "Live success — confirmed by Odoo.";
  }
  if (status === "PENDING" && retrying) {
    return errorSummary ?? "Retrying.";
  }
  if (status === "PENDING") {
    return errorSummary ?? "Waiting for the next attempt.";
  }
  return errorSummary;
}

export async function readOutboundSummary(organizationId: string): Promise<OutboundSyncSummary> {
  const [mode, groups, modeGroups, recent, last, lastLive, retrying] = await Promise.all([
    currentMode(organizationId),
    prisma.odooOutboundEvent.groupBy({
      by: ["status"],
      where: { organizationId },
      _count: { _all: true },
    }),
    prisma.odooOutboundEvent.groupBy({
      by: ["status", "mode"],
      where: { organizationId, status: "SUCCEEDED" },
      _count: { _all: true },
    }),
    prisma.odooOutboundEvent.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 12,
      select: {
        id: true,
        eventType: true,
        status: true,
        mode: true,
        reference: true,
        requestVisitorId: true,
        attemptCount: true,
        retryable: true,
        lastAttemptAt: true,
        nextAttemptAt: true,
        errorSummary: true,
        correlationId: true,
        response: true,
        odooAcknowledgment: true,
      },
    }),
    prisma.odooOutboundEvent.findFirst({
      where: { organizationId, lastAttemptAt: { not: null } },
      orderBy: { lastAttemptAt: "desc" },
      select: { lastAttemptAt: true },
    }),
    prisma.odooOutboundEvent.findFirst({
      where: {
        organizationId,
        status: "SUCCEEDED",
        mode: "LIVE",
        succeededAt: { not: null },
      },
      orderBy: { succeededAt: "desc" },
      select: { succeededAt: true },
    }),
    prisma.odooOutboundEvent.count({
      where: {
        organizationId,
        status: "PENDING",
        attemptCount: { gt: 0 },
        retryable: true,
      },
    }),
  ]);

  const countFor = (status: OutboundStatus) =>
    groups.find((group) => group.status === status)?._count._all ?? 0;
  const succeeded = countFor("SUCCEEDED");
  const failed = countFor("FAILED");
  const pending = countFor("PENDING");
  const liveSucceeded =
    modeGroups.find((row) => row.status === "SUCCEEDED" && row.mode === "LIVE")?._count._all ?? 0;
  const simulatedSucceeded =
    modeGroups.find((row) => row.status === "SUCCEEDED" && row.mode === "SIMULATED")?._count
      ._all ?? 0;

  return {
    mode,
    writeConfigured: isOdooWriteConfigured(),
    lastOutboundAt: last?.lastAttemptAt
      ? formatDisplayDateTime(last.lastAttemptAt.toISOString())
      : null,
    lastLiveSuccessAt: lastLive?.succeededAt
      ? formatDisplayDateTime(lastLive.succeededAt.toISOString())
      : null,
    total: succeeded + failed + pending,
    succeeded,
    liveSucceeded,
    simulatedSucceeded,
    failed,
    pending,
    retrying,
    recent: recent.map((row) => {
      const retryingRow =
        row.status === "PENDING" && row.attemptCount > 0 && row.retryable;
      const response =
        row.response && typeof row.response === "object" && !Array.isArray(row.response)
          ? (row.response as Record<string, unknown>)
          : null;
      const statusCode =
        response && typeof response.statusCode === "number" ? String(response.statusCode) : null;
      return {
        id: row.id,
        eventType: outboundEventLabel(row.eventType),
        status: outboundStatusLabel(row.status, row.mode, retryingRow),
        mode: row.mode === "LIVE" ? "Live" : "Simulated",
        reference: row.reference,
        visitorReference: row.requestVisitorId,
        attemptCount: row.attemptCount,
        attemptedAt: row.lastAttemptAt
          ? formatDisplayDateTime(row.lastAttemptAt.toISOString())
          : null,
        responseStatus: statusCode,
        odooAcknowledgment: row.odooAcknowledgment ? "Recorded" : null,
        correlationId: row.correlationId,
        detail: recentDetail(row.status, row.mode, row.errorSummary, retryingRow),
      };
    }),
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

/**
 * Delivers due outbound events in dependency order.
 * Used by operator Retry and by the automatic resilience worker.
 * Does not replay historical simulated successes.
 */
export async function processDueOutboundEvents(
  ctx: TenantContext,
  options?: { limit?: number },
) {
  const now = new Date();
  const limit = options?.limit ?? 20;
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
    orderBy: [
      { eventType: "asc" },
      { createdAt: "asc" },
    ],
    take: limit,
    select: { id: true, eventType: true },
  });

  // Prefer visitor additions before dependent movements.
  const ordered = [
    ...due.filter((row) => row.eventType === "VISITOR_ADDED"),
    ...due.filter((row) => row.eventType !== "VISITOR_ADDED"),
  ];

  let succeeded = 0;
  let failed = 0;
  for (const row of ordered) {
    const updated = await deliverEvent(ctx, row.id);
    if (updated?.status === "SUCCEEDED") {
      succeeded += 1;
    } else if (updated?.status === "FAILED") {
      failed += 1;
    }
  }

  return {
    attempted: ordered.length,
    succeeded,
    failed,
    summary: await readOutboundSummary(ctx.organizationId),
  };
}

export async function retryOutboundEvents(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertEnabled(ctx);
  return processDueOutboundEvents(ctx, { limit: 20 });
}

/** True when a locally added visitor still lacks a confirmed Odoo visitor id. */
export async function visitorAwaitingOdooConfirmation(
  organizationId: string,
  requestVisitorId: string,
): Promise<boolean> {
  const link = await prisma.odooRequestVisitor.findFirst({
    where: { id: requestVisitorId, organizationId },
    select: { odooVisitorId: true, addedLocally: true },
  });
  if (!link?.addedLocally) {
    return false;
  }
  return !link.odooVisitorId;
}

/**
 * Blocks Entriss check-in/out when a locally added visitor was permanently
 * rejected by Odoo. Pending additions still allow the local movement; outbound
 * stays deferred until the Odoo visitor id arrives.
 */
export async function assertOdooVisitorReadyForOperationalSync(
  organizationId: string,
  visitId: string,
): Promise<void> {
  const visit = await prisma.visit.findFirst({
    where: { id: visitId, organizationId },
    select: {
      odooRequestVisitor: {
        select: { id: true, addedLocally: true, odooVisitorId: true },
      },
    },
  });
  const link = visit?.odooRequestVisitor;
  if (!link?.addedLocally || link.odooVisitorId) {
    return;
  }
  const dependency = await visitorAdditionReady(organizationId, link.id);
  if (!dependency.ready && dependency.permanent) {
    throw new ServiceError(
      "ODOO_VISITOR_UNCONFIRMED",
      dependency.message,
    );
  }
}
