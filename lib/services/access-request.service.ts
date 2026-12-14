import { prisma } from "@/lib/db/client";
import { buildPaginatedResult, type PaginatedResult } from "@/lib/api/pagination";
import {
  matchVisitorCheckIns,
  readStoredAccessRequestSnapshot,
} from "@/lib/rack-centre/access-request-snapshot";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission } from "@/lib/tenant/tenant-context";
import type { TenantContext } from "@/lib/tenant/tenant-context";
import type { listAccessRequestsQuerySchema } from "@/lib/validations/api";
import type { Prisma, VisitStatus } from "@prisma/client";
import type { z } from "zod";

import { accessRequestsToCsv } from "@/lib/rack-centre/access-request-csv";
import { evaluateAccessWindow, type AccessWindowResult } from "@/lib/rack-centre/access-window";
import { identityByVisitorId } from "@/lib/rack-centre/identity.service";
import {
  latestInvitationEmails,
  type InvitationEmailStatus,
} from "@/lib/rack-centre/invitation-email";
import { preCheckInStatusByRequestVisitor } from "@/lib/rack-centre/precheckin.service";
import { hseCompliance } from "@/lib/rack-centre/visitor-compliance";
import { abandonStaleSyncRuns } from "@/lib/integrations/odoo/sync-lifecycle";

import { AccessRequestNotFoundError, ServiceError } from "./errors";

export type ListAccessRequestsQuery = z.infer<typeof listAccessRequestsQuerySchema>;

export async function assertRackCentreEnabled(ctx: TenantContext) {
  const enabled = await isRackCentrePocEnabled(ctx.organizationId);

  if (!enabled) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }
}

export type AccessRequestSummary = {
  id: string;
  odooId: string;
  reference: string | null;
  companyName: string | null;
  hostLabel: string | null;
  locationCode: string | null;
  sourceStatus: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  visitorCount: number;
  /** Visitors imported from Odoo. Current visitors are `visitorCount`. */
  originalVisitorCount: number;
  createdAt: string;
  updatedAt: string;
  lastSyncAt: string | null;
  syncStatus: string | null;
};

export type AccessRequestSyncRun = {
  id: string;
  status: string;
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
};

export type AccessRequestVisitorSummary = {
  id: string;
  visitorId: string;
  odooPartnerId: string;
  name: string;
  company: string | null;
  phone: string | null;
  email: string | null;
  photoUrl: string | null;
  checkInStatus: string | null;
  checkInKnown: boolean;
  visitId: string | null;
  /** Entriss visit status. Null when this person has no projected visit. */
  visitStatus: VisitStatus | null;
  /** False when this person was imported. True when added in Rack Centre. */
  addedLocally: boolean;
  preCheckInStatus: "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "REVOKED" | "EXPIRED";
  invitationEmailStatus: InvitationEmailStatus;
  invitationLastSentAt: string | null;
  identityStatus: "Not started" | "Pending" | "Verified" | "Failed" | "Manual review";
  hseStatus: string;
  preCheckInPercent: number;
  qrAvailable: boolean;
  windowStart: string | null;
  windowEnd: string | null;
  arrivalState: "allowed" | "early" | "expired" | "unset";
  arrivalMessage: string | null;
};

export type AccessCardSummary = {
  id: string;
  odooCardId: string;
  cardNumber: string;
  status: string;
  visitorId: string;
  validFrom: string | null;
  validTo: string | null;
};

export type AccessRequestDetail = AccessRequestSummary & {
  hostMemberId: string | null;
  branchId: string | null;
  sourceUpdatedAt: string | null;
  purpose: string | null;
  description: string | null;
  areasAccessed: string[];
  requestedBy: string | null;
  approvedBy: string | null;
  approvedAutomatically: boolean;
  visitors: AccessRequestVisitorSummary[];
  cards: AccessCardSummary[];
  importRuns: AccessRequestSyncRun[];
};

