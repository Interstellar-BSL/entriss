import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db/client";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";
import { buildActivityTrend } from "@/lib/rack-centre/activity-trend";
import { computeDurationMinutes } from "@/lib/analytics/visit-rows";
import {
  completionRatePercent,
  formatDurationMs,
  summarizeDurations,
} from "@/lib/rack-centre/operational-reports";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

const COMPANY_CAP = 20;
const MOVEMENT_CAP = 100;
const TREND_SCAN_CAP = 5_000;
const DURATION_SCAN_CAP = 5_000;

export type ReportsDashboardQuery = {
  dateFrom?: string;
  dateTo?: string;
  branchId?: string;
};

function parseBound(value: string | undefined, endOfDay: boolean): Date | null {
  if (!value?.trim()) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  if (value.length <= 10) {
    if (endOfDay) {
      date.setUTCHours(23, 59, 59, 999);
    } else {
      date.setUTCHours(0, 0, 0, 0);
    }
  }
  return date;
}

function defaultRange(now = new Date()) {
  const to = now;
  const from = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  from.setUTCHours(0, 0, 0, 0);
  return { from, to };
}

function dayCountBetween(from: Date, to: Date) {
  const ms = Math.max(0, to.getTime() - from.getTime());
  return Math.min(90, Math.max(1, Math.ceil(ms / (24 * 60 * 60 * 1000)) + 1));
}

