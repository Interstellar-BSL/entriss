import type { Prisma } from "@prisma/client";

import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { readStoredAccessRequestSnapshot } from "@/lib/rack-centre/access-request-snapshot";
import type { KantechBoardFacts } from "@/lib/rack-centre/integrations-board-model";
import {
  applyKantechSimulation,
  approvedAreasForSimulation,
  assessKantechVisit,
  KANTECH_CARD_MESSAGE,
  KANTECH_EVENT_TYPE,
  type KantechAccessState,
  type KantechOperation,
  type KantechStore,
  type KantechSuccessResponse,
  type KantechVisitInput,
  type KantechVisitStatus,
  type StoredKantechOperation,
} from "@/lib/rack-centre/kantech-simulation";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

const VISIT_LIMIT = 40;
const ACTIVITY_LIMIT = 25;

export type KantechDeskVisit = {
  visitId: string;
  visitorName: string;
  reference: string;
  checkIn: string;
  checkOut: string;
  cardNumber: string | null;
  areas: string[];
  windowStartLabel: string;
  windowEndLabel: string;
  calloutTitle: string;
  calloutTone: "ready" | "waiting" | "blocked";
  canAssignCard: boolean;
  state: KantechAccessState;
  stateLabel: string;
  detail: string;
  canProvision: boolean;
  canRevoke: boolean;
  correlationId: string | null;
  lastOperation: string;
  visitHref: string;
  receptionHref: string;
};

export type KantechActivityRow = {
  id: string;
  at: string;
  visitorName: string;
  reference: string;
  operation: "Provision" | "Revoke";
  status: "Simulated success" | "Blocked";
  correlationId: string;
};

export type KantechDesk = {
  provisioned: number;
  revoked: number;
  active: number;
  lastActivity: string | null;
  visits: KantechDeskVisit[];
  activity: KantechActivityRow[];
};

export type KantechActionResult = {
  ok: boolean;
  duplicate: boolean;
  message: string;
  response: KantechSuccessResponse | null;
};

