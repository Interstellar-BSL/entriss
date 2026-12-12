import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { csvCell, visitorsToCsv } from "./visitor-directory-csv";

describe("visitorsToCsv", () => {
  it("prefixes formula characters and keeps the directory columns", () => {
    const csv = visitorsToCsv([
      {
        firstName: "=Ada",
        lastName: "Lovelace",
        company: "Vertex, Energy",
        identityStatus: "Verified",
        hseStatus: "Valid",
        lastVisit: "Today, 09:42",
        visitCount: 2,
      },
    ]);
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.match(csv, /Visitor Name,Company,Identity Status,HSE Status,Last Visit,Visit Count/);
    assert.match(csv, /'=Ada Lovelace,"Vertex, Energy",Verified,Valid,"Today, 09:42",2/);
    assert.equal(csv.includes("NIN"), false);
  });

  it("quotes a cell that starts with a formula after the prefix", () => {
    assert.equal(csvCell("=1+1"), "'=1+1");
    assert.equal(csvCell("ok"), "ok");
  });
});
