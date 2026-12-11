import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { selectCommandCentreImport } from "./odoo-sync-status";

describe("command centre Odoo status", () => {
  it("uses a completed import and ignores abandoned runs", () => {
    const selected = selectCommandCentreImport({
      successfulRun: {
        finishedAt: new Date("2026-12-09T18:00:00.000Z"),
        requestsSeen: 12,
        requestsCreated: 10,
        requestsUpdated: 2,
        requestsUnchanged: 0,
      },
      importedRequestCount: 40,
      latestRequestAt: new Date("2026-12-11T05:00:00.000Z"),
    });
    assert.equal(selected.lastSuccessfulAt, "2026-12-09T18:00:00.000Z");
    assert.equal(selected.requestsImported, 12);
  });

  it("uses the imported requests when every run was abandoned or failed", () => {
    const selected = selectCommandCentreImport({
      successfulRun: null,
      importedRequestCount: 37,
      latestRequestAt: new Date("2026-12-10T12:00:00.000Z"),
    });
    assert.equal(selected.lastSuccessfulAt, "2026-12-10T12:00:00.000Z");
    assert.equal(selected.requestsImported, 37);
  });

  it("stays empty when nothing has been imported", () => {
    const selected = selectCommandCentreImport({
      successfulRun: null,
      importedRequestCount: 0,
      latestRequestAt: null,
    });
    assert.equal(selected.lastSuccessfulAt, null);
    assert.equal(selected.requestsImported, 0);
  });
});
