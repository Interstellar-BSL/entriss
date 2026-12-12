import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DATE_RANGE_ERROR,
  calendarRangeError,
  formatCalendarDay,
  lagosDayBoundIso,
  lagosToday,
  monthGrid,
} from "./lagos-calendar-day";

describe("Lagos calendar days", () => {
  it("maps a civil day to the Africa/Lagos UTC window", () => {
    assert.equal(lagosDayBoundIso("2026-12-12", false), "2026-12-11T23:00:00.000Z");
    assert.equal(lagosDayBoundIso("2026-12-12", true), "2026-12-12T22:59:59.999Z");
  });

  it("reads the Lagos calendar date just after UTC midnight", () => {
    assert.equal(lagosToday(new Date("2026-12-11T23:30:00.000Z")), "2026-12-12");
  });

  it("formats the selected civil date without shifting the day", () => {
    assert.match(formatCalendarDay("2026-12-12"), /^12 Dec 2026$/);
  });

  it("rejects a start after the end and leaves equal days valid", () => {
    assert.equal(calendarRangeError("2026-12-13", "2026-12-12"), DATE_RANGE_ERROR);
    assert.equal(calendarRangeError("2026-12-12", "2026-12-12"), null);
    assert.equal(calendarRangeError("2026-12-12", ""), null);
  });

  it("starts December 2026 on Tuesday in a Monday-first grid", () => {
    const cells = monthGrid(2026, 12);
    assert.equal(cells[0]?.day, "2026-11-30");
    assert.equal(cells[0]?.inMonth, false);
    assert.equal(cells[1]?.day, "2026-12-01");
    assert.equal(cells[1]?.inMonth, true);
    assert.equal(cells.length % 7, 0);
  });
});
