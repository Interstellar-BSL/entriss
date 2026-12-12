import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";

export interface ActivityTrendPoint {
  label: string;
  accessRequests: number;
  checkIns: number;
  checkOuts: number;
}

interface CalendarDay {
  key: string;
  label: string;
  start: Date;
  end: Date;
}

function wallClock(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ACCESS_WINDOW_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
  };
}

function dayStart(year: number, month: number, day: number) {
  const guess = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  const wall = wallClock(guess);
  const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  return new Date(guess.getTime() - (wallAsUtc - guess.getTime()));
}

function shiftDay(year: number, month: number, day: number, delta: number) {
  const shifted = new Date(Date.UTC(year, month - 1, day + delta, 12, 0, 0));
  const wall = wallClock(shifted);
  return { year: wall.year, month: wall.month, day: wall.day };
}

const dayLabel = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "short",
});

export function activityTrendDays(now: Date, dayCount = 7): CalendarDay[] {
  const today = wallClock(now);
  const days: CalendarDay[] = [];
  const count = Math.max(1, Math.floor(dayCount));
  for (let delta = 1 - count; delta <= 0; delta += 1) {
    const shifted = shiftDay(today.year, today.month, today.day, delta);
    const start = dayStart(shifted.year, shifted.month, shifted.day);
    const next = shiftDay(shifted.year, shifted.month, shifted.day, 1);
    days.push({
      key: `${shifted.year}-${String(shifted.month).padStart(2, "0")}-${String(shifted.day).padStart(2, "0")}`,
      label: dayLabel.format(start),
      start,
      end: dayStart(next.year, next.month, next.day),
    });
  }
  return days;
}

function countOnDays(days: CalendarDay[], stamps: Date[]) {
  const counts = new Map(days.map((day) => [day.key, 0]));
  for (const stamp of stamps) {
    const day = days.find((candidate) => stamp >= candidate.start && stamp < candidate.end);
    if (!day) {
      continue;
    }
    counts.set(day.key, (counts.get(day.key) ?? 0) + 1);
  }
  return counts;
}

export function buildActivityTrend(input: {
  now: Date;
  dayCount?: number;
  accessRequestAt: Date[];
  checkInAt: Date[];
  checkOutAt: Date[];
}): ActivityTrendPoint[] {
  const days = activityTrendDays(input.now, input.dayCount ?? 7);
  const requests = countOnDays(days, input.accessRequestAt);
  const checkIns = countOnDays(days, input.checkInAt);
  const checkOuts = countOnDays(days, input.checkOutAt);
  return days.map((day) => ({
    label: day.label,
    accessRequests: requests.get(day.key) ?? 0,
    checkIns: checkIns.get(day.key) ?? 0,
    checkOuts: checkOuts.get(day.key) ?? 0,
  }));
}