function arrivalStateFor(
  arrival: AccessWindowResult | null,
): AccessRequestVisitorSummary["arrivalState"] {
  if (!arrival) {
    return "unset";
  }
  if (arrival.allowed) {
    return "allowed";
  }
  return arrival.code === "ACCESS_TOO_EARLY" ? "early" : "expired";
}

function toIso(value: Date | null) {
  return value ? value.toISOString() : null;
}

const syncRunSelect = {
  id: true,
  status: true,
  trigger: true,
  startedAt: true,
  finishedAt: true,
} as const;

function toSummary(
  row: {
    id: string;
    odooId: string;
    reference: string | null;
    companyName: string | null;
    hostLabel: string | null;
    locationCode: string | null;
    sourceStatus: string | null;
    windowStart: Date | null;
    windowEnd: Date | null;
    createdAt: Date;
    updatedAt: Date;
    lastSyncRun: {
      status: string;
      startedAt: Date;
      finishedAt: Date | null;
    } | null;
    _count?: { requestVisitors: number };
    requestVisitors?: Array<{ addedLocally?: boolean }>;
    originalVisitorCount?: number;
  },
): AccessRequestSummary {
  const listed = row.requestVisitors;
  const visitorCount = listed?.length ?? row._count?.requestVisitors ?? 0;
  const originalVisitorCount =
    row.originalVisitorCount ??
    (listed ? listed.filter((visitor) => !visitor.addedLocally).length : visitorCount);
  return {
    id: row.id,
    odooId: row.odooId,
    reference: row.reference,
    companyName: row.companyName,
    hostLabel: row.hostLabel,
    locationCode: row.locationCode,
    sourceStatus: row.sourceStatus,
    windowStart: toIso(row.windowStart),
    windowEnd: toIso(row.windowEnd),
    visitorCount,
    originalVisitorCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastSyncAt: toIso(row.lastSyncRun?.finishedAt ?? row.lastSyncRun?.startedAt ?? null),
    syncStatus: row.lastSyncRun?.status ?? null,
  };
}

function toSyncRun(run: {
  id: string;
  status: string;
  trigger: string;
  startedAt: Date;
  finishedAt: Date | null;
} | null): AccessRequestSyncRun[] {
  if (!run) {
    return [];
  }
  return [
    {
      id: run.id,
      status: run.status,
      trigger: run.trigger,
      startedAt: run.startedAt.toISOString(),
      finishedAt: toIso(run.finishedAt),
    },
  ];
}

function accessRequestPhase(
  row: { windowStart: Date | null; windowEnd: Date | null },
  now: Date,
) {
  if (row.windowEnd && row.windowEnd < now) {
    return 2;
  }
  if (row.windowStart && row.windowStart > now) {
    return 1;
  }
  return 0;
}

function compareAccessRequestWindows(
  left: { windowStart: Date | null; windowEnd: Date | null; createdAt: Date },
  right: { windowStart: Date | null; windowEnd: Date | null; createdAt: Date },
  now: Date,
) {
  const phase = accessRequestPhase(left, now) - accessRequestPhase(right, now);
  if (phase !== 0) {
    return phase;
  }
  const group = accessRequestPhase(left, now);
  if (group === 0) {
    const leftEnd = left.windowEnd?.getTime() ?? Number.POSITIVE_INFINITY;
    const rightEnd = right.windowEnd?.getTime() ?? Number.POSITIVE_INFINITY;
    return leftEnd - rightEnd;
  }
  if (group === 1) {
    return (left.windowStart?.getTime() ?? 0) - (right.windowStart?.getTime() ?? 0);
  }
  const byEnd = (right.windowEnd?.getTime() ?? 0) - (left.windowEnd?.getTime() ?? 0);
  return byEnd !== 0 ? byEnd : right.createdAt.getTime() - left.createdAt.getTime();
}

/**
 * Page of request ids in the Command Centre register order without shipping
 * every matching row to the app (critical for ~2k Neon rows).
 */
