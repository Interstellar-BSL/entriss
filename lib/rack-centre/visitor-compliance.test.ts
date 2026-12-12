import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  checkInCompliance,
  hseCompliance,
  invitationCompliance,
  preCheckCompliance,
} from "./visitor-compliance";

describe("visitor compliance badges", () => {
  const now = new Date("2026-12-12T10:00:00.000Z");

  it("uses the request-table labels for pre-check-in", () => {
    assert.equal(preCheckCompliance("COMPLETED").label, "Complete");
    assert.equal(preCheckCompliance("IN_PROGRESS").label, "In progress");
    assert.equal(preCheckCompliance("NOT_STARTED").label, "Not started");
  });

  it("treats a valid induction as Valid and a soon-ending one as Expiring soon", () => {
    assert.equal(
      hseCompliance({
        status: "COMPLETED",
        validUntil: new Date("2027-06-01T00:00:00.000Z"),
        now,
      }).label,
      "Valid",
    );
    assert.equal(
      hseCompliance({
        status: "COMPLETED",
        validUntil: new Date("2026-12-20T00:00:00.000Z"),
        now,
      }).label,
      "Expiring soon",
    );
    assert.equal(hseCompliance({ status: "IN_PROGRESS", validUntil: null, now }).label, "Pending");
    assert.equal(hseCompliance({ status: null, validUntil: null, now }).label, "Not started");
  });

  it("shows Onsite, Checked out, Expected, and Blocked from recorded states", () => {
    assert.equal(checkInCompliance({ visitStatus: "CHECKED_IN", checkInStatus: null }).label, "Onsite");
    assert.equal(
      checkInCompliance({ visitStatus: "CHECKED_OUT", checkInStatus: "checked_in" }).label,
      "Checked out",
    );
    assert.equal(checkInCompliance({ visitStatus: null, checkInStatus: null }).label, "Expected");
    assert.equal(checkInCompliance({ visitStatus: "REJECTED", checkInStatus: null }).label, "Blocked");
  });

  it("shows Sent for a delivered email and never Opened", () => {
    assert.equal(
      invitationCompliance({ invitationEmailStatus: "delivered", preCheckInStatus: "COMPLETED" }).label,
      "Sent",
    );
    assert.equal(
      invitationCompliance({ invitationEmailStatus: "sent", preCheckInStatus: "IN_PROGRESS" }).label,
      "Sent",
    );
    assert.equal(
      invitationCompliance({ invitationEmailStatus: "sent", preCheckInStatus: "REVOKED" }).label,
      "Revoked",
    );
    assert.equal(
      invitationCompliance({ invitationEmailStatus: "not_sent", preCheckInStatus: "NOT_STARTED" }).label,
      "Not sent",
    );
    assert.equal(
      invitationCompliance({ invitationEmailStatus: "sent", preCheckInStatus: "EXPIRED" }).label,
      "Expired",
    );
    assert.equal(
      invitationCompliance({ invitationEmailStatus: "failed", preCheckInStatus: "IN_PROGRESS" }).label,
      "Failed",
    );
  });
});
