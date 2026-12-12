import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  invitationMenuActions,
  invitationQueueLabel,
  invitationSendKind,
  needsContactEmail,
} from "./invitation-actions";

const base = {
  email: "visitor@example.com",
  preCheckInStatus: "NOT_STARTED" as const,
  invitationEmailStatus: "not_sent" as const,
  visitStatus: null,
  checkInStatus: null,
  preCheckInPercent: 0,
};

describe("invitation actions", () => {
  it("offers Send when no invitation exists", () => {
    assert.deepEqual(invitationMenuActions(base), ["send"]);
    assert.equal(invitationSendKind(base), "issue");
    assert.equal(invitationQueueLabel(base), "Ready to send");
  });

  it("asks for an email instead of treating a missing address as ineligible", () => {
    const visitor = { ...base, email: null };
    assert.deepEqual(invitationMenuActions(visitor), ["send"]);
    assert.equal(invitationSendKind(visitor), null);
    assert.equal(needsContactEmail(visitor), true);
    assert.equal(invitationQueueLabel(visitor), "Email missing");
  });

  it("offers resend and revoke for a valid invitation, including a completed pre-check-in", () => {
    assert.deepEqual(
      invitationMenuActions({ ...base, preCheckInStatus: "IN_PROGRESS", invitationEmailStatus: "sent" }),
      ["resend", "revoke"],
    );
    assert.equal(
      invitationQueueLabel({
        ...base,
        preCheckInStatus: "IN_PROGRESS",
        invitationEmailStatus: "sent",
        preCheckInPercent: 40,
      }),
      "In progress",
    );
    assert.deepEqual(
      invitationMenuActions({ ...base, preCheckInStatus: "COMPLETED", invitationEmailStatus: "sent" }),
      ["resend", "revoke"],
    );
    assert.equal(invitationSendKind({ ...base, preCheckInStatus: "COMPLETED", invitationEmailStatus: "sent" }), null);
  });

  it("offers a new invitation after expiry or revocation, and does not offer revoke", () => {
    assert.deepEqual(invitationMenuActions({ ...base, preCheckInStatus: "EXPIRED" }), ["send-new"]);
    assert.deepEqual(invitationMenuActions({ ...base, preCheckInStatus: "REVOKED" }), ["send-new"]);
    assert.equal(invitationQueueLabel({ ...base, preCheckInStatus: "EXPIRED", invitationEmailStatus: "sent" }), "Expired");
    assert.equal(invitationSendKind({ ...base, preCheckInStatus: "REVOKED" }), "send-new");
  });

  it("does not offer another invitation after check-in or check-out", () => {
    const onsite = { ...base, visitStatus: "CHECKED_IN" as const, preCheckInStatus: "NOT_STARTED" as const };
    assert.deepEqual(invitationMenuActions(onsite), []);
    assert.equal(invitationSendKind(onsite), null);
    assert.equal(needsContactEmail({ ...onsite, email: null }), false);
    assert.equal(
      invitationQueueLabel({ ...base, visitStatus: "CHECKED_OUT", checkInStatus: "checked_in" }),
      "Visit already recorded",
    );
  });
});