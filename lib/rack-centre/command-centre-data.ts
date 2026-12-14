import { prisma } from "@/lib/db/client";
import { getTenantContext } from "@/lib/auth/session";
import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";
import { activityTrendDays, buildActivityTrend, type ActivityTrendPoint } from "@/lib/rack-centre/activity-trend";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { countPendingPreCheckIns } from "@/lib/rack-centre/precheckin.service";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import type { AccessRequestSummary } from "@/lib/services/access-request.service";
import { getCommandCentreAccessRequests } from "@/lib/services/access-request.service";
import { ServiceError } from "@/lib/services/errors";
import { hasPermission, PermissionDeniedError } from "@/lib/tenant/tenant-context";

export interface CommandCentreKpi {
  label: string;
  value: number | null;
  note: string;
}

export interface CommandCentreFeedItem {
  id: string;
  kind: "invitation_sent" | "invitation_resent" | "visitor_added" | "check_in" | "check_out";
  label: string;
  detail: string;
  time: string;
}

export interface CommandCentreTrend {
  points: ActivityTrendPoint[];
  note: string | null;
  includeAccessRequests: boolean;
}

export interface CommandCentreData {
  kpis: CommandCentreKpi[];
  trend: CommandCentreTrend;
  requests: AccessRequestSummary[];
  requestsNote: string | null;
  feed: CommandCentreFeedItem[];
  feedNote: string | null;
}

function sectionNote(error: unknown, fallback: string) {
  if (error instanceof PermissionDeniedError) {
    return "Not available for this role.";
  }
  if (error instanceof ServiceError && error.code !== "RACK_CENTRE_DISABLED") {
    return fallback;
  }
  return fallback;
}

function personName(visitor: { firstName: string; lastName: string }) {
  return `${visitor.firstName} ${visitor.lastName}`.trim();
}

function readReference(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }
  const reference = (metadata as { reference?: unknown }).reference;
  return typeof reference === "string" && reference.trim() ? reference : null;
}

const AUDIT_EVENTS = {
  INVITATION_SENT: { kind: "invitation_sent", label: "Invitation sent" },
  INVITATION_RESENT: { kind: "invitation_resent", label: "Invitation resent" },
  VISITOR_ADDED: { kind: "visitor_added", label: "Visitor added" },
} as const;

const compactStamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function stamp(value: Date) {
  return compactStamp.format(value);
}

