import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveProjectedVisitActivity } from "./visit-activity";

const earlier = new Date("2026-11-20T15:50:00.000Z");
const checkIn = new Date("2026-12-10T08:46:00.000Z");
const checkOut = new Date("2026-12-10T08:47:00.000Z");
const backfill = new Date("2026-12-10T08:06:00.000Z");

describe("resolveProjectedVisitActivity", () => {
  it("uses the later of check-in and check-out", () => {
    const activity = resolveProjectedVisitActivity({
      checkedInAt: checkIn,
      checkedOutAt: checkOut,
      scheduledAt: earlier,
      createdAt: backfill,
    });

    assert.equal(activity?.toISOString(), checkOut.toISOString());
  });

  it("uses check-in when the visitor has not left", () => {
    const activity = resolveProjectedVisitActivity({
      checkedInAt: checkIn,
      checkedOutAt: null,
      scheduledAt: earlier,
      createdAt: backfill,
    });

    assert.equal(activity?.toISOString(), checkIn.toISOString());
  });

  it("uses the visit schedule when the visitor has not arrived", () => {
    const activity = resolveProjectedVisitActivity({
      checkedInAt: null,
      checkedOutAt: null,
      scheduledAt: earlier,
      createdAt: backfill,
    });

    assert.equal(activity?.toISOString(), earlier.toISOString());
  });
});
