/** Pure helpers for report date-range calendar (Africa/Lagos day keys). */

export type CalendarDayCell = {
  key: string;
  day: number;
  inMonth: boolean;
  iso: string;
};

export function toIsoDay(year: number, monthIndex: number, day: number): string {
  const month = String(monthIndex + 1).padStart(2, "0");
  const date = String(day).padStart(2, "0");
  return `${year}-${month}-${date}`;
}

export function parseIsoDay(value: string): { year: number; monthIndex: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (!Number.isFinite(year) || monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return null;
  }
  return { year, monthIndex, day };
}

export function shiftMonth(year: number, monthIndex: number, delta: number) {
  const date = new Date(Date.UTC(year, monthIndex + delta, 1));
  return { year: date.getUTCFullYear(), monthIndex: date.getUTCMonth() };
}

export function buildMonthGrid(year: number, monthIndex: number): CalendarDayCell[] {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = (first.getUTCDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const prevDays = new Date(Date.UTC(year, monthIndex, 0)).getUTCDate();
  const cells: CalendarDayCell[] = [];

  for (let index = 0; index < startWeekday; index += 1) {
    const day = prevDays - startWeekday + index + 1;
    const prev = shiftMonth(year, monthIndex, -1);
    cells.push({
      key: `prev-${day}`,
      day,
      inMonth: false,
      iso: toIsoDay(prev.year, prev.monthIndex, day),
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      key: `cur-${day}`,
      day,
      inMonth: true,
      iso: toIsoDay(year, monthIndex, day),
    });
  }

  let nextDay = 1;
  while (cells.length % 7 !== 0 || cells.length < 42) {
    const next = shiftMonth(year, monthIndex, 1);
    cells.push({
      key: `next-${nextDay}`,
      day: nextDay,
      inMonth: false,
      iso: toIsoDay(next.year, next.monthIndex, nextDay),
    });
    nextDay += 1;
    if (cells.length >= 42) {
      break;
    }
  }

  return cells;
}

export function isIsoInRange(iso: string, from: string | null, to: string | null): boolean {
  if (!from || !to) {
    return false;
  }
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  return iso >= start && iso <= end;
}

export function normalizeRange(from: string, to: string): { dateFrom: string; dateTo: string } {
  if (!from || !to) {
    return { dateFrom: from, dateTo: to };
  }
  return from <= to ? { dateFrom: from, dateTo: to } : { dateFrom: to, dateTo: from };
}

export function defaultLastSevenDays(now = new Date()): { dateFrom: string; dateTo: string } {
  const to = new Date(now.getTime());
  const from = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  return {
    dateFrom: toIsoDay(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()),
    dateTo: toIsoDay(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()),
  };
}