function metaString(metadata: unknown, key: string) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }
  const value = (metadata as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

const lagosDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function relativeTime(at: Date, now: Date) {
  const elapsed = now.getTime() - at.getTime();
  const minutes = Math.round(elapsed / 60000);
  if (minutes < 1) {
    return "Just now";
  }
  if (minutes < 60) {
    return minutes === 1 ? "1 min ago" : `${minutes} min ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (lagosDay.format(at) === lagosDay.format(yesterday)) {
    return "Yesterday";
  }
  return stamp(at);
}

function place(action: string, location: string | null | undefined) {
  const recorded = location?.trim();
  if (!recorded) {
    return action;
  }
  return `${action} at ${recorded}`;
}

async function readActivity(organizationId: string): Promise<CommandCentreFeedItem[]> {
  const now = new Date();
  const [arrivals, departures, audits] = await Promise.all([
    prisma.visit.findMany({
      where: { organizationId, checkedInAt: { not: null } },
      orderBy: { checkedInAt: "desc" },
      take: 6,
      select: {
        id: true,
        checkedInAt: true,
        visitor: { select: { firstName: true, lastName: true } },
        branch: { select: { name: true } },
      },
    }),
    prisma.visit.findMany({
      where: { organizationId, checkedOutAt: { not: null } },
      orderBy: { checkedOutAt: "desc" },
      take: 6,
      select: {
        id: true,
        checkedOutAt: true,
        visitor: { select: { firstName: true, lastName: true } },
        branch: { select: { name: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: {
        organizationId,
        action: { in: ["INVITATION_SENT", "INVITATION_RESENT", "VISITOR_ADDED"] },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, action: true, createdAt: true, metadata: true },
    }),
  ]);

  const visitorIds = audits
    .map((row) => metaString(row.metadata, "visitorId"))
    .filter((id): id is string => Boolean(id));
  const namedVisitors =
    visitorIds.length === 0
      ? []
      : await prisma.visitor.findMany({
          where: { organizationId, id: { in: visitorIds } },
          select: { id: true, firstName: true, lastName: true },
        });
  const names = new Map(namedVisitors.map((visitor) => [visitor.id, personName(visitor)]));

  const feed: Array<CommandCentreFeedItem & { at: Date }> = [];
  for (const row of arrivals) {
    if (!row.checkedInAt) {
      continue;
    }
    feed.push({
      id: `in-${row.id}`,
      kind: "check_in",
      label: personName(row.visitor) || "Visitor",
      detail: place("Checked in", row.branch.name),
      time: relativeTime(row.checkedInAt, now),
      at: row.checkedInAt,
    });
  }
  for (const row of departures) {
    if (!row.checkedOutAt) {
      continue;
    }
    feed.push({
      id: `out-${row.id}`,
      kind: "check_out",
      label: personName(row.visitor) || "Visitor",
      detail: place("Checked out", row.branch.name),
      time: relativeTime(row.checkedOutAt, now),
      at: row.checkedOutAt,
    });
  }
  for (const row of audits) {
    const event = AUDIT_EVENTS[row.action as keyof typeof AUDIT_EVENTS];
    if (!event) {
      continue;
    }
    const reference = readReference(row.metadata);
    const visitorId = metaString(row.metadata, "visitorId");
    const name = (visitorId && names.get(visitorId)) || reference || "Visitor";
    const detail =
      event.kind === "visitor_added"
        ? reference && name !== reference
          ? `Additional visitor registered · ${reference}`
          : "Additional visitor registered"
        : event.kind === "invitation_resent"
          ? "Invitation resent"
          : "Invitation sent";
    feed.push({
      id: `audit-${row.id}`,
      kind: event.kind,
      label: name,
      detail,
      time: relativeTime(row.createdAt, now),
      at: row.createdAt,
    });
  }
  return feed
    .sort((left, right) => right.at.getTime() - left.at.getTime())
    .slice(0, 6)
    .map(({ at: _at, ...item }) => item);
}

export async function getCommandCentreTrend(
  dayCount: 7 | 30 | 90,
): Promise<CommandCentreTrend> {
  const ctx = await getTenantContext();

  if (!ctx || !(await isRackCentrePocEnabled(ctx.organizationId))) {
    return {
      points: [],
      note: "The activity trend is unavailable.",
      includeAccessRequests: false,
    };
  }

  return readTrend(
    ctx.organizationId,
    new Date(),
    hasPermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ),
    dayCount,
  );
}

async function readTrend(
  organizationId: string,
  now: Date,
  includeAccessRequests: boolean,
  dayCount: 7 | 30 | 90 = 7,
): Promise<CommandCentreTrend> {
  const days = activityTrendDays(now, dayCount);
  const start = days[0]?.start;
  const end = days[days.length - 1]?.end;
  if (!start || !end) {
    return { points: [], note: "The activity trend is unavailable.", includeAccessRequests };
  }
  // Timestamp-only selects; initial dashboard uses 7 days to bound Neon transfer.
  const [requests, checkIns, checkOuts] = await Promise.all([
    includeAccessRequests
      ? prisma.odooAccessRequest.findMany({
          where: {
            organizationId,
            OR: [
              { windowStart: { gte: start, lt: end } },
              { windowStart: null, createdAt: { gte: start, lt: end } },
            ],
          },
          select: { windowStart: true, createdAt: true },
          take: 5_000,
        })
      : Promise.resolve([]),
    prisma.visit.findMany({
      where: {
        organizationId,
        checkedInAt: { gte: start, lt: end },
      },
      select: { checkedInAt: true },
      take: 5_000,
    }),
    prisma.visit.findMany({
      where: {
        organizationId,
        checkedOutAt: { gte: start, lt: end },
      },
      select: { checkedOutAt: true },
      take: 5_000,
    }),
  ]);
  return {
    includeAccessRequests,
    note: null,
    points: buildActivityTrend({
      now,
      dayCount,
      accessRequestAt: requests.map((row) => row.windowStart ?? row.createdAt),
      checkInAt: checkIns.flatMap((row) => (row.checkedInAt ? [row.checkedInAt] : [])),
      checkOutAt: checkOuts.flatMap((row) => (row.checkedOutAt ? [row.checkedOutAt] : [])),
    }),
  };
}

export async function getCommandCentreData(): Promise<CommandCentreData> {
  const ctx = await getTenantContext();
  const emptyTrend: CommandCentreTrend = {
    points: [],
    note: "The activity trend is unavailable.",
    includeAccessRequests: false,
  };
  if (!ctx) {
    return {
      kpis: [],
      trend: emptyTrend,
      requests: [],
      requestsNote: "Access requests are unavailable.",
      feed: [],
      feedNote: "Activity is unavailable.",
    };
  }

  const canReadRequests = hasPermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  const requestsPromise = canReadRequests
    ? getCommandCentreAccessRequests(ctx).then(
        (data) => ({ data, note: null as string | null }),
        (error: unknown) => ({
          data: null,
          note: sectionNote(error, "Access requests are unavailable."),
        }),
      )
    : Promise.resolve({
        data: null,
        note: "Not available for this role.",
      });
  const onsitePromise = prisma.visit.count({
    where: { organizationId: ctx.organizationId, status: "CHECKED_IN" },
  });
  const pendingCheckoutPromise = prisma.visit.count({
    where: {
      organizationId: ctx.organizationId,
      status: "CHECKED_IN",
      windowEnd: { lt: new Date() },
    },
  });
  const pendingPreCheckInPromise = countPendingPreCheckIns(ctx.organizationId).catch(() => null);
  const feedPromise = readActivity(ctx.organizationId).then(
    (feed) => ({ feed, note: null as string | null }),
    () => ({ feed: [] as CommandCentreFeedItem[], note: "Activity is unavailable." }),
  );
  // Trend runs in parallel with KPIs (7-day default) — do not wait on request widget.
  const trendPromise = readTrend(ctx.organizationId, new Date(), canReadRequests, 7).catch(
    () => emptyTrend,
  );

  const [requests, onsite, pendingCheckout, pendingPreCheckIn, feed, trend] = await Promise.all([
    requestsPromise,
    onsitePromise,
    pendingCheckoutPromise,
    pendingPreCheckInPromise,
    feedPromise,
    trendPromise,
  ]);

  return {
    kpis: [
      {
        label: "Active Requests",
        value: requests.data?.activeCount ?? null,
        note: requests.note ?? "Inside the access window",
      },
      {
        label: "Visitors Onsite",
        value: onsite,
        note: "Checked in now",
      },
      {
        label: "Pending Pre-Check-In",
        value: pendingPreCheckIn,
        note: pendingPreCheckIn === null ? "Unavailable" : "Waiting on pre-check-in",
      },
      {
        label: "Pending Check-Out",
        value: pendingCheckout,
        note: "On site after the window",
      },
    ],
    trend,
    requests: requests.data?.latest ?? [],
    requestsNote: requests.note,
    feed: feed.feed,
    feedNote: feed.note,
  };
}