async function rankedAccessRequestPageIds(
  where: Prisma.OdooAccessRequestWhereInput,
  now: Date,
  offset: number,
  limit: number,
): Promise<string[]> {
  const organizationId =
    typeof where.organizationId === "string" ? where.organizationId : null;
  const orgOnly =
    organizationId &&
    Object.keys(where).length === 1 &&
    where.organizationId === organizationId;

  if (orgOnly) {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id
      FROM odoo_access_requests
      WHERE "organizationId" = ${organizationId}
      ORDER BY
        CASE
          WHEN "windowEnd" IS NOT NULL AND "windowEnd" < ${now} THEN 2
          WHEN "windowStart" IS NOT NULL AND "windowStart" > ${now} THEN 1
          ELSE 0
        END ASC,
        CASE
          WHEN ("windowEnd" IS NULL OR "windowEnd" >= ${now})
           AND ("windowStart" IS NULL OR "windowStart" <= ${now})
          THEN COALESCE("windowEnd", TIMESTAMPTZ 'infinity')
        END ASC NULLS LAST,
        CASE
          WHEN "windowStart" IS NOT NULL AND "windowStart" > ${now}
          THEN "windowStart"
        END ASC NULLS LAST,
        CASE
          WHEN "windowEnd" IS NOT NULL AND "windowEnd" < ${now}
          THEN "windowEnd"
        END DESC NULLS LAST,
        "createdAt" DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
    return rows.map((row) => row.id);
  }

  const ranked = await prisma.odooAccessRequest.findMany({
    where,
    select: {
      id: true,
      windowStart: true,
      windowEnd: true,
      createdAt: true,
    },
  });
  ranked.sort((left, right) => compareAccessRequestWindows(left, right, now));
  return ranked.slice(offset, offset + limit).map((row) => row.id);
}

