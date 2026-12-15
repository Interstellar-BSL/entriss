import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db/client";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

import {
  classifyCheckInSegment,
  completionRatePercent,
  formatDurationMs,
  onsiteDurationLabel,
  summarizeDurations,
  type CheckInVisitorSegment,
} from "./operational-reports";

const PEOPLE_ON_SITE_CAP = 500;
const KIOSK_TIMING_EVENT = "kiosk.timing";
const KIOSK_TOTAL_STAGE = "qr_to_checkin_total";

function parseDayBound(value: string | undefined, endOfDay: boolean): Date | null {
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

function hostName(input: {
  hostLabel: string | null;
  hostUserName: string | null;
}): string {
  return input.hostUserName?.trim() || input.hostLabel?.trim() || "Host not specified";
}

export async function listPeopleOnSite(
  ctx: TenantContext,
  query: { q?: string; limit?: number } = {},
) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);
  const now = new Date();
  const search = query.q?.trim();
  const limit = Math.min(Math.max(query.limit ?? 100, 1), PEOPLE_ON_SITE_CAP);

  const where: Prisma.VisitWhereInput = {
    organizationId: ctx.organizationId,
    status: "CHECKED_IN",
    checkedInAt: { not: null },
    checkedOutAt: null,
    ...(search
      ? {
          OR: [
            { visitor: { firstName: { contains: search, mode: "insensitive" } } },
            { visitor: { lastName: { contains: search, mode: "insensitive" } } },
            { visitor: { company: { contains: search, mode: "insensitive" } } },
            { odooAccessRequest: { reference: { contains: search, mode: "insensitive" } } },
            { odooAccessRequest: { hostLabel: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const lagosDay = new Intl.DateTimeFormat("en-CA", {
    timeZone: ACCESS_WINDOW_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const todayStart = new Date(`${lagosDay}T00:00:00+01:00`);

  const [total, checkedInToday, rows] = await Promise.all([
    prisma.visit.count({ where }),
    prisma.visit.count({
      where: {
        organizationId: ctx.organizationId,
        status: "CHECKED_IN",
        checkedOutAt: null,
        checkedInAt: { gte: todayStart },
      },
    }),
    prisma.visit.findMany({
      where,
      orderBy: { checkedInAt: "asc" },
      take: limit,
      select: {
        id: true,
        status: true,
        checkedInAt: true,
        visitor: {
          select: { firstName: true, lastName: true, company: true },
        },
        branch: { select: { name: true } },
        host: { select: { user: { select: { name: true } } } },
        odooAccessRequest: {
          select: { reference: true, odooId: true, locationCode: true, hostLabel: true },
        },
      },
    }),
  ]);

  const items = rows.map((row) => {
    const checkedInAt = row.checkedInAt!;
    return {
      visitId: row.id,
      visitorName: `${row.visitor.firstName} ${row.visitor.lastName}`.trim(),
      company: row.visitor.company?.trim() || "—",
      host: hostName({
        hostLabel: row.odooAccessRequest?.hostLabel ?? null,
        hostUserName: row.host?.user?.name ?? null,
      }),
      approvedSite:
        row.branch.name?.trim() ||
        row.odooAccessRequest?.locationCode?.trim() ||
        "Location not specified",
      checkedInAt: checkedInAt.toISOString(),
      checkedInLabel: formatDisplayDateTime(checkedInAt) ?? checkedInAt.toISOString(),
      onsiteDuration: onsiteDurationLabel(checkedInAt, now),
      onsiteDurationMs: Math.max(0, now.getTime() - checkedInAt.getTime()),
      reference:
        row.odooAccessRequest?.reference?.trim() ||
        row.odooAccessRequest?.odooId ||
        "—",
      visitStatus: "Checked in",
    };
  });

  const durationSummary = summarizeDurations(items.map((row) => row.onsiteDurationMs));
  const averageOnsiteDurationLabel =
    durationSummary.averageMs == null
      ? "No visitors onsite"
      : onsiteDurationLabel(new Date(now.getTime() - durationSummary.averageMs), now);

  const hourCounts = Array.from({ length: 24 }, () => 0);
  for (const row of items) {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: ACCESS_WINDOW_TIME_ZONE,
        hour: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(row.checkedInAt)).find((part) => part.type === "hour")?.value ?? "0",
    );
    hourCounts[hour % 24] += 1;
  }
  const byHour = hourCounts.map((count, hour) => ({
    hour,
    label: `${String(hour).padStart(2, "0")}`,
    count,
  }));

  const companyMap = new Map<string, number>();
  for (const row of items) {
    const company = row.company?.trim() || "Company not specified";
    companyMap.set(company, (companyMap.get(company) ?? 0) + 1);
  }
  const companySorted = [...companyMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const companyPeak = companySorted[0]?.[1] ?? 1;
  const byCompany = companySorted.map(([name, count]) => ({
    name,
    count,
    percent: Math.round((count / companyPeak) * 100),
  }));

  return {
    generatedAt: now.toISOString(),
    timeZone: ACCESS_WINDOW_TIME_ZONE,
    total,
    truncated: total > items.length,
    kpis: {
      currentlyOnsite: total,
      checkedInToday,
      averageOnsiteDurationLabel,
      averageOnsiteDurationDetail:
        durationSummary.count === 0
          ? "Based on current check-ins"
          : `Across ${durationSummary.count} onsite visitor${durationSummary.count === 1 ? "" : "s"}`,
    },
    charts: {
      byHour,
      byCompany,
    },
    items: items.map(({ onsiteDurationMs: _ms, ...row }) => row),
  };
}

/**
 * Pre-check-in completion rate.
 * Denominator (eligible invited): latest invitation per request visitor that is
 * not REVOKED, created in the optional date window.
 * Numerator: those whose latest status is COMPLETED.
 */
export async function preCheckInCompletionReport(
  ctx: TenantContext,
  query: { dateFrom?: string; dateTo?: string } = {},
) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);
  const from = parseDayBound(query.dateFrom, false);
  const to = parseDayBound(query.dateTo, true);

  // Bound read: invitations only (not every request-visitor row with nested includes).
  const invitations = await prisma.preCheckIn.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(from || to
        ? {
            createdAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
    },
    orderBy: [{ requestVisitorId: "asc" }, { createdAt: "desc" }],
    take: 8_000,
    select: {
      requestVisitorId: true,
      status: true,
    },
  });

  const latestByVisitor = new Map<string, string>();
  for (const row of invitations) {
    if (!latestByVisitor.has(row.requestVisitorId)) {
      latestByVisitor.set(row.requestVisitorId, row.status);
    }
  }

  let eligible = 0;
  let completed = 0;
  for (const status of latestByVisitor.values()) {
    if (status === "REVOKED") {
      continue;
    }
    eligible += 1;
    if (status === "COMPLETED") {
      completed += 1;
    }
  }

  const rate = completionRatePercent(completed, eligible);
  return {
    generatedAt: new Date().toISOString(),
    dateFrom: from?.toISOString() ?? null,
    dateTo: to?.toISOString() ?? null,
    denominatorDefinition:
      "Eligible invited visitors = request visitors with a non-revoked invitation (latest PreCheckIn in the date filter, newest 8,000 invitation rows scanned). Revoked invitations are excluded. One invitation counted per request visitor.",
    eligibleInvited: eligible,
    completedPreCheckIns: completed,
    incomplete: Math.max(0, eligible - completed),
    completionRatePercent: rate,
    completionRateLabel: rate == null ? "No eligible invitations" : `${rate}%`,
  };
}

export async function averageCheckInTimeReport(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);

  const events = await prisma.visitEvent.findMany({
    where: {
      organizationId: ctx.organizationId,
      type: KIOSK_TIMING_EVENT,
    },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: {
      id: true,
      visitId: true,
      payload: true,
      createdAt: true,
    },
  });

  const bySegment: Record<CheckInVisitorSegment, number[]> = {
    pre_registered: [],
    assisted: [],
    returning: [],
  };
  const all: number[] = [];

  for (const event of events) {
    const payload = (event.payload ?? {}) as Record<string, unknown>;
    const stage = typeof payload.stage === "string" ? payload.stage : null;
    const durationMs =
      typeof payload.durationMs === "number" && Number.isFinite(payload.durationMs)
        ? Math.max(0, Math.round(payload.durationMs))
        : null;
    if (stage !== KIOSK_TOTAL_STAGE || durationMs == null) {
      continue;
    }
    const segment = classifyCheckInSegment({
      preCheckInCompleted: payload.preCheckInCompleted === true,
      returning: payload.returning === true,
    });
    bySegment[segment].push(durationMs);
    all.push(durationMs);
  }

  const overall = summarizeDurations(all);
  if (overall.count === 0) {
    return {
      generatedAt: new Date().toISOString(),
      emptyMessage: "No measured check-ins yet",
      overall,
      segments: {
        pre_registered: summarizeDurations([]),
        assisted: summarizeDurations([]),
        returning: summarizeDurations([]),
      },
      labels: {
        overallAverage: "No measured check-ins yet",
      },
    };
  }

  return {
    generatedAt: new Date().toISOString(),
    emptyMessage: null,
    overall,
    segments: {
      pre_registered: summarizeDurations(bySegment.pre_registered),
      assisted: summarizeDurations(bySegment.assisted),
      returning: summarizeDurations(bySegment.returning),
    },
    labels: {
      overallAverage: formatDurationMs(overall.averageMs),
      overallMedian: formatDurationMs(overall.medianMs),
      overallMin: formatDurationMs(overall.minMs),
      overallMax: formatDurationMs(overall.maxMs),
    },
  };
}

export async function recordKioskCheckInTiming(
  ctx: TenantContext,
  input: {
    visitId: string;
    durationMs: number;
    stage?: string;
    preCheckInCompleted?: boolean;
    returning?: boolean;
    sessionId?: string | null;
  },
) {
  requirePermission(ctx, PERMISSIONS.VISIT_CHECK_IN);
  await assertRackCentreEnabled(ctx);

  const visit = await prisma.visit.findFirst({
    where: { id: input.visitId, organizationId: ctx.organizationId },
    select: { id: true, checkedInAt: true },
  });
  if (!visit?.checkedInAt) {
    return { recorded: false, reason: "Visit is not checked in." };
  }

  const stage = input.stage?.trim() || KIOSK_TOTAL_STAGE;
  const durationMs = Math.max(0, Math.min(Math.round(input.durationMs), 30 * 60_000));
  const idempotencyHint = `${visit.id}:${stage}:${Math.round(visit.checkedInAt.getTime() / 1000)}`;

  const recent = await prisma.visitEvent.findMany({
    where: {
      organizationId: ctx.organizationId,
      visitId: visit.id,
      type: KIOSK_TIMING_EVENT,
    },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, payload: true },
  });
  const existing = recent.find((row) => {
    const payload = (row.payload ?? {}) as Record<string, unknown>;
    return payload.idempotencyHint === idempotencyHint;
  });
  if (existing) {
    return { recorded: true, duplicate: true, eventId: existing.id };
  }

  const event = await prisma.visitEvent.create({
    data: {
      organizationId: ctx.organizationId,
      visitId: visit.id,
      type: KIOSK_TIMING_EVENT,
      actorId: ctx.userId,
      payload: {
        stage,
        durationMs,
        preCheckInCompleted: Boolean(input.preCheckInCompleted),
        returning: Boolean(input.returning),
        sessionId: input.sessionId ?? null,
        idempotencyHint,
        source: "kiosk_timing",
      },
    },
    select: { id: true },
  });

  return { recorded: true, duplicate: false, eventId: event.id };
}

export function peopleOnSiteToCsv(
  items: Array<{
    visitorName: string;
    company: string;
    host: string;
    approvedSite: string;
    checkedInLabel: string;
    onsiteDuration: string;
    reference: string;
    visitStatus: string;
  }>,
) {
  const header = [
    "Visitor",
    "Company",
    "Host",
    "Approved site",
    "Check-in",
    "Onsite duration",
    "Access request",
    "Visit status",
  ];
  const lines = [header.join(",")];
  for (const row of items) {
    lines.push(
      [
        row.visitorName,
        row.company,
        row.host,
        row.approvedSite,
        row.checkedInLabel,
        row.onsiteDuration,
        row.reference,
        row.visitStatus,
      ]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(","),
    );
  }
  return lines.join("\n");
}
