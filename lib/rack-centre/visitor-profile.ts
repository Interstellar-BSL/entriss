import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";
import type { IdentityStatusLabel } from "@/lib/rack-centre/identity";

export interface ProfileVisitCandidate {
  id: string;
  status: string;
  scheduledAt: Date | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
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

const lagosLong = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "2-digit",
  month: "long",
  year: "numeric",
});

const lagosShort = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const lagosStamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export type ComplianceIconTone = "success" | "info" | "warning" | "danger" | "neutral";

export interface ComplianceIcon {
  tone: ComplianceIconTone;
  icon: "check" | "clock" | "alert" | "alert-circle" | "minus" | "device";
}

export function identityComplianceIcon(status: string): ComplianceIcon {
  switch (status) {
    case "Verified":
      return { tone: "success", icon: "check" };
    case "Pending":
      return { tone: "info", icon: "clock" };
    case "Manual review":
      return { tone: "warning", icon: "alert" };
    case "Failed":
      return { tone: "danger", icon: "alert-circle" };
    default:
      return { tone: "neutral", icon: "minus" };
  }
}

export function hseComplianceIcon(status: string): ComplianceIcon {
  switch (status) {
    case "Valid":
      return { tone: "success", icon: "check" };
    case "Pending":
      return { tone: "info", icon: "clock" };
    case "Expiring soon":
      return { tone: "warning", icon: "alert" };
    case "Expired":
      return { tone: "danger", icon: "alert-circle" };
    default:
      return { tone: "neutral", icon: "minus" };
  }
}

/** Green only when enrollment is actually recorded. Missing enrollment stays neutral. */
export function fingerprintComplianceIcon(value: string): ComplianceIcon {
  switch (value) {
    case "Enrolled":
      return { tone: "success", icon: "check" };
    case "Pending":
      return { tone: "info", icon: "clock" };
    case "Failed":
      return { tone: "danger", icon: "alert-circle" };
    default:
      return { tone: "neutral", icon: "minus" };
  }
}

/** A submitted declaration is informational. A missing declaration stays neutral. */
export function deviceComplianceIcon(recorded: boolean): ComplianceIcon {
  return recorded
    ? { tone: "info", icon: "device" }
    : { tone: "neutral", icon: "minus" };
}

export function verificationEyebrow(status: IdentityStatusLabel) {
  switch (status) {
    case "Verified":
      return "Verified visitor";
    case "Pending":
      return "Pending verification";
    case "Manual review":
      return "Manual review";
    case "Failed":
      return "Verification failed";
    default:
      return "Not verified";
  }
}

export function formatProfileCreated(value: Date) {
  return lagosLong.format(value);
}

export function formatProfileDate(value: Date | null) {
  return value ? lagosShort.format(value) : "Not recorded";
}

export function formatProfileStamp(value: Date | null) {
  return value ? lagosStamp.format(value) : "Not recorded";
}

export function formatOnsiteSince(value: Date, now = new Date()) {
  if (lagosDay.format(value) === lagosDay.format(now)) {
    return `Onsite since ${lagosClock.format(value)}`;
  }
  return `Onsite since ${lagosShort.format(value)}, ${lagosClock.format(value)}`;
}

/**
 * Checked-in visit, then a visit whose window is open now, then the next future visit.
 * An ended visit is not current.
 */
export function pickCurrentVisit<T extends ProfileVisitCandidate>(visits: T[], now: Date): T | null {
  const onsite = visits
    .filter((visit) => visit.status === "CHECKED_IN" && visit.checkedInAt && !visit.checkedOutAt)
    .sort((left, right) => (right.checkedInAt?.getTime() ?? 0) - (left.checkedInAt?.getTime() ?? 0));
  if (onsite[0]) {
    return onsite[0];
  }
  const open = visits
    .filter((visit) => isCurrentOrUpcoming(visit, now))
    .sort((left, right) => scheduleStart(left) - scheduleStart(right));
  const inWindow = open.find((visit) => {
    const start = scheduleStart(visit);
    return start <= now.getTime();
  });
  return inWindow ?? open[0] ?? null;
}

function scheduleStart(visit: ProfileVisitCandidate) {
  return (visit.windowStart ?? visit.scheduledAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
}

function isCurrentOrUpcoming(visit: ProfileVisitCandidate, now: Date) {
  if (visit.checkedInAt || visit.checkedOutAt) {
    return false;
  }
  if (visit.status !== "APPROVED" && visit.status !== "PENDING") {
    return false;
  }
  const start = visit.windowStart ?? visit.scheduledAt;
  if (!start) {
    return false;
  }
  if (visit.windowEnd && visit.windowEnd.getTime() < now.getTime()) {
    return false;
  }
  if (!visit.windowEnd && start.getTime() < now.getTime()) {
    return false;
  }
  return true;
}

export function readDeclaredDevices(draft: unknown): { recorded: boolean; items: string[] } {
  if (!draft || typeof draft !== "object" || Array.isArray(draft) || !("devices" in draft)) {
    return { recorded: false, items: [] };
  }
  const value = (draft as { devices?: unknown }).devices;
  if (typeof value !== "string") {
    return { recorded: false, items: [] };
  }
  return {
    recorded: true,
    items: value
      .split(/[,;\n]/)
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 20),
  };
}
