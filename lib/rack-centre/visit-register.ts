import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";

export const VISIT_CATEGORIES = ["onsite", "expected", "upcoming", "completed", "expired"] as const;

export type VisitCategory = (typeof VISIT_CATEGORIES)[number];

/** Register tabs. All is every authorized visit, including those outside the five categories. */
export const VISIT_REGISTER_VIEWS = ["all", ...VISIT_CATEGORIES] as const;

export type VisitRegisterView = (typeof VISIT_REGISTER_VIEWS)[number];

const OPERATIONAL_RANK: Record<VisitCategory, number> = {
  onsite: 0,
  expected: 1,
  upcoming: 2,
  completed: 3,
  expired: 4,
};

export interface VisitCategoryInput {
  status: string;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  scheduledAt: Date | null;
}

const lagosDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * One category per visit. Onsite wins over an ended window.
 * Completed wins over an open window. Cancelled and rejected visits
 * with no arrival are left out of the five categories.
 */
export function classifyVisit(row: VisitCategoryInput, now: Date): VisitCategory | null {
  const arrived = Boolean(row.checkedInAt);
  const left = Boolean(row.checkedOutAt) || row.status === "CHECKED_OUT";
  if (arrived && !left) {
    return "onsite";
  }
  if (left) {
    return "completed";
  }
  if (row.status === "CANCELLED" || row.status === "REJECTED") {
    return null;
  }
  const start = row.windowStart ?? row.scheduledAt;
  const end = row.windowEnd;
  if (end && end.getTime() < now.getTime()) {
    return "expired";
  }
  if (!end && start && lagosDay.format(start) < lagosDay.format(now) && start.getTime() < now.getTime()) {
    return "expired";
  }
  const today = lagosDay.format(now);
  const startDay = start ? lagosDay.format(start) : null;
  const endDay = end ? lagosDay.format(end) : startDay;
  if (startDay && endDay && startDay <= today && today <= endDay) {
    return "expected";
  }
  if (start && start.getTime() > now.getTime()) {
    return "upcoming";
  }
  if (start && end && start.getTime() <= now.getTime() && end.getTime() >= now.getTime()) {
    return "expected";
  }
  return null;
}

export function visitOverlapsRange(row: VisitCategoryInput, from: Date | null, to: Date | null) {
  if (!from && !to) {
    return true;
  }
  const start = row.windowStart ?? row.scheduledAt;
  const end = row.windowEnd ?? start;
  if (!start || !end) {
    return false;
  }
  if (from && end.getTime() < from.getTime()) {
    return false;
  }
  if (to && start.getTime() > to.getTime()) {
    return false;
  }
  return true;
}

export function visitStatusLabel(status: string) {
  switch (status) {
    case "CHECKED_IN":
      return "Onsite";
    case "CHECKED_OUT":
      return "Checked out";
    case "APPROVED":
      return "Approved";
    case "PENDING":
      return "Pending";
    case "REJECTED":
      return "Rejected";
    case "CANCELLED":
      return "Cancelled";
    default:
      return status;
  }
}

export function compareRegisterVisits(
  category: VisitCategory,
  left: VisitCategoryInput,
  right: VisitCategoryInput,
) {
  const time = (row: VisitCategoryInput) => {
    if (category === "onsite") {
      return row.checkedInAt?.getTime() ?? 0;
    }
    if (category === "completed") {
      return row.checkedOutAt?.getTime() ?? 0;
    }
    if (category === "expired") {
      return row.windowEnd?.getTime() ?? row.scheduledAt?.getTime() ?? 0;
    }
    return row.windowStart?.getTime() ?? row.scheduledAt?.getTime() ?? 0;
  };
  const newestFirst = category === "onsite" || category === "completed" || category === "expired";
  return newestFirst ? time(right) - time(left) : time(left) - time(right);
}

/**
 * All uses the operational order: onsite, expected today, upcoming,
 * completed, expired, then visits the five categories leave out.
 * Each group keeps that category's existing sort.
 */
export function compareAllVisits(left: VisitCategoryInput, right: VisitCategoryInput, now: Date) {
  const leftCategory = classifyVisit(left, now);
  const rightCategory = classifyVisit(right, now);
  const leftRank = leftCategory ? OPERATIONAL_RANK[leftCategory] : VISIT_CATEGORIES.length;
  const rightRank = rightCategory ? OPERATIONAL_RANK[rightCategory] : VISIT_CATEGORIES.length;
  if (leftRank !== rightRank) {
    return leftRank - rightRank;
  }
  return compareRegisterVisits(leftCategory ?? "expected", left, right);
}
