import { prisma } from "@/lib/db/client";
import { getTenantContext } from "@/lib/auth/session";
import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";
import { activityTrendDays, buildActivityTrend, type ActivityTrendPoint } from "@/lib/rack-centre/activity-trend";
import { countPendingPreCheckIns } from "@/lib/rack-centre/precheckin.service";
import type { AccessRequestSummary } from "@/lib/services/access-request.service";
import { getCommandCentreAccessRequests } from "@/lib/services/access-request.service";
import { ServiceError } from "@/lib/services/errors";
import { PermissionDeniedError } from "@/lib/tenant/tenant-context";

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

async function readActivity(organizationId: string): Promise<CommandCentreFeedItem[]> {
  const [arrivals, departures, audits] = await Promise.all([
    prisma.visit.findMany({
      where: { organizationId, checkedInAt: { not: null } },
      orderBy: { checkedInAt: "desc" },
      take: 6,
      select: {
        id: true,
        checkedInAt: true,
        visitor: { select: { firstName: true, lastName: true } },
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

  const feed: Array<CommandCentreFeedItem & { at: Date }> = [];
  for (const row of arrivals) {
    if (!row.checkedInAt) {
      continue;
    }
    feed.push({
      id: `in-${row.id}`,
      kind: "check_in",
      label: "Check-in",
      detail: personName(row.visitor),
      time: stamp(row.checkedInAt),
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
      label: "Check-out",
      detail: personName(row.visitor),
      time: stamp(row.checkedOutAt),
      at: row.checkedOutAt,
    });
  }
  for (const row of audits) {
    const event = AUDIT_EVENTS[row.action as keyof typeof AUDIT_EVENTS];
    if (!event) {
      continue;
    }
    feed.push({
      id: `audit-${row.id}`,
      kind: event.kind,
      label: event.label,
      detail: readReference(row.metadata) ?? "Access request",
      time: stamp(row.createdAt),
      at: row.createdAt,
    });
  }
  return feed
    .sort((left, right) => right.at.getTime() - left.at.getTime())
    .slice(0, 6)
    .map(({ at: _at, ...item }) => item);
}

async function readTrend(
  organizationId: string,
  now: Date,
  includeAccessRequests: boolean,
): Promise<CommandCentreTrend> {
  const days = activityTrendDays(now);
  const start = days[0]?.start;
  const end = days[days.length - 1]?.end;
  if (!start || !end) {
    return { points: [], note: "The activity trend is unavailable.", includeAccessRequests };
  }
  const [requests, visits] = await Promise.all([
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
        })
      : Promise.resolve([]),
    prisma.visit.findMany({
      where: {
        organizationId,
        OR: [
          { checkedInAt: { gte: start, lt: end } },
          { checkedOutAt: { gte: start, lt: end } },
        ],
      },
      select: { checkedInAt: true, checkedOutAt: true },
    }),
  ]);
  return {
    includeAccessRequests,
    note: null,
    points: buildActivityTrend({
      now,
      accessRequestAt: requests.map((row) => row.windowStart ?? row.createdAt),
      checkInAt: visits.flatMap((row) => (row.checkedInAt ? [row.checkedInAt] : [])),
      checkOutAt: visits.flatMap((row) => (row.checkedOutAt ? [row.checkedOutAt] : [])),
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

  const requestsPromise = getCommandCentreAccessRequests(ctx).then(
    (data) => ({ data, note: null as string | null }),
    (error: unknown) => ({ data: null, note: sectionNote(error, "Access requests are unavailable.") }),
  );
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
  const trendPromise = requestsPromise.then((requests) =>
    readTrend(ctx.organizationId, new Date(), requests.data !== null).catch(() => emptyTrend),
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