type EventRow = {
  id: string;
  createdAt: Date;
  payload: Prisma.JsonValue;
  visit?: {
    visitor: { firstName: string; lastName: string };
  } | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function readOperation(payload: Prisma.JsonValue, createdAt: Date): StoredKantechOperation | null {
  const record = asRecord(payload);
  const operation = record?.operation;
  const status = record?.status;
  const correlationId = typeof record?.correlationId === "string" ? record.correlationId : "";
  if (
    (operation !== "PROVISION_ACCESS" && operation !== "REVOKE_ACCESS") ||
    (status !== "SIMULATED_SUCCESS" && status !== "BLOCKED") ||
    !correlationId
  ) {
    return null;
  }
  return {
    operation,
    status,
    correlationId,
    createdAt: createdAt.toISOString(),
    message: typeof record?.message === "string" ? record.message : "",
    idempotencyKey: typeof record?.idempotencyKey === "string" ? record.idempotencyKey : "",
  };
}

function visitorName(firstName: string, lastName: string) {
  return `${firstName} ${lastName}`.trim();
}

function calloutFor(state: KantechAccessState, detail: string): {
  calloutTitle: string;
  calloutTone: "ready" | "waiting" | "blocked";
} {
  if (state === "ready") {
    return { calloutTitle: "Ready", calloutTone: "ready" };
  }
  if (detail === KANTECH_CARD_MESSAGE) {
    return { calloutTitle: "Missing card", calloutTone: "waiting" };
  }
  if (detail.includes("has not completed check-in")) {
    return { calloutTitle: "Not checked in", calloutTone: "blocked" };
  }
  if (state === "expired" || detail.includes("expired") || detail.includes("has ended")) {
    return { calloutTitle: "Expired window", calloutTone: "blocked" };
  }
  if (detail.includes("Approved access areas")) {
    return { calloutTitle: "Missing approved areas", calloutTone: "blocked" };
  }
  if (state === "simulated_active" || state === "simulated_revoked") {
    return { calloutTitle: state === "simulated_active" ? "Simulated active" : "Simulated revoked", calloutTone: "waiting" };
  }
  return { calloutTitle: "Blocked", calloutTone: "blocked" };
}

export function summarizeKantechEvents(
  events: Array<{ createdAt: string; payload: unknown }>,
  now: Date,
): KantechBoardFacts & { active: number } {
  let provisioned = 0;
  let revoked = 0;
  let blocked = 0;
  let lastActivityAt: string | null = null;
  const byVisit = new Map<string, { provision: boolean; revoke: boolean; windowEnd: string | null }>();

  for (const event of events) {
    const record = asRecord(event.payload);
    const operation = record?.operation;
    const status = record?.status;
    const visitId = typeof record?.visitId === "string" ? record.visitId : "";
    if (!lastActivityAt || Date.parse(event.createdAt) > Date.parse(lastActivityAt)) {
      lastActivityAt = event.createdAt;
    }
    if (status === "BLOCKED") {
      blocked += 1;
    }
    if (status !== "SIMULATED_SUCCESS" || !visitId) {
      continue;
    }
    const current = byVisit.get(visitId) ?? {
      provision: false,
      revoke: false,
      windowEnd: typeof record?.windowEnd === "string" ? record.windowEnd : null,
    };
    if (operation === "PROVISION_ACCESS") {
      provisioned += 1;
      current.provision = true;
      if (typeof record?.windowEnd === "string") {
        current.windowEnd = record.windowEnd;
      }
    }
    if (operation === "REVOKE_ACCESS") {
      revoked += 1;
      current.revoke = true;
    }
    byVisit.set(visitId, current);
  }

  let active = 0;
  for (const entry of byVisit.values()) {
    const end = entry.windowEnd ? Date.parse(entry.windowEnd) : Number.NaN;
    const expired = Number.isFinite(end) && end <= now.getTime();
    if (entry.provision && !entry.revoke && !expired) {
      active += 1;
    }
  }

  return { provisioned, revoked, blocked, active, lastActivityAt };
}

function prismaStore(now: Date): KantechStore {
  return {
    async findVisit(organizationId, visitId) {
      const row = await prisma.visit.findFirst({
        where: { id: visitId, organizationId },
        select: {
          id: true,
          organizationId: true,
          visitorId: true,
          status: true,
          checkedInAt: true,
          checkedOutAt: true,
          windowStart: true,
          windowEnd: true,
          visitor: { select: { firstName: true, lastName: true } },
          odooAccessRequest: {
            select: {
              id: true,
              reference: true,
              sourceStatus: true,
              windowStart: true,
              windowEnd: true,
              rawSnapshot: true,
            },
          },
        },
      });
      if (!row) {
        return null;
      }
      const request = row.odooAccessRequest;
      const snapshot = readStoredAccessRequestSnapshot(request?.rawSnapshot);
      const card = request
        ? await prisma.accessCard.findFirst({
            where: {
              organizationId,
              visitorId: row.visitorId,
              accessRequestId: request.id,
              cardNumber: { not: "" },
              status: { not: "INACTIVE" },
            },
            orderBy: { updatedAt: "desc" },
            select: { cardNumber: true },
          })
        : null;
      const start = row.windowStart ?? request?.windowStart ?? null;
      const end = row.windowEnd ?? request?.windowEnd ?? null;
      const checkedOut = row.status === "CHECKED_OUT" && row.checkedOutAt !== null;
      return {
        organizationId: row.organizationId,
        visitId: row.id,
        visitorId: row.visitorId,
        visitorName: visitorName(row.visitor.firstName, row.visitor.lastName),
        status: row.status as KantechVisitStatus,
        checkedIn: row.status === "CHECKED_IN" && row.checkedInAt !== null && !checkedOut,
        checkedOut,
        hasRequest: Boolean(request),
        requestApproved: (request?.sourceStatus ?? "").trim().toLowerCase() === "approved",
        reference: request?.reference?.trim() || null,
        areas: approvedAreasForSimulation(snapshot?.areasAccessed ?? []),
        windowStart: start?.toISOString() ?? null,
        windowEnd: end?.toISOString() ?? null,
        cardNumber: card?.cardNumber.trim() || null,
      };
    },
    async listOperations(organizationId, visitId) {
      const rows = await prisma.visitEvent.findMany({
        where: { organizationId, visitId, type: KANTECH_EVENT_TYPE },
        orderBy: { createdAt: "asc" },
        select: { payload: true, createdAt: true },
      });
      return rows.flatMap((row) => {
        const operation = readOperation(row.payload, row.createdAt);
        return operation ? [operation] : [];
      });
    },
    async append(organizationId, visitId, record) {
      const visit = await prisma.visit.findFirst({
        where: { id: visitId, organizationId },
        select: {
          windowStart: true,
          windowEnd: true,
          odooAccessRequest: { select: { reference: true, rawSnapshot: true, windowStart: true, windowEnd: true } },
          visitor: { select: { firstName: true, lastName: true } },
        },
      });
      const snapshot = readStoredAccessRequestSnapshot(visit?.odooAccessRequest?.rawSnapshot);
      const payload = {
        mode: "SIMULATED" as const,
        operation: record.operation,
        status: record.status,
        physicalAccessGranted: false as const,
        physicalAccessRevoked: false as const,
        correlationId: record.correlationId,
        idempotencyKey: record.idempotencyKey,
        message: record.message,
        visitId,
        visitorName: visit
          ? visitorName(visit.visitor.firstName, visit.visitor.lastName)
          : "",
        reference: visit?.odooAccessRequest?.reference ?? null,
        areas: approvedAreasForSimulation(snapshot?.areasAccessed ?? []),
        windowStart: (visit?.windowStart ?? visit?.odooAccessRequest?.windowStart)?.toISOString() ?? null,
        windowEnd: (visit?.windowEnd ?? visit?.odooAccessRequest?.windowEnd)?.toISOString() ?? null,
        recordedAt: now.toISOString(),
      };
      await prisma.visitEvent.create({
        data: {
          organizationId,
          visitId,
          type: KANTECH_EVENT_TYPE,
          payload,
        },
      });
    },
  };
}

async function auditSimulation(
  ctx: TenantContext,
  visitId: string,
  response: KantechSuccessResponse,
) {
  try {
    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "kantech.simulation",
      resourceType: "visit",
      resourceId: visitId,
      metadata: {
        mode: response.mode,
        operation: response.operation,
        status: response.status,
        physicalAccessGranted: false,
        physicalAccessRevoked: false,
        correlationId: response.correlationId,
      },
    });
  } catch {
    // The simulation record is already stored. Audit failure must not look like a Kantech acknowledgement.
  }
}

