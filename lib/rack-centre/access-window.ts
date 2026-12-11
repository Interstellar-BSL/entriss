export const ACCESS_WINDOW_TIME_ZONE = "Africa/Lagos";

export const EARLY_ARRIVAL_AUDIT = "access_window.early_arrival";
export const EXPIRED_ACCESS_AUDIT = "access_window.expired";

export type AccessWindowResult =
  | {
      allowed: true;
      effectiveStart: Date;
      effectiveEnd: Date;
    }
  | {
      allowed: false;
      code: "ACCESS_TOO_EARLY" | "ACCESS_WINDOW_EXPIRED";
      message: string;
      auditAction: string;
      effectiveStart: Date;
      effectiveEnd: Date;
    };

export function clampGraceMinutes(value: number): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.min(1440, Math.floor(value));
}

export function formatAccessClock(value: Date, timeZone = ACCESS_WINDOW_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(value);
}

export function evaluateAccessWindow(input: {
  now: Date;
  windowStart: Date;
  windowEnd: Date;
  earlyGraceMinutes?: number;
  lateGraceMinutes?: number;
  timeZone?: string;
}): AccessWindowResult {
  const earlyGrace = clampGraceMinutes(input.earlyGraceMinutes ?? 0);
  const lateGrace = clampGraceMinutes(input.lateGraceMinutes ?? 0);
  const effectiveStart = new Date(input.windowStart.getTime() - earlyGrace * 60 * 1000);
  const effectiveEnd = new Date(input.windowEnd.getTime() + lateGrace * 60 * 1000);
  const timeZone = input.timeZone || ACCESS_WINDOW_TIME_ZONE;

  if (input.now.getTime() < effectiveStart.getTime()) {
    return {
      allowed: false,
      code: "ACCESS_TOO_EARLY",
      auditAction: EARLY_ARRIVAL_AUDIT,
      message: `Access permitted after ${formatAccessClock(effectiveStart, timeZone)}.`,
      effectiveStart,
      effectiveEnd,
    };
  }

  if (input.now.getTime() > effectiveEnd.getTime()) {
    return {
      allowed: false,
      code: "ACCESS_WINDOW_EXPIRED",
      auditAction: EXPIRED_ACCESS_AUDIT,
      message: `Access window expired at ${formatAccessClock(effectiveEnd, timeZone)}.`,
      effectiveStart,
      effectiveEnd,
    };
  }

  return { allowed: true, effectiveStart, effectiveEnd };
}

export function lagosDayStart(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ACCESS_WINDOW_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return new Date(`${year}-${month}-${day}T00:00:00+01:00`);
}
