import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveStatusBadge, visitStatusBadge } from "./status-badge";

describe("status badges", () => {
  it("maps ready and approved to success with readable labels", () => {
    assert.deepEqual(resolveStatusBadge("Ready to check in"), {
      label: "Ready to check in",
      tone: "success",
    });
    assert.deepEqual(visitStatusBadge("APPROVED"), { label: "Approved", tone: "success" });
  });

  it("maps checked-in to info and checked-out to neutral", () => {
    assert.equal(visitStatusBadge("CHECKED_IN").tone, "info");
    assert.equal(visitStatusBadge("CHECKED_OUT").tone, "neutral");
  });

  it("maps expired and rejected to danger", () => {
    assert.equal(resolveStatusBadge("Access window expired").tone, "danger");
    assert.equal(visitStatusBadge("REJECTED").tone, "danger");
  });

  it("maps pending verification to warning", () => {
    assert.equal(resolveStatusBadge("Verification required").tone, "warning");
    assert.equal(resolveStatusBadge("Awaiting approval").tone, "warning");
  });
});