export async function runKantechSimulation(
  ctx: TenantContext,
  visitId: string,
  operation: KantechOperation,
): Promise<KantechActionResult> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  if (!visitId || visitId.length > 64) {
    return {
      ok: false,
      duplicate: false,
      message: "Visit was not found in this workspace.",
      response: null,
    };
  }
  const now = new Date();
  const result = await applyKantechSimulation({
    organizationId: ctx.organizationId,
    visitId,
    operation,
    now,
    correlationId: crypto.randomUUID(),
    store: prismaStore(now),
  });
  if (result.ok && result.response && !result.duplicate) {
    await auditSimulation(ctx, visitId, result.response);
  }
  return {
    ok: result.ok,
    duplicate: result.duplicate,
    message: result.message,
    response: result.response,
  };
}

export async function loadKantechBoardFacts(organizationId: string): Promise<KantechBoardFacts> {
  const rows = await prisma.visitEvent.findMany({
    where: { organizationId, type: KANTECH_EVENT_TYPE },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { createdAt: true, payload: true },
  });
  const summary = summarizeKantechEvents(
    rows.map((row) => ({ createdAt: row.createdAt.toISOString(), payload: row.payload })),
    new Date(),
  );
  return {
    provisioned: summary.provisioned,
    revoked: summary.revoked,
    blocked: summary.blocked,
    lastActivityAt: summary.lastActivityAt,
  };
}

