import { OdooApiError } from "./odoo-errors";
import { isOdooEmpty } from "./odoo-values";

const DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2})(\.\d+)?)?$/;

/**
 * Parses a Rack Centre date or date-time as UTC.
 * A trailing `Z` is accepted. A numeric offset is removed and the clock time is
 * kept, matching the API rule that offsets are ignored.
 * Fractional seconds longer than milliseconds are truncated.
 */
export function parseOdooDateTime(value: unknown): string | null {
  if (isOdooEmpty(value) || typeof value !== "string") {
    return null;
  }

  const text = value
    .trim()
    .replace(/[zZ]$/, "")
    .replace(/[+-]\d{2}:\d{2}$/, "");
  const match = DATE_TIME.exec(text);
  if (!match) {
    return null;
  }

  const [, year, month, day, hour = "00", minute = "00", second = "00", fraction] =
    match;
  const milliseconds = (fraction ? fraction.slice(1) : "")
    .padEnd(3, "0")
    .slice(0, 3);
  const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}.${milliseconds}Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(month) ||
    parsed.getUTCDate() !== Number(day) ||
    parsed.getUTCHours() !== Number(hour) ||
    parsed.getUTCMinutes() !== Number(minute) ||
    parsed.getUTCSeconds() !== Number(second)
  ) {
    return null;
  }
  return parsed.toISOString();
}

/** Formats a UTC instant the way the Access Request API accepts query values. */
export function formatOdooQueryDateTime(value: Date): string {
  return value.toISOString().slice(0, 19).replace("T", " ");
}

/**
 * One Lagos calendar day as a UTC window. Lagos is UTC+1 and does not observe DST.
 * 24 Nov 2026 in Lagos is 23:00:00 on 23 Nov through 22:59:59 on 24 Nov, UTC.
 */
export function lagosCalendarDayToUtcRange(day: string): {
  dateFrom: string;
  dateTo: string;
} {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  if (!match) {
    throw new OdooApiError(
      "Lagos day must be YYYY-MM-DD",
      null,
      false,
      "INVALID_DATE",
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const civil = new Date(Date.UTC(year, month - 1, date));
  if (
    civil.getUTCFullYear() !== year ||
    civil.getUTCMonth() + 1 !== month ||
    civil.getUTCDate() !== date
  ) {
    throw new OdooApiError(
      "Lagos day must be YYYY-MM-DD",
      null,
      false,
      "INVALID_DATE",
    );
  }
  const start = new Date(civil.getTime() - 60 * 60 * 1000);
  const end = new Date(Date.UTC(year, month - 1, date, 23, 59, 59) - 60 * 60 * 1000);
  return {
    dateFrom: formatOdooQueryDateTime(start),
    dateTo: formatOdooQueryDateTime(end),
  };
}
