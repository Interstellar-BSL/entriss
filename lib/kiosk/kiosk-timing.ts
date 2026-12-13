/**
 * Client-side timing for Rack Centre fast check-in stages.
 * Never records biometric payloads.
 */

export type KioskTimingStage =
  | "qr_to_confirm"
  | "confirm_to_fingerprint_start"
  | "fingerprint_start_to_capture"
  | "capture_to_biostar"
  | "biostar_to_checkin"
  | "qr_to_checkin_total";

export type KioskTimingMark = {
  stage: KioskTimingStage;
  startedAt: number;
  endedAt: number;
  durationMs: number;
  meta?: Record<string, string | number | boolean | null>;
};

const marks: KioskTimingMark[] = [];
const open = new Map<string, number>();

function key(sessionId: string, stage: KioskTimingStage) {
  return `${sessionId}:${stage}`;
}

export function startKioskTiming(
  sessionId: string,
  stage: KioskTimingStage,
  at = Date.now(),
): void {
  open.set(key(sessionId, stage), at);
}

export function endKioskTiming(
  sessionId: string,
  stage: KioskTimingStage,
  meta?: KioskTimingMark["meta"],
  at = Date.now(),
): KioskTimingMark | null {
  const startedAt = open.get(key(sessionId, stage));
  if (startedAt == null) {
    return null;
  }
  open.delete(key(sessionId, stage));
  const mark: KioskTimingMark = {
    stage,
    startedAt,
    endedAt: at,
    durationMs: Math.max(0, at - startedAt),
    meta,
  };
  marks.push(mark);
  if (typeof console !== "undefined") {
    console.info(
      "[KIOSK_TIMING]",
      JSON.stringify({
        sessionId,
        stage: mark.stage,
        durationMs: mark.durationMs,
        meta: mark.meta ?? null,
      }),
    );
  }
  return mark;
}

export function getKioskTimingMarks(): readonly KioskTimingMark[] {
  return marks;
}

export function summarizeKioskTiming(stage?: KioskTimingStage) {
  const rows = stage ? marks.filter((row) => row.stage === stage) : marks;
  if (rows.length === 0) {
    return {
      count: 0,
      averageMs: null as number | null,
      medianMs: null as number | null,
      slowestMs: null as number | null,
    };
  }
  const durations = rows.map((row) => row.durationMs).sort((a, b) => a - b);
  const sum = durations.reduce((acc, value) => acc + value, 0);
  const mid = Math.floor(durations.length / 2);
  const median =
    durations.length % 2 === 0
      ? Math.round((durations[mid - 1]! + durations[mid]!) / 2)
      : durations[mid]!;
  return {
    count: durations.length,
    averageMs: Math.round(sum / durations.length),
    medianMs: median,
    slowestMs: durations[durations.length - 1]!,
  };
}

export function resetKioskTiming(): void {
  marks.length = 0;
  open.clear();
}

export function newKioskTimingSessionId(): string {
  return `kiosk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
