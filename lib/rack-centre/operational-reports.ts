/** Pure helpers for Rack Centre operational reports (P11). */

export function completionRatePercent(completed: number, eligible: number): number | null {
  if (eligible <= 0) {
    return null;
  }
  return Math.round((completed / eligible) * 1000) / 10;
}

export function summarizeDurations(durationsMs: number[]) {
  if (durationsMs.length === 0) {
    return {
      count: 0,
      averageMs: null as number | null,
      medianMs: null as number | null,
      minMs: null as number | null,
      maxMs: null as number | null,
    };
  }
  const sorted = [...durationsMs].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? Math.round((sorted[mid - 1]! + sorted[mid]!) / 2)
      : sorted[mid]!;
  return {
    count: sorted.length,
    averageMs: Math.round(sum / sorted.length),
    medianMs: median,
    minMs: sorted[0]!,
    maxMs: sorted[sorted.length - 1]!,
  };
}

export function formatDurationMs(ms: number | null): string {
  if (ms == null) {
    return "—";
  }
  if (ms < 1000) {
    return `${ms} ms`;
  }
  const seconds = ms / 1000;
  if (seconds < 60) {
    return `${seconds.toFixed(1)} s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  return `${minutes}m ${rem}s`;
}

export function onsiteDurationLabel(checkedInAt: Date, now: Date): string {
  const ms = Math.max(0, now.getTime() - checkedInAt.getTime());
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return `${hours}h ${rem}m`;
}

export type CheckInVisitorSegment = "pre_registered" | "assisted" | "returning";

export function classifyCheckInSegment(input: {
  preCheckInCompleted: boolean;
  returning: boolean;
}): CheckInVisitorSegment {
  if (input.returning) {
    return "returning";
  }
  if (input.preCheckInCompleted) {
    return "pre_registered";
  }
  return "assisted";
}
