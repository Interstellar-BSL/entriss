const LAGOS_OFFSET_MS = 60 * 60 * 1000;

export const DATE_RANGE_ERROR = "Start Date cannot be after End Date.";

export type CalendarParts = { year: number; month: number; day: number };

export function parseCalendarDay(value: string): CalendarParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const civil = new Date(Date.UTC(year, month - 1, day));
  if (
    civil.getUTCFullYear() !== year ||
    civil.getUTCMonth() + 1 !== month ||
    civil.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Today's calendar date in Africa/Lagos, which is UTC+1 all year. */
export function lagosToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addCalendarDays(value: string, amount: number): string {
  const parsed = parseCalendarDay(value);
  if (!parsed) {
    return value;
  }
  const next = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + amount));
  return next.toISOString().slice(0, 10);
}

export function formatCalendarDay(value: string): string {
  const parsed = parseCalendarDay(value);
  if (!parsed) {
    return "";
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)));
}

export function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/** Inclusive Lagos civil day as a UTC instant for the existing date query. */
export function lagosDayBoundIso(value: string, endOfDay: boolean): string | undefined {
  const parsed = parseCalendarDay(value);
  if (!parsed) {
    return undefined;
  }
  const utc = endOfDay
    ? Date.UTC(parsed.year, parsed.month - 1, parsed.day, 23, 59, 59, 999) - LAGOS_OFFSET_MS
    : Date.UTC(parsed.year, parsed.month - 1, parsed.day) - LAGOS_OFFSET_MS;
  return new Date(utc).toISOString();
}

/** Returns the validation message, or null when the range can be applied. */
export function calendarRangeError(start: string, end: string): string | null {
  if (!start || !end || !parseCalendarDay(start) || !parseCalendarDay(end)) {
    return null;
  }
  return start > end ? DATE_RANGE_ERROR : null;
}

export function shiftMonth(year: number, month: number, amount: number): { year: number; month: number } {
  const next = new Date(Date.UTC(year, month - 1 + amount, 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1 };
}

export function monthGrid(year: number, month: number): { day: string; inMonth: boolean }[] {
  const leading = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: { day: string; inMonth: boolean }[] = [];
  for (let index = 0; index < leading; index += 1) {
    const date = new Date(Date.UTC(year, month - 1, 1 - (leading - index)));
    cells.push({ day: date.toISOString().slice(0, 10), inMonth: false });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      day: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      inMonth: true,
    });
  }
  while (cells.length % 7 !== 0) {
    const last = cells[cells.length - 1]?.day;
    if (!last) {
      break;
    }
    cells.push({ day: addCalendarDays(last, 1), inMonth: false });
  }
  return cells;
}
