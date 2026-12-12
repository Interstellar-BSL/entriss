import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";

export const DIRECTORY_IDENTITY_STATUSES = [
  "Not started",
  "Pending",
  "Verified",
  "Failed",
  "Manual review",
] as const;

export const DIRECTORY_HSE_STATUSES = [
  "Not started",
  "Pending",
  "Valid",
  "Expiring soon",
  "Expired",
] as const;

export type DirectoryIdentityStatus = (typeof DIRECTORY_IDENTITY_STATUSES)[number];
export type DirectoryHseStatus = (typeof DIRECTORY_HSE_STATUSES)[number];

export interface DirectoryVisitSlice {
  status: string;
  scheduledAt: Date | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
}

export interface DirectoryVisitSummary {
  count: number;
  latestActivityAt: Date | null;
  nextScheduledAt: Date | null;
}

export interface DirectorySortRow {
  id: string;
  firstName: string;
  lastName: string;
  latestActivityAt: Date | null;
  nextScheduledAt: Date | null;
}

const lagosDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const lagosClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const lagosHistorical = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** Visit rows only. Access-request links are not visits. */
export function summarizeDirectoryVisits(
  visits: DirectoryVisitSlice[],
  now: Date,
): DirectoryVisitSummary {
  let latestActivityAt: Date | null = null;
  let nextScheduledAt: Date | null = null;

  for (const visit of visits) {
    for (const stamp of [visit.checkedInAt, visit.checkedOutAt]) {
      if (stamp && (!latestActivityAt || stamp.getTime() > latestActivityAt.getTime())) {
        latestActivityAt = stamp;
      }
    }
    const scheduled = upcomingSchedule(visit, now);
    if (scheduled && (!nextScheduledAt || scheduled.getTime() < nextScheduledAt.getTime())) {
      nextScheduledAt = scheduled;
    }
  }

  return {
    count: visits.length,
    latestActivityAt,
    nextScheduledAt,
  };
}

function upcomingSchedule(visit: DirectoryVisitSlice, now: Date) {
  if (visit.checkedInAt || visit.checkedOutAt) {
    return null;
  }
  if (
    visit.status === "CANCELLED" ||
    visit.status === "REJECTED" ||
    visit.status === "CHECKED_IN" ||
    visit.status === "CHECKED_OUT"
  ) {
    return null;
  }
  const start = visit.windowStart ?? visit.scheduledAt;
  if (!start) {
    return null;
  }
  if (visit.windowEnd && visit.windowEnd.getTime() < now.getTime()) {
    return null;
  }
  if (!visit.windowEnd && start.getTime() < now.getTime()) {
    return null;
  }
  return start;
}

export function directoryVisitInstant(summary: DirectoryVisitSummary) {
  return summary.latestActivityAt ?? summary.nextScheduledAt;
}

export function directoryInstantInRange(
  at: Date | null,
  from: Date | null,
  to: Date | null,
) {
  if (!from && !to) {
    return true;
  }
  if (!at) {
    return false;
  }
  if (from && at.getTime() < from.getTime()) {
    return false;
  }
  if (to && at.getTime() > to.getTime()) {
    return false;
  }
  return true;
}

/** Activity today uses the Make "Today, 09:42" pattern. A schedule is labeled as scheduled. */
export function formatDirectoryLastVisit(
  summary: Pick<DirectoryVisitSummary, "latestActivityAt" | "nextScheduledAt">,
  now = new Date(),
) {
  if (summary.latestActivityAt) {
    return formatActivity(summary.latestActivityAt, now);
  }
  if (summary.nextScheduledAt) {
    const when = formatActivity(summary.nextScheduledAt, now);
    return when.startsWith("Today") ? `Scheduled ${when.toLowerCase()}` : `Scheduled ${when}`;
  }
  return "First visit";
}

function formatActivity(value: Date, now: Date) {
  if (lagosDay.format(value) === lagosDay.format(now)) {
    return `Today, ${lagosClock.format(value)}`;
  }
  return lagosHistorical.format(value);
}

export function compareDirectoryVisitors(left: DirectorySortRow, right: DirectorySortRow) {
  const leftGroup = directoryGroup(left);
  const rightGroup = directoryGroup(right);
  if (leftGroup !== rightGroup) {
    return leftGroup - rightGroup;
  }
  if (leftGroup === 0) {
    const byActivity = (right.latestActivityAt?.getTime() ?? 0) - (left.latestActivityAt?.getTime() ?? 0);
    if (byActivity !== 0) {
      return byActivity;
    }
  }
  if (leftGroup === 1) {
    const bySchedule = (left.nextScheduledAt?.getTime() ?? 0) - (right.nextScheduledAt?.getTime() ?? 0);
    if (bySchedule !== 0) {
      return bySchedule;
    }
  }
  const byLast = left.lastName.localeCompare(right.lastName, "en", { sensitivity: "base" });
  if (byLast !== 0) {
    return byLast;
  }
  const byFirst = left.firstName.localeCompare(right.firstName, "en", { sensitivity: "base" });
  if (byFirst !== 0) {
    return byFirst;
  }
  return left.id.localeCompare(right.id);
}

function directoryGroup(row: DirectorySortRow) {
  if (row.latestActivityAt) {
    return 0;
  }
  if (row.nextScheduledAt) {
    return 1;
  }
  return 2;
}
