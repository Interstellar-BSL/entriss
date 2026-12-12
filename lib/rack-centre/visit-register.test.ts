import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { classifyVisit, compareAllVisits, type VisitCategoryInput } from "./visit-register";

const now = new Date("2026-12-12T12:00:00.000Z");

function row(patch: Partial<VisitCategoryInput>): VisitCategoryInput {
  return {
    status: "APPROVED",
    checkedInAt: null,
    checkedOutAt: null,
    windowStart: null,
    windowEnd: null,
    scheduledAt: null,
    ...patch,
  };
}

describe("classifyVisit", () => {
  it("keeps a checked-in visitor onsite after the window ends", () => {
    assert.equal(
      classifyVisit(
        row({
          status: "CHECKED_IN",
          checkedInAt: new Date("2026-12-10T08:00:00.000Z"),
          windowStart: new Date("2026-12-10T08:00:00.000Z"),
          windowEnd: new Date("2026-12-10T16:00:00.000Z"),
        }),
        now,
      ),
      "onsite",
    );
  });

  it("treats a check-out as completed", () => {
    assert.equal(
      classifyVisit(
        row({
          status: "CHECKED_OUT",
          checkedInAt: new Date("2026-12-12T08:00:00.000Z"),
          checkedOutAt: new Date("2026-12-12T11:00:00.000Z"),
          windowEnd: new Date("2026-12-12T18:00:00.000Z"),
        }),
        now,
      ),
      "completed",
    );
  });

  it("splits today, the future, and an ended window without an arrival", () => {
    assert.equal(
      classifyVisit(
        row({
          windowStart: new Date("2026-12-12T08:00:00.000Z"),
          windowEnd: new Date("2026-12-12T18:00:00.000Z"),
        }),
        now,
      ),
      "expected",
    );
    assert.equal(
      classifyVisit(
        row({
          windowStart: new Date("2026-12-20T08:00:00.000Z"),
          windowEnd: new Date("2026-12-20T18:00:00.000Z"),
        }),
        now,
      ),
      "upcoming",
    );
    assert.equal(
      classifyVisit(
        row({
          windowStart: new Date("2026-12-01T08:00:00.000Z"),
          windowEnd: new Date("2026-12-02T18:00:00.000Z"),
        }),
        now,
      ),
      "expired",
    );
  });

  it("leaves a cancelled visit out of the five categories", () => {
    assert.equal(
      classifyVisit(
        row({
          status: "CANCELLED",
          windowStart: new Date("2026-12-01T08:00:00.000Z"),
          windowEnd: new Date("2026-12-02T18:00:00.000Z"),
        }),
        now,
      ),
      null,
    );
  });

  it("orders All by operational priority and keeps cancelled visits in that list", () => {
    const onsite = row({
      status: "CHECKED_IN",
      checkedInAt: new Date("2026-12-12T09:00:00.000Z"),
      windowStart: new Date("2026-12-12T08:00:00.000Z"),
      windowEnd: new Date("2026-12-12T18:00:00.000Z"),
    });
    const expected = row({
      windowStart: new Date("2026-12-12T08:00:00.000Z"),
      windowEnd: new Date("2026-12-12T18:00:00.000Z"),
    });
    const cancelled = row({
      status: "CANCELLED",
      windowStart: new Date("2026-12-01T08:00:00.000Z"),
      windowEnd: new Date("2026-12-02T18:00:00.000Z"),
    });
    const ordered = [cancelled, expected, onsite].sort((left, right) => compareAllVisits(left, right, now));
    assert.equal(classifyVisit(ordered[0], now), "onsite");
    assert.equal(classifyVisit(ordered[1], now), "expected");
    assert.equal(classifyVisit(ordered[2], now), null);
  });
});