export async function loadKantechDesk(organizationId: string): Promise<KantechDesk> {
  const now = new Date();
  const visitSelect = {
    id: true,
    visitorId: true,
    status: true,
    checkedInAt: true,
    checkedOutAt: true,
    windowStart: true,
    windowEnd: true,
    visitor: { select: { firstName: true, lastName: true } },
    odooAccessRequest: {
      select: {
        id: true,
        reference: true,
        sourceStatus: true,
        windowStart: true,
        windowEnd: true,
        rawSnapshot: true,
      },
    },
  } as const;
  const [checkedIn, checkedOut, approved] = await Promise.all([
    prisma.visit.findMany({
      where: { organizationId, odooAccessRequestId: { not: null }, status: "CHECKED_IN" },
      orderBy: { checkedInAt: "desc" },
      take: 20,
      select: visitSelect,
    }),
    prisma.visit.findMany({
      where: { organizationId, odooAccessRequestId: { not: null }, status: "CHECKED_OUT" },
      orderBy: { checkedOutAt: "desc" },
      take: 10,
      select: visitSelect,
    }),
    prisma.visit.findMany({
      where: { organizationId, odooAccessRequestId: { not: null }, status: "APPROVED" },
      orderBy: { updatedAt: "desc" },
      take: 10,
      select: visitSelect,
    }),
  ]);
  const visits = [...checkedIn, ...checkedOut, ...approved].slice(0, VISIT_LIMIT);

  const visitIds = visits.map((visit) => visit.id);
  const requestIds = visits.flatMap((visit) =>
    visit.odooAccessRequest ? [visit.odooAccessRequest.id] : [],
  );
  const [cards, events, activityRows] = await Promise.all([
    requestIds.length === 0
      ? Promise.resolve([])
      : prisma.accessCard.findMany({
          where: {
            organizationId,
            accessRequestId: { in: requestIds },
            cardNumber: { not: "" },
            status: { not: "INACTIVE" },
          },
          orderBy: { updatedAt: "desc" },
          select: { visitorId: true, accessRequestId: true, cardNumber: true },
        }),
    visitIds.length === 0
      ? Promise.resolve([])
      : prisma.visitEvent.findMany({
          where: { organizationId, visitId: { in: visitIds }, type: KANTECH_EVENT_TYPE },
          orderBy: { createdAt: "asc" },
          select: { visitId: true, payload: true, createdAt: true },
        }),
    prisma.visitEvent.findMany({
      where: { organizationId, type: KANTECH_EVENT_TYPE },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        createdAt: true,
        payload: true,
        visit: { select: { visitor: { select: { firstName: true, lastName: true } } } },
      },
    }),
  ]);

  const operationsByVisit = new Map<string, StoredKantechOperation[]>();
  for (const event of events) {
    const operation = readOperation(event.payload, event.createdAt);
    if (!operation) {
      continue;
    }
    const list = operationsByVisit.get(event.visitId) ?? [];
    list.push(operation);
    operationsByVisit.set(event.visitId, list);
  }

  const deskVisits: KantechDeskVisit[] = visits.flatMap((visit) => {
    const request = visit.odooAccessRequest;
    if (!request) {
      return [];
    }
    const snapshot = readStoredAccessRequestSnapshot(request.rawSnapshot);
    const areas = approvedAreasForSimulation(snapshot?.areasAccessed ?? []);
    const card = cards.find(
      (item) => item.visitorId === visit.visitorId && item.accessRequestId === request.id,
    );
    const start = visit.windowStart ?? request.windowStart;
    const end = visit.windowEnd ?? request.windowEnd;
    const checkedOut = visit.status === "CHECKED_OUT" && visit.checkedOutAt !== null;
    const input: KantechVisitInput = {
      organizationId,
      visitId: visit.id,
      visitorId: visit.visitorId,
      visitorName: visitorName(visit.visitor.firstName, visit.visitor.lastName),
      status: visit.status,
      checkedIn: visit.status === "CHECKED_IN" && visit.checkedInAt !== null && !checkedOut,
      checkedOut,
      hasRequest: true,
      requestApproved: (request.sourceStatus ?? "").trim().toLowerCase() === "approved",
      reference: request.reference?.trim() || null,
      areas,
      windowStart: start?.toISOString() ?? null,
      windowEnd: end?.toISOString() ?? null,
      cardNumber: card?.cardNumber.trim() || null,
    };
    const assessment = assessKantechVisit(input, operationsByVisit.get(visit.id) ?? [], now);
    return [
      {
        visitId: visit.id,
        visitorName: input.visitorName,
        reference: input.reference ?? "—",
        checkIn: visit.checkedInAt ? formatDisplayDateTime(visit.checkedInAt) ?? "Checked in" : "Not checked in",
        checkOut: visit.checkedOutAt ? formatDisplayDateTime(visit.checkedOutAt) ?? "Checked out" : "Not checked out",
        cardNumber: input.cardNumber,
        areas,
        windowStartLabel: formatDisplayDateTime(input.windowStart) ?? "Not available",
        windowEndLabel: formatDisplayDateTime(input.windowEnd) ?? "Not available",
        ...calloutFor(assessment.state, assessment.detail),
        canAssignCard: assessment.detail === KANTECH_CARD_MESSAGE,
        state: assessment.state,
        stateLabel: assessment.label,
        detail: assessment.detail,
        canProvision: assessment.canProvision,
        canRevoke: assessment.canRevoke,
        correlationId: assessment.correlationId,
        lastOperation: assessment.lastOperation ?? "None",
        visitHref: `/visits/${visit.id}`,
        receptionHref: "/reception",
      },
    ];
  });

  const summary = summarizeKantechEvents(
    activityRows.map((row) => ({ createdAt: row.createdAt.toISOString(), payload: row.payload })),
    now,
  );

  return {
    provisioned: summary.provisioned,
    revoked: summary.revoked,
    active: summary.active,
    lastActivity: summary.lastActivityAt,
    visits: deskVisits,
    activity: activityRows.slice(0, ACTIVITY_LIMIT).flatMap((row) => toActivity(row)),
  };
}

function toActivity(row: EventRow): KantechActivityRow[] {
  const operation = readOperation(row.payload, row.createdAt);
  if (!operation) {
    return [];
  }
  const payload = asRecord(row.payload);
  const reference = typeof payload?.reference === "string" && payload.reference.trim() ? payload.reference : "—";
  const fromVisit = row.visit
    ? visitorName(row.visit.visitor.firstName, row.visit.visitor.lastName)
    : "";
  const storedName = typeof payload?.visitorName === "string" ? payload.visitorName : "";
  return [
    {
      id: row.id,
      at: row.createdAt.toISOString(),
      visitorName: storedName || fromVisit || "Visitor",
      reference,
      operation: operation.operation === "PROVISION_ACCESS" ? "Provision" : "Revoke",
      status: operation.status === "SIMULATED_SUCCESS" ? "Simulated success" : "Blocked",
      correlationId: operation.correlationId,
    },
  ];
}
