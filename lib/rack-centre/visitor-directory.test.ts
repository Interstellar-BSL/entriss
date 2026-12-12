import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  compareDirectoryVisitors,
  directoryInstantInRange,
  formatDirectoryLastVisit,
  summarizeDirectoryVisits,
} from "./visitor-directory";

const now = new Date("2026-12-12T10:00:00.000Z");

describe("summarizeDirectoryVisits", () => {
  it("counts visit rows and ignores a request link that never became a visit", () => {
    const summary = summarizeDirectoryVisits(
      [
        {
          status: "CHECKED_OUT",
          scheduledAt: null,
          windowStart: new Date("2026-12-01T08:00:00.000Z"),
          windowEnd: new Date("2026-12-01T16:00:00.000Z"),
          checkedInAt: new Date("2026-12-01T09:00:00.000Z"),
          checkedOutAt: new Date("2026-12-01T15:00:00.000Z"),
        },
        {
          status: "APPROVED",
          scheduledAt: null,
          windowStart: new Date("2026-12-20T08:00:00.000Z"),
          windowEnd: new Date("2026-12-20T16:00:00.000Z"),
          checkedInAt: null,
          checkedOutAt: null,
        },
      ],
      now,
    );
    assert.equal(summary.count, 2);
    assert.equal(summary.latestActivityAt?.toISOString(), "2026-12-01T15:00:00.000Z");
    assert.equal(summary.nextScheduledAt?.toISOString(), "2026-12-20T08:00:00.000Z");
  });

  it("does not treat an ended window with no arrival as upcoming", () => {
    const summary = summarizeDirectoryVisits(
      [
        {
          status: "APPROVED",
          scheduledAt: null,
          windowStart: new Date("2026-12-01T08:00:00.000Z"),
          windowEnd: new Date("2026-12-01T16:00:00.000Z"),
          checkedInAt: null,
          checkedOutAt: null,
        },
      ],
      now,
    );
    assert.equal(summary.count, 1);
    assert.equal(summary.latestActivityAt, null);
    assert.equal(summary.nextScheduledAt, null);
  });
});

describe("formatDirectoryLastVisit", () => {
  it("uses Today for Lagos activity on the current day and a year for older activity", () => {
    assert.equal(
      formatDirectoryLastVisit(
        {
          latestActivityAt: new Date("2026-12-12T08:42:00.000Z"),
          nextScheduledAt: null,
        },
        now,
      ),
      "Today, 09:42",
    );
    assert.equal(
      formatDirectoryLastVisit(
        {
          latestActivityAt: new Date("2025-06-18T08:00:00.000Z"),
          nextScheduledAt: null,
        },
        now,
      ),
      "18 Jun 2025",
    );
  });

  it("labels a schedule and shows First visit when there is no activity", () => {
    assert.equal(
      formatDirectoryLastVisit(
        {
          latestActivityAt: null,
          nextScheduledAt: new Date("2026-12-20T08:00:00.000Z"),
        },
        now,
      ),
      "Scheduled 20 Dec 2026",
    );
    assert.equal(
      formatDirectoryLastVisit({ latestActivityAt: null, nextScheduledAt: null }, now),
      "First visit",
    );
  });
});

describe("directoryInstantInRange", () => {
  it("drops a visitor with no visit when a date bound is set", () => {
    const from = new Date("2026-12-01T00:00:00.000Z");
    assert.equal(directoryInstantInRange(null, from, null), false);
    assert.equal(directoryInstantInRange(new Date("2026-12-12T08:00:00.000Z"), from, null), true);
  });
});

describe("compareDirectoryVisitors", () => {
  it("orders recent activity, then upcoming schedules, then people with no activity", () => {
    const rows = [
      row("c", "Zulu", null, null),
      row("b", "Mango", null, new Date("2026-12-20T08:00:00.000Z")),
      row("a", "Able", new Date("2026-12-02T08:00:00.000Z"), null),
      row("d", "Able", new Date("2026-12-11T08:00:00.000Z"), null),
    ];
    const ordered = [...rows].sort(compareDirectoryVisitors).map((item) => item.id);
    assert.deepEqual(ordered, ["d", "a", "b", "c"]);
  });
});

function row(
  id: string,
  lastName: string,
  latestActivityAt: Date | null,
  nextScheduledAt: Date | null,
) {
  return { id, firstName: "Ada", lastName, latestActivityAt, nextScheduledAt };
}
