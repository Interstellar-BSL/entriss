import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { csvCell, visitsToCsv } from "./visit-register-csv";

describe("visitsToCsv", () => {
  it("prefixes formula characters and keeps the visit columns", () => {
    const csv = visitsToCsv([
      {
        visitor: "=Ada Lovelace",
        reference: "REQ0001",
        company: "Vertex, Energy",
        window: "12 Dec 2026, 09:00 – 16:00",
        location: "Lagos",
        status: "Onsite",
        checkedIn: "Pending",
        checkedOut: "Pending",
      },
    ]);
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.match(csv, /Visitor,Request reference,Company,Access window,Location,Visit status,Check-in time,Check-out time/);
    assert.match(csv, /'=Ada Lovelace/);
    assert.match(csv, /"Vertex, Energy"/);
    assert.equal(csv.includes("NIN"), false);
  });

  it("quotes a cell that starts with a formula after the prefix", () => {
    assert.equal(csvCell("=1+1"), "'=1+1");
  });
});
