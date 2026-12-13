import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  endKioskTiming,
  resetKioskTiming,
  startKioskTiming,
  summarizeKioskTiming,
} from "./kiosk-timing";

describe("kiosk timing", () => {
  it("records stage durations without biometric payloads", () => {
    resetKioskTiming();
    startKioskTiming("s1", "fingerprint_start_to_capture", 1_000);
    const mark = endKioskTiming("s1", "fingerprint_start_to_capture", { ok: true }, 1_450);
    assert.ok(mark);
    assert.equal(mark.durationMs, 450);
    assert.deepEqual(mark.meta, { ok: true });
    const summary = summarizeKioskTiming("fingerprint_start_to_capture");
    assert.equal(summary.count, 1);
    assert.equal(summary.averageMs, 450);
    assert.equal(summary.medianMs, 450);
    assert.equal(summary.slowestMs, 450);
  });
});
