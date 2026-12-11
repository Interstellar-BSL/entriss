import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  evaluateAccessWindow,
  formatAccessClock,
  lagosDayStart,
} from "./access-window";

const start = new Date("2026-12-10T09:00:00.000Z");
const end = new Date("2026-12-10T15:00:00.000Z");

describe("evaluateAccessWindow", () => {
  it("denies arrival before the window", () => {
    const result = evaluateAccessWindow({
      now: new Date("2026-12-10T08:00:00.000Z"),
      windowStart: start,
      windowEnd: end,
    });
    assert.equal(result.allowed, false);
    if (result.allowed) {
      return;
    }
    assert.equal(result.code, "ACCESS_TOO_EARLY");
    assert.equal(result.message, "Access permitted after 10:00 AM.");
    assert.equal(result.auditAction, "access_window.early_arrival");
  });

  it("denies arrival after the window", () => {
    const result = evaluateAccessWindow({
      now: new Date("2026-12-10T16:00:00.000Z"),
      windowStart: start,
      windowEnd: end,
    });
    assert.equal(result.allowed, false);
    if (result.allowed) {
      return;
    }
    assert.equal(result.code, "ACCESS_WINDOW_EXPIRED");
    assert.equal(result.message, "Access window expired at 4:00 PM.");
    assert.equal(result.auditAction, "access_window.expired");
  });

  it("allows arrival on the window boundaries and inside it", () => {
    for (const now of [start, new Date("2026-12-10T12:00:00.000Z"), end]) {
      const result = evaluateAccessWindow({ now, windowStart: start, windowEnd: end });
      assert.equal(result.allowed, true);
    }
  });

  it("applies early and late grace to the effective window", () => {
    const early = evaluateAccessWindow({
      now: new Date("2026-12-10T08:20:00.000Z"),
      windowStart: start,
      windowEnd: end,
      earlyGraceMinutes: 30,
    });
    assert.equal(early.allowed, false);
    if (!early.allowed) {
      assert.equal(early.message, "Access permitted after 9:30 AM.");
    }

    const withinEarlyGrace = evaluateAccessWindow({
      now: new Date("2026-12-10T08:40:00.000Z"),
      windowStart: start,
      windowEnd: end,
      earlyGraceMinutes: 30,
    });
    assert.equal(withinEarlyGrace.allowed, true);

    const withinLateGrace = evaluateAccessWindow({
      now: new Date("2026-12-10T15:20:00.000Z"),
      windowStart: start,
      windowEnd: end,
      lateGraceMinutes: 30,
    });
    assert.equal(withinLateGrace.allowed, true);

    const late = evaluateAccessWindow({
      now: new Date("2026-12-10T15:40:00.000Z"),
      windowStart: start,
      windowEnd: end,
      lateGraceMinutes: 30,
    });
    assert.equal(late.allowed, false);
    if (!late.allowed) {
      assert.equal(late.message, "Access window expired at 4:30 PM.");
    }
  });

  it("treats a window that ends before it starts as outside", () => {
    const result = evaluateAccessWindow({
      now: new Date("2026-12-10T12:00:00.000Z"),
      windowStart: end,
      windowEnd: start,
    });
    assert.equal(result.allowed, false);
  });
});

describe("access window clock", () => {
  it("formats site time and the Lagos day boundary", () => {
    assert.equal(formatAccessClock(start), "10:00 AM");
    assert.equal(lagosDayStart(new Date("2026-12-10T22:30:00.000Z")).toISOString(), "2026-12-09T23:00:00.000Z");
    assert.equal(lagosDayStart(new Date("2026-12-10T23:30:00.000Z")).toISOString(), "2026-12-10T23:00:00.000Z");
  });
});
