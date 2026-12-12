import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { activityTrendDays, buildActivityTrend } from "./activity-trend";

describe("visitor activity trend", () => {
  const now = new Date("2026-12-11T06:22:00.000Z");

  it("covers the last seven Lagos days, oldest first", () => {
    const days = activityTrendDays(now);
    assert.deepEqual(
      days.map((day) => day.label),
      ["5 Dec", "6 Dec", "7 Dec", "8 Dec", "9 Dec", "10 Dec", "11 Dec"],
    );
    assert.equal(days[0]?.start.toISOString(), "2026-12-04T23:00:00.000Z");
    assert.equal(days[6]?.end.toISOString(), "2026-12-11T23:00:00.000Z");
  });

  it("counts access requests, check-ins, and check-outs on the Lagos day they occur", () => {
    const points = buildActivityTrend({
      now,
      accessRequestAt: [
        new Date("2026-12-04T22:59:00.000Z"),
        new Date("2026-12-04T23:00:00.000Z"),
        new Date("2026-12-10T23:30:00.000Z"),
      ],
      checkInAt: [new Date("2026-12-11T06:00:00.000Z"), new Date("2026-12-11T08:00:00.000Z")],
      checkOutAt: [new Date("2026-12-10T22:00:00.000Z")],
    });
    const byLabel = new Map(points.map((point) => [point.label, point]));
    assert.equal(byLabel.get("5 Dec")?.accessRequests, 1);
    assert.equal(byLabel.get("11 Dec")?.accessRequests, 1);
    assert.equal(byLabel.get("11 Dec")?.checkIns, 2);
    assert.equal(byLabel.get("10 Dec")?.checkOuts, 1);
    assert.equal(byLabel.get("6 Dec")?.accessRequests, 0);
    assert.equal(byLabel.get("6 Dec")?.checkIns, 0);
    assert.equal(byLabel.get("6 Dec")?.checkOuts, 0);
    assert.equal(points.reduce((sum, point) => sum + point.accessRequests, 0), 2);
  });

  it("extends the same Lagos day grouping across 30 and 90 days", () => {
    const thirty = activityTrendDays(now, 30);
    const ninety = activityTrendDays(now, 90);
    assert.equal(thirty.length, 30);
    assert.equal(ninety.length, 90);
    assert.equal(thirty[29]?.label, "11 Dec");
    assert.equal(ninety[89]?.label, "11 Dec");
    assert.equal(thirty[0]?.label, "12 Nov");
    assert.equal(ninety[0]?.label, "13 Sept");
    assert.equal(thirty[0]?.start.toISOString(), "2026-11-11T23:00:00.000Z");
    assert.equal(thirty[29]?.end.toISOString(), "2026-12-11T23:00:00.000Z");

    const points = buildActivityTrend({
      now,
      dayCount: 30,
      accessRequestAt: [new Date(thirty[0]!.start.getTime() + 60 * 60 * 1000)],
      checkInAt: [],
      checkOutAt: [],
    });
    assert.equal(points.length, 30);
    assert.equal(points[0]?.accessRequests, 1);
    assert.equal(points[1]?.accessRequests, 0);
    assert.equal(points[29]?.label, "11 Dec");
  });
});