function accessRequestListWhere(
  organizationId: string,
  query: ListAccessRequestsQuery,
  now: Date,
): Prisma.OdooAccessRequestWhereInput {
  const where: Prisma.OdooAccessRequestWhereInput = {
    organizationId,
    ...(query.reference
      ? { reference: { contains: query.reference, mode: "insensitive" } }
      : {}),
    ...(query.organization
      ? { companyName: { contains: query.organization, mode: "insensitive" } }
      : {}),
    ...(query.dateFrom || query.dateTo
      ? {
          windowStart: {
            ...(query.dateFrom ? { gte: query.dateFrom } : {}),
            ...(query.dateTo ? { lte: query.dateTo } : {}),
          },
        }
      : {}),
  };

  const narrowed: Prisma.OdooAccessRequestWhereInput[] = [];
  if (query.eligible === "open") {
    narrowed.push({
      OR: [{ windowEnd: null }, { windowEnd: { gte: now } }],
    });
  }
  if (query.q) {
    narrowed.push({
      OR: [
        { reference: { contains: query.q, mode: "insensitive" } },
        { companyName: { contains: query.q, mode: "insensitive" } },
        { odooId: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }
  if (query.phase === "expired") {
    narrowed.push({ windowEnd: { lt: now } });
  } else if (query.phase === "upcoming") {
    narrowed.push({ windowStart: { gt: now } });
  } else if (query.phase === "active") {
    narrowed.push({
      AND: [
        { OR: [{ windowEnd: null }, { windowEnd: { gte: now } }] },
        { OR: [{ windowStart: null }, { windowStart: { lte: now } }] },
      ],
    });
  }
  if (query.location) {
    where.locationCode = { contains: query.location, mode: "insensitive" };
  }
  if (narrowed.length > 0) {
    where.AND = narrowed;
  }
  return where;
}

export async function listAccessRequests(
  ctx: TenantContext,
  query: ListAccessRequestsQuery,
): Promise<PaginatedResult<AccessRequestSummary>> {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  await assertRackCentreEnabled(ctx);

  const now = new Date();
  const where = accessRequestListWhere(ctx.organizationId, query, now);

  const listSelect = {
    id: true,
    odooId: true,
    reference: true,
    companyName: true,
    hostLabel: true,
    locationCode: true,
    sourceStatus: true,
    windowStart: true,
    windowEnd: true,
    createdAt: true,
    updatedAt: true,
    lastSyncRun: { select: syncRunSelect },
    _count: { select: { requestVisitors: true } },
  } as const;

  if (query.eligible !== "open") {
    const pageIds = await rankedAccessRequestPageIds(where, now, query.offset, query.limit);
    const [total, rows] = await Promise.all([
      prisma.odooAccessRequest.count({ where }),
      pageIds.length
        ? prisma.odooAccessRequest.findMany({
            where: { organizationId: ctx.organizationId, id: { in: pageIds } },
            select: listSelect,
          })
        : Promise.resolve([]),
    ]);
    const order = new Map(pageIds.map((id, index) => [id, index]));
    rows.sort((left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
    const counts = await visitorCountMap(
      ctx.organizationId,
      rows.map((row) => row.id),
    );
    return buildPaginatedResult(
      rows.map((row) => toSummary({ ...row, ...counts.get(row.id) })),
      total,
      query.limit,
      query.offset,
    );
  }

  const [rows, total] = await Promise.all([
    prisma.odooAccessRequest.findMany({
      where,
      orderBy: [{ windowEnd: { sort: "asc", nulls: "last" } }],
      skip: query.offset,
      take: query.limit,
      select: listSelect,
    }),
    prisma.odooAccessRequest.count({ where }),
  ]);

  const counts = await visitorCountMap(
    ctx.organizationId,
    rows.map((row) => row.id),
  );
  return buildPaginatedResult(
    rows.map((row) => toSummary({ ...row, ...counts.get(row.id) })),
    total,
    query.limit,
    query.offset,
  );
}

/** Filtered register export. Reloads stored requests only; it does not call Odoo. */
export async function exportAccessRequestsCsv(
  ctx: TenantContext,
  query: ListAccessRequestsQuery,
) {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  await assertRackCentreEnabled(ctx);
  const now = new Date();
  const where = accessRequestListWhere(ctx.organizationId, query, now);
  const rows = await prisma.odooAccessRequest.findMany({
    where,
    select: {
      id: true,
      odooId: true,
      reference: true,
      companyName: true,
      locationCode: true,
      sourceStatus: true,
      windowStart: true,
      windowEnd: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: "desc" }],
    take: 5_000,
  });
  rows.sort((left, right) => compareAccessRequestWindows(left, right, now));
  const counts = await visitorCountMap(
    ctx.organizationId,
    rows.map((row) => row.id),
  );
  return accessRequestsToCsv(
    rows.map((row) => {
      const count = counts.get(row.id);
      return {
        reference: row.reference,
        odooId: row.odooId,
        companyName: row.companyName,
        locationCode: row.locationCode,
        windowStart: row.windowStart?.toISOString() ?? null,
        windowEnd: row.windowEnd?.toISOString() ?? null,
        sourceStatus: row.sourceStatus,
        originalVisitorCount: count?.originalVisitorCount ?? 0,
        visitorCount: count?.visitorCount ?? 0,
      };
    }),
  );
}

/** Approved requests whose access window has not ended, plus the latest five. */
export async function getCommandCentreAccessRequests(
  ctx: TenantContext,
): Promise<{ activeCount: number; latest: AccessRequestSummary[] }> {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  await assertRackCentreEnabled(ctx);
  // Stale sync cleanup is not required for dashboard paint — run after response path elsewhere.

  const now = new Date();
  const activeWhere: Prisma.OdooAccessRequestWhereInput = {
    organizationId: ctx.organizationId,
    OR: [{ windowEnd: null }, { windowEnd: { gte: now } }],
  };

  const [activeCount, rows] = await Promise.all([
    prisma.odooAccessRequest.count({ where: activeWhere }),
    prisma.odooAccessRequest.findMany({
      where: activeWhere,
      orderBy: [{ windowEnd: { sort: "asc", nulls: "last" } }],
      take: 5,
      select: {
        id: true,
        odooId: true,
        reference: true,
        companyName: true,
        hostLabel: true,
        locationCode: true,
        sourceStatus: true,
        windowStart: true,
        windowEnd: true,
        createdAt: true,
        updatedAt: true,
        lastSyncRun: { select: syncRunSelect },
        _count: { select: { requestVisitors: true } },
      },
    }),
  ]);

  const counts = await visitorCountMap(
    ctx.organizationId,
    rows.map((row) => row.id),
  );
  return {
    activeCount,
    latest: rows.map((row) => toSummary({ ...row, ...counts.get(row.id) })),
  };
}

async function visitorCountMap(organizationId: string, requestIds: string[]) {
  const map = new Map<string, { originalVisitorCount: number; visitorCount: number }>();
  if (requestIds.length === 0) {
    return map;
  }
  const rows = await prisma.odooRequestVisitor.groupBy({
    by: ["accessRequestId", "addedLocally"],
    where: { organizationId, accessRequestId: { in: requestIds } },
    _count: { _all: true },
  });
  for (const row of rows) {
    const current = map.get(row.accessRequestId) ?? {
      originalVisitorCount: 0,
      visitorCount: 0,
    };
    current.visitorCount += row._count._all;
    if (!row.addedLocally) {
      current.originalVisitorCount += row._count._all;
    }
    map.set(row.accessRequestId, current);
  }
  return map;
}

export async function getAccessRequest(
  ctx: TenantContext,
  requestId: string,
): Promise<AccessRequestDetail> {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  await assertRackCentreEnabled(ctx);
  await abandonStaleSyncRuns(ctx.organizationId);

  const row = await prisma.odooAccessRequest.findFirst({
    where: { id: requestId, organizationId: ctx.organizationId },
    include: {
      lastSyncRun: { select: syncRunSelect },
      requestVisitors: {
        include: {
          visitor: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              company: true,
              photoUrl: true,
            },
          },
          visit: { select: { status: true } },
        },
        orderBy: [{ createdAt: "asc" }],
      },
      cards: { orderBy: [{ createdAt: "asc" }] },
    },
  });

  if (!row) {
    throw new AccessRequestNotFoundError(requestId);
  }

  const snapshot = readStoredAccessRequestSnapshot(row.rawSnapshot);
  const [preCheckIns, identities, grace, branch] = await Promise.all([
    preCheckInStatusByRequestVisitor(
      ctx.organizationId,
      row.requestVisitors.map((link) => link.id),
    ),
    identityByVisitorId(
      ctx.organizationId,
      row.requestVisitors.map((link) => link.visitorId),
    ),
    prisma.organizationSettings.findUnique({
      where: { organizationId: ctx.organizationId },
      select: {
        earlyArrivalGraceMinutes: true,
        lateArrivalGraceMinutes: true,
      },
    }),
    row.branchId
      ? prisma.branch.findFirst({
          where: { id: row.branchId, organizationId: ctx.organizationId },
          select: { timezone: true },
        })
      : Promise.resolve(null),
  ]);
  const visitorIds = row.requestVisitors.map((link) => link.visitorId);
  const hseRows = visitorIds.length
    ? await prisma.hseCompletion.findMany({
        where: { organizationId: ctx.organizationId, visitorId: { in: visitorIds } },
        orderBy: { createdAt: "desc" },
        select: {
          visitorId: true,
          status: true,
          validity: { select: { validUntil: true } },
        },
      })
    : [];
  const hseByVisitor = new Map<string, { status: string; validUntil: Date | null }>();
  for (const completion of hseRows) {
    if (!hseByVisitor.has(completion.visitorId)) {
      hseByVisitor.set(completion.visitorId, {
        status: completion.status,
        validUntil: completion.validity?.validUntil ?? null,
      });
    }
  }
  const invitationEmails = await latestInvitationEmails(
    ctx.organizationId,
    [...preCheckIns.values()]
      .map((item) => item.preCheckInId)
      .filter((id): id is string => Boolean(id)),
  );
  const arrivalNow = new Date();
  const visitors = matchVisitorCheckIns(
    row.requestVisitors.map((link) => ({
      id: link.id,
      visitorId: link.visitorId,
      odooPartnerId: link.odooPartnerId,
      name: `${link.visitor.firstName} ${link.visitor.lastName}`.trim(),
      company: link.visitor.company,
      phone: link.visitor.phone,
      email: link.visitor.email,
      photoUrl: link.visitor.photoUrl,
      visitId: link.visitId,
      visitStatus: link.visit?.status ?? null,
      addedLocally: link.addedLocally,
      windowStart: link.windowStart ?? row.windowStart,
      windowEnd: link.windowEnd ?? row.windowEnd,
    })),
    snapshot,
  ).map((visitor) => {
    const preCheckIn = preCheckIns.get(visitor.id);
    const arrival = visitor.windowStart && visitor.windowEnd
      ? evaluateAccessWindow({
          now: arrivalNow,
          windowStart: visitor.windowStart,
          windowEnd: visitor.windowEnd,
          earlyGraceMinutes: grace?.earlyArrivalGraceMinutes ?? 0,
          lateGraceMinutes: grace?.lateArrivalGraceMinutes ?? 0,
          timeZone: branch?.timezone ?? undefined,
        })
      : null;
    return {
      ...visitor,
      windowStart: toIso(visitor.windowStart),
      windowEnd: toIso(visitor.windowEnd),
      arrivalState: arrivalStateFor(arrival),
      arrivalMessage: arrival && !arrival.allowed ? arrival.message : null,
      preCheckInStatus: preCheckIn?.status ?? "NOT_STARTED",
      preCheckInPercent: preCheckIn?.completionPercentage ?? 0,
      invitationEmailStatus: preCheckIn?.preCheckInId
        ? invitationEmails.get(preCheckIn.preCheckInId)?.status ?? "not_sent"
        : "not_sent",
      invitationLastSentAt: preCheckIn?.preCheckInId
        ? invitationEmails.get(preCheckIn.preCheckInId)?.lastSentAt ?? null
        : null,
      qrAvailable: preCheckIn?.qrAvailable ?? false,
      identityStatus: identities.get(visitor.visitorId)?.status ?? "Not started",
      hseStatus: hseCompliance({
        status: hseByVisitor.get(visitor.visitorId)?.status ?? null,
        validUntil: hseByVisitor.get(visitor.visitorId)?.validUntil ?? null,
        now: arrivalNow,
      }).label,
    };
  });

  return {
    ...toSummary({ ...row, requestVisitors: row.requestVisitors }),
    hostMemberId: row.hostMemberId,
    branchId: row.branchId,
    sourceUpdatedAt: toIso(row.sourceUpdatedAt),
    purpose: snapshot?.purpose ?? null,
    description: snapshot?.description ?? null,
    areasAccessed: snapshot?.areasAccessed ?? [],
    requestedBy: snapshot?.requestedBy ?? null,
    approvedBy: snapshot?.approvedBy ?? null,
    approvedAutomatically: snapshot?.approvedAutomatically ?? false,
    visitors,
    cards: row.cards.map((card) => ({
      id: card.id,
      odooCardId: card.odooCardId,
      cardNumber: card.cardNumber,
      status: card.status,
      visitorId: card.visitorId,
      validFrom: toIso(card.validFrom),
      validTo: toIso(card.validTo),
    })),
    importRuns: toSyncRun(row.lastSyncRun),
  };
}