export async function getReportsDashboard(ctx: TenantContext, query: ReportsDashboardQuery = {}) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);

  const now = new Date();
  const defaults = defaultRange(now);
  const from = parseBound(query.dateFrom, false) ?? defaults.from;
  const to = parseBound(query.dateTo, true) ?? defaults.to;
  const branchId = query.branchId?.trim() || null;

  const visitWhere: Prisma.VisitWhereInput = {
    organizationId: ctx.organizationId,
    ...(branchId ? { branchId } : {}),
  };
  const branchSql = branchId ? Prisma.sql`AND vis."branchId" = ${branchId}` : Prisma.empty;

  const [
    requestCount,
    checkInCount,
    checkOutCount,
    expectedVisits,
    currentlyOnsite,
    accessRequestAt,
    checkInVisits,
    checkOutVisits,
    completedDurationVisits,
    companyRows,
    companyTotals,
    returningStats,
  ] = await Promise.all([
    prisma.odooAccessRequest.count({
      where: {
        organizationId: ctx.organizationId,
        createdAt: { gte: from, lte: to },
        ...(branchId ? { branchId } : {}),
      },
    }),
    prisma.visit.count({
      where: {
        ...visitWhere,
        checkedInAt: { gte: from, lte: to },
      },
    }),
    prisma.visit.count({
      where: {
        ...visitWhere,
        checkedOutAt: { gte: from, lte: to },
      },
    }),
    prisma.visit.count({
      where: {
        ...visitWhere,
        status: { in: ["APPROVED", "CHECKED_IN", "CHECKED_OUT"] },
        OR: [
          { windowStart: { lte: to }, windowEnd: { gte: from } },
          { windowStart: null, scheduledAt: { gte: from, lte: to } },
        ],
      },
    }),
    prisma.visit.count({
      where: {
        ...visitWhere,
        status: "CHECKED_IN",
        checkedInAt: { not: null },
        checkedOutAt: null,
      },
    }),
    prisma.odooAccessRequest.findMany({
      where: {
        organizationId: ctx.organizationId,
        createdAt: { gte: from, lte: to },
        ...(branchId ? { branchId } : {}),
      },
      select: { createdAt: true },
      orderBy: { createdAt: "desc" },
      take: TREND_SCAN_CAP,
    }),
    prisma.visit.findMany({
      where: {
        ...visitWhere,
        checkedInAt: { gte: from, lte: to },
      },
      select: {
        id: true,
        checkedInAt: true,
        visitor: { select: { firstName: true, lastName: true, company: true } },
        branch: { select: { name: true } },
        odooAccessRequest: { select: { reference: true } },
      },
      orderBy: { checkedInAt: "desc" },
      take: TREND_SCAN_CAP,
    }),
    prisma.visit.findMany({
      where: {
        ...visitWhere,
        checkedOutAt: { gte: from, lte: to },
      },
      select: {
        id: true,
        checkedOutAt: true,
        visitor: { select: { firstName: true, lastName: true, company: true } },
        branch: { select: { name: true } },
        odooAccessRequest: { select: { reference: true } },
      },
      orderBy: { checkedOutAt: "desc" },
      take: TREND_SCAN_CAP,
    }),
    prisma.visit.findMany({
      where: {
        ...visitWhere,
        status: "CHECKED_OUT",
        checkedInAt: { not: null },
        checkedOutAt: { gte: from, lte: to },
      },
      select: { checkedInAt: true, checkedOutAt: true },
      take: DURATION_SCAN_CAP,
    }),
    prisma.$queryRaw<Array<{ name: string; visits: number }>>`
      SELECT
        COALESCE(NULLIF(TRIM(v.company), ''), 'Company not specified') AS name,
        COUNT(*)::int AS visits
      FROM visits vis
      INNER JOIN visitors v ON v.id = vis."visitorId"
      WHERE vis."organizationId" = ${ctx.organizationId}
        AND (
          (vis."checkedInAt" IS NOT NULL AND vis."checkedInAt" >= ${from} AND vis."checkedInAt" <= ${to})
          OR (vis."checkedOutAt" IS NOT NULL AND vis."checkedOutAt" >= ${from} AND vis."checkedOutAt" <= ${to})
          OR (vis."createdAt" >= ${from} AND vis."createdAt" <= ${to})
        )
        ${branchSql}
      GROUP BY 1
      ORDER BY visits DESC
      LIMIT ${COMPANY_CAP}
    `,
    prisma.$queryRaw<Array<{ total_visits: number; unique_companies: number }>>`
      SELECT
        COUNT(*)::int AS total_visits,
        COUNT(DISTINCT COALESCE(NULLIF(TRIM(v.company), ''), 'Company not specified'))::int AS unique_companies
      FROM visits vis
      INNER JOIN visitors v ON v.id = vis."visitorId"
      WHERE vis."organizationId" = ${ctx.organizationId}
        AND (
          (vis."checkedInAt" IS NOT NULL AND vis."checkedInAt" >= ${from} AND vis."checkedInAt" <= ${to})
          OR (vis."checkedOutAt" IS NOT NULL AND vis."checkedOutAt" >= ${from} AND vis."checkedOutAt" <= ${to})
          OR (vis."createdAt" >= ${from} AND vis."createdAt" <= ${to})
        )
        ${branchSql}
    `,
    prisma.$queryRaw<
      Array<{ returning_visitors: number; repeat_visits: number; checked_in_visitors: number }>
    >`
      SELECT
        COUNT(*) FILTER (WHERE visit_count > 1)::int AS returning_visitors,
        COALESCE(SUM(visit_count) FILTER (WHERE visit_count > 1), 0)::int AS repeat_visits,
        COUNT(*)::int AS checked_in_visitors
      FROM (
        SELECT vis."visitorId", COUNT(*)::int AS visit_count
        FROM visits vis
        WHERE vis."organizationId" = ${ctx.organizationId}
          AND vis."checkedInAt" IS NOT NULL
          ${branchSql}
        GROUP BY vis."visitorId"
      ) counts
    `,
  ]);

  const totalEvents = checkInCount + checkOutCount + requestCount;
  const checkInRate = completionRatePercent(checkInCount, expectedVisits);

  const durationMinutes = completedDurationVisits
    .map((row) => computeDurationMinutes(row.checkedInAt, row.checkedOutAt))
    .filter((value): value is number => value != null);
  const durationSummary = summarizeDurations(durationMinutes.map((m) => m * 60_000));

  const maxCompany = companyRows[0]?.visits ?? 1;
  const companies = companyRows.map((row) => ({
    name: row.name,
    visits: row.visits,
    percent: Math.round((row.visits / maxCompany) * 100),
  }));

  const trend = buildActivityTrend({
    now: to,
    dayCount: dayCountBetween(from, to),
    accessRequestAt: accessRequestAt.map((row) => row.createdAt),
    checkInAt: checkInVisits
      .map((row) => row.checkedInAt)
      .filter((value): value is Date => Boolean(value)),
    checkOutAt: checkOutVisits
      .map((row) => row.checkedOutAt)
      .filter((value): value is Date => Boolean(value)),
  });

  const movements = [
    ...checkInVisits.slice(0, MOVEMENT_CAP).map((row) => ({
      id: `in-${row.id}`,
      type: "Check-in" as const,
      at: row.checkedInAt!.toISOString(),
      atLabel: formatDisplayDateTime(row.checkedInAt) ?? "",
      visitorName: `${row.visitor.firstName} ${row.visitor.lastName}`.trim(),
      company: row.visitor.company?.trim() || "—",
      site: row.branch.name,
      reference: row.odooAccessRequest?.reference ?? "—",
    })),
    ...checkOutVisits.slice(0, MOVEMENT_CAP).map((row) => ({
      id: `out-${row.id}`,
      type: "Check-out" as const,
      at: row.checkedOutAt!.toISOString(),
      atLabel: formatDisplayDateTime(row.checkedOutAt) ?? "",
      visitorName: `${row.visitor.firstName} ${row.visitor.lastName}`.trim(),
      company: row.visitor.company?.trim() || "—",
      site: row.branch.name,
      reference: row.odooAccessRequest?.reference ?? "—",
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, MOVEMENT_CAP);

  const returningTop = await prisma.visit.groupBy({
    by: ["visitorId"],
    where: {
      organizationId: ctx.organizationId,
      checkedInAt: { not: null },
      ...(branchId ? { branchId } : {}),
    },
    _count: { _all: true },
    orderBy: { _count: { visitorId: "desc" } },
    take: 200,
  });
  const returningRowsFiltered = returningTop.filter((row) => row._count._all > 1).slice(0, 50);
  const returningVisitorIds = returningRowsFiltered.map((row) => row.visitorId);
  const returningVisitors =
    returningVisitorIds.length === 0
      ? []
      : await prisma.visitor.findMany({
          where: { organizationId: ctx.organizationId, id: { in: returningVisitorIds } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            company: true,
            visits: {
              where: { checkedInAt: { not: null } },
              orderBy: { checkedInAt: "desc" },
              take: 1,
              select: { checkedInAt: true, odooAccessRequest: { select: { reference: true } } },
            },
          },
        });

  const returningById = new Map(
    returningRowsFiltered.map((row) => [row.visitorId, row._count._all]),
  );
  const returning = returningVisitors
    .map((visitor) => ({
      visitorId: visitor.id,
      visitorName: `${visitor.firstName} ${visitor.lastName}`.trim(),
      company: visitor.company?.trim() || "—",
      visitCount: returningById.get(visitor.id) ?? 0,
      lastCheckIn: visitor.visits[0]?.checkedInAt?.toISOString() ?? null,
      lastCheckInLabel: formatDisplayDateTime(visitor.visits[0]?.checkedInAt) ?? "—",
      lastReference: visitor.visits[0]?.odooAccessRequest?.reference ?? "—",
    }))
    .sort((a, b) => b.visitCount - a.visitCount);

  const companyTotalVisits = companyTotals[0]?.total_visits ?? 0;
  const uniqueCompanies = companyTotals[0]?.unique_companies ?? 0;
  const topCompany = companyRows[0] ?? null;
  const returningVisitorsCount = returningStats[0]?.returning_visitors ?? 0;
  const repeatVisits = returningStats[0]?.repeat_visits ?? 0;
  const checkedInVisitors = returningStats[0]?.checked_in_visitors ?? 0;
  const returnRate = completionRatePercent(returningVisitorsCount, checkedInVisitors);

  return {
    generatedAt: now.toISOString(),
    timeZone: ACCESS_WINDOW_TIME_ZONE,
    filters: {
      dateFrom: from.toISOString(),
      dateTo: to.toISOString(),
      branchId,
    },
    kpis: {
      totalVisitorEvents: totalEvents,
      totalVisitorEventsDetail: `${checkInCount} check-ins · ${checkOutCount} check-outs · ${requestCount} requests`,
      checkInRatePercent: checkInRate,
      checkInRateLabel: checkInRate == null ? "No expected arrivals" : `${checkInRate}%`,
      checkInRateDetail: `${checkInCount} check-ins / ${expectedVisits} eligible expected visits`,
      checkInDenominator:
        "Eligible expected visits = approved/checked-in/checked-out visits whose access window overlaps the selected period.",
      averageVisitDurationMs: durationSummary.averageMs,
      averageVisitDurationLabel:
        durationSummary.count === 0
          ? "No completed visits"
          : formatDurationMs(durationSummary.averageMs),
      averageVisitDurationDetail: `${durationSummary.count} completed visits with check-in and checkout`,
    },
    companyKpis: {
      totalCompanyVisits: companyTotalVisits,
      uniqueCompanies,
      mostActiveCompany: topCompany?.name ?? "No company activity",
      mostActiveCompanyVisits: topCompany?.visits ?? 0,
    },
    movementKpis: {
      totalCheckIns: checkInCount,
      totalCheckOuts: checkOutCount,
      currentlyOnsite,
    },
    returningKpis: {
      returningVisitors: returningVisitorsCount,
      repeatVisits,
      returnRatePercent: returnRate,
      returnRateLabel: returnRate == null ? "No checked-in visitors" : `${returnRate}%`,
      checkedInVisitors,
    },
    activityTrend: trend,
    companies,
    movements,
    returning: {
      count: returning.length,
      items: returning,
    },
  };
}

export function companiesToCsv(rows: Array<{ name: string; visits: number }>) {
  const lines = ["Company,Visits"];
  for (const row of rows) {
    lines.push(`"${row.name.replace(/"/g, '""')}",${row.visits}`);
  }
  return lines.join("\n");
}

export function movementsToCsv(
  rows: Array<{
    type: string;
    atLabel: string;
    visitorName: string;
    company: string;
    site: string;
    reference: string;
  }>,
) {
  const lines = ["Type,When,Visitor,Company,Site,Access request"];
  for (const row of rows) {
    lines.push(
      [row.type, row.atLabel, row.visitorName, row.company, row.site, row.reference]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(","),
    );
  }
  return lines.join("\n");
}

export function returningToCsv(
  rows: Array<{
    visitorName: string;
    company: string;
    visitCount: number;
    lastCheckInLabel: string;
    lastReference: string;
  }>,
) {
  const lines = ["Visitor,Company,Visit count,Last check-in,Last request"];
  for (const row of rows) {
    lines.push(
      [
        row.visitorName,
        row.company,
        String(row.visitCount),
        row.lastCheckInLabel,
        row.lastReference,
      ]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(","),
    );
  }
  return lines.join("\n");
}
