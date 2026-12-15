import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildMonthGrid,
  isIsoInRange,
  normalizeRange,
  shiftMonth,
  toIsoDay,
} from "./report-date-range";

describe("report date range calendar", () => {
  it("builds a Monday-first month grid covering the month", () => {
    const cells = buildMonthGrid(2026, 11); // December 2026
    assert.equal(cells.length % 7, 0);
    assert.ok(cells.some((cell) => cell.inMonth && cell.iso === "2026-12-01"));
    assert.ok(cells.some((cell) => cell.inMonth && cell.iso === "2026-12-31"));
  });

  it("normalizes inverted ranges and highlights inclusive days", () => {
    assert.deepEqual(normalizeRange("2026-12-14", "2026-12-08"), {
      dateFrom: "2026-12-08",
      dateTo: "2026-12-14",
    });
    assert.equal(isIsoInRange("2026-12-10", "2026-12-08", "2026-12-14"), true);
    assert.equal(isIsoInRange("2026-12-07", "2026-12-08", "2026-12-14"), false);
  });

  it("shifts months across year boundaries", () => {
    assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, monthIndex: 11 });
    assert.equal(toIsoDay(2026, 5, 9), "2026-06-09");
  });
});
