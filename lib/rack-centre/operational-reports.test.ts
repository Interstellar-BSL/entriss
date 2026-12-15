import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  classifyCheckInSegment,
  completionRatePercent,
  formatDurationMs,
  onsiteDurationLabel,
  summarizeDurations,
} from "./operational-reports";

describe("operational report helpers", () => {
  it("computes pre-check-in completion rate from eligible invitations", () => {
    assert.equal(completionRatePercent(3, 4), 75);
    assert.equal(completionRatePercent(0, 0), null);
    assert.equal(completionRatePercent(1, 3), 33.3);
  });

  it("summarizes measured check-in durations", () => {
    const summary = summarizeDurations([1000, 2000, 3000, 4000]);
    assert.equal(summary.count, 4);
    assert.equal(summary.averageMs, 2500);
    assert.equal(summary.medianMs, 2500);
    assert.equal(summary.minMs, 1000);
    assert.equal(summary.maxMs, 4000);
    assert.equal(summarizeDurations([]).count, 0);
    assert.equal(formatDurationMs(null), "—");
    assert.match(formatDurationMs(1500), /1\.5 s/);
  });

  it("labels onsite duration and check-in segments", () => {
    const start = new Date("2026-12-14T10:00:00.000Z");
    const now = new Date("2026-12-14T11:30:00.000Z");
    assert.equal(onsiteDurationLabel(start, now), "1h 30m");
    assert.equal(
      classifyCheckInSegment({ preCheckInCompleted: true, returning: false }),
      "pre_registered",
    );
    assert.equal(
      classifyCheckInSegment({ preCheckInCompleted: false, returning: true }),
      "returning",
    );
    assert.equal(
      classifyCheckInSegment({ preCheckInCompleted: false, returning: false }),
      "assisted",
    );
  });
});
