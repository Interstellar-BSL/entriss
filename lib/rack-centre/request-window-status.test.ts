import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { accessRequestsToCsv } from "./access-request-csv";
import {
  formatApprovedWindow,
  formatDetailSubtitle,
  formatRequestWindow,
  requestWindowStatus,
} from "./request-window-status";

describe("access request window status", () => {
  const now = new Date("2026-12-12T10:00:00.000Z").getTime();

  it("marks a window that has started and not ended as Active", () => {
    const status = requestWindowStatus(
      {
        windowStart: "2026-12-12T08:00:00.000Z",
        windowEnd: "2026-12-12T16:00:00.000Z",
        sourceStatus: "approved",
      },
      now,
    );
    assert.deepEqual(status, { label: "Active", tone: "success" });
  });

  it("marks a future window as Upcoming", () => {
    const status = requestWindowStatus(
      {
        windowStart: "2026-12-13T08:00:00.000Z",
        windowEnd: "2026-12-13T16:00:00.000Z",
        sourceStatus: "approved",
      },
      now,
    );
    assert.deepEqual(status, { label: "Upcoming", tone: "info" });
  });

  it("marks an ended window as Expired", () => {
    const status = requestWindowStatus(
      {
        windowStart: "2026-12-11T08:00:00.000Z",
        windowEnd: "2026-12-11T16:00:00.000Z",
        sourceStatus: "approved",
      },
      now,
    );
    assert.deepEqual(status, { label: "Expired", tone: "" });
  });

  it("uses a recorded cancel or archive state and ignores other source text", () => {
    assert.equal(
      requestWindowStatus(
        {
          windowStart: "2026-12-12T08:00:00.000Z",
          windowEnd: "2026-12-12T16:00:00.000Z",
          sourceStatus: "cancelled",
        },
        now,
      ).label,
      "Cancelled",
    );
    assert.equal(
      requestWindowStatus(
        {
          windowStart: "2026-12-12T08:00:00.000Z",
          windowEnd: "2026-12-12T16:00:00.000Z",
          sourceStatus: "archived",
        },
        now,
      ).label,
      "Archived",
    );
    assert.equal(
      requestWindowStatus(
        {
          windowStart: "2026-12-12T08:00:00.000Z",
          windowEnd: "2026-12-12T16:00:00.000Z",
          sourceStatus: null,
        },
        now,
      ).label,
      "Active",
    );
  });

  it("formats a same-day Lagos window without inventing a missing one", () => {
    assert.equal(
      formatRequestWindow("2026-12-12T08:00:00.000Z", "2026-12-12T15:00:00.000Z"),
      "12 Dec · 09:00–16:00",
    );
    assert.equal(formatRequestWindow(null, null), "Window not specified");
  });

  it("includes the Lagos year in the detail subtitle", () => {
    assert.equal(
      formatDetailSubtitle(null, "2026-12-12T08:00:00.000Z", "2026-12-12T15:00:00.000Z"),
      "Location not specified · 12 December 2026, 09:00–16:00",
    );
  });

  it("includes the Lagos year on the batch approval window", () => {
    assert.equal(
      formatApprovedWindow("2026-12-12T08:00:00.000Z", "2026-12-12T15:00:00.000Z"),
      "12 December 2026, 09:00–16:00",
    );
    assert.equal(formatApprovedWindow(null, null), "Window not specified");
  });
});

describe("access request csv", () => {
  it("exports the register columns and leaves visitor identity out", () => {
    const csv = accessRequestsToCsv([
      {
        reference: "REQ0000057808",
        odooId: "1",
        companyName: "WIOCC",
        locationCode: null,
        windowStart: "2026-12-12T08:00:00.000Z",
        windowEnd: "2026-12-12T15:00:00.000Z",
        sourceStatus: "approved",
        originalVisitorCount: 3,
        visitorCount: 4,
      },
    ]);
    assert.match(csv, /Request reference,Company,Location,Access window,Imported visitors,Total visitors,Status/);
    assert.match(csv, /REQ0000057808,WIOCC,Location not specified,/);
    assert.match(csv, /,3,4,Active/);
    assert.equal(csv.includes("email"), false);
    assert.equal(csv.includes("phone"), false);
  });
});
