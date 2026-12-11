import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildPreCheckInInvitationEmail,
  invitationAuditMetadata,
  invitationEmailLabel,
  redactInvitationError,
  snapshotFromLogs,
} from "./invitation-message";

const token = "00000000-0000-4000-8000-000000000001";
const link = `https://visits.example/pre-check-in/${token}`;

describe("pre-check-in invitation email", () => {
  it("includes the visitor, request, site, window, and link", () => {
    const email = buildPreCheckInInvitationEmail({
      visitorName: "Samuel Adebanji",
      reference: "REQ0000058014",
      site: "Rack Centre Lagos",
      accessWindow: "Dec 11, 2026, 8:00 AM – Dec 12, 2026, 7:00 AM",
      link,
      organizationName: "Entriss Demo",
    });

    assert.match(email.subject, /REQ0000058014/);
    assert.match(email.html, /Samuel Adebanji/);
    assert.match(email.html, /REQ0000058014/);
    assert.match(email.html, /Rack Centre Lagos/);
    assert.match(email.html, /Dec 11, 2026, 8:00 AM/);
    assert.match(email.html, new RegExp(token));
    assert.match(email.text ?? "", /Samuel Adebanji/);
    assert.match(email.text ?? "", /Rack Centre Lagos/);
    assert.match(email.text ?? "", new RegExp(token));
    assert.equal(/QR code/i.test(email.html), false);
  });

  it("keeps the invitation token out of the audit record", () => {
    const metadata = invitationAuditMetadata({
      visitorId: "visitor-1",
      reference: "REQ0000058014",
      toEmail: "visitor@example.com",
      status: "sent",
      preCheckInId: "precheck-1",
    });
    const encoded = JSON.stringify(metadata);
    assert.equal(encoded.includes(token), false);
    assert.equal(encoded.includes("pre-check-in"), false);
    assert.deepEqual(Object.keys(metadata).sort(), [
      "preCheckInId",
      "reference",
      "status",
      "toEmail",
      "visitorId",
    ]);
  });

  it("redacts a token that leaks into an error", () => {
    const error = redactInvitationError(`delivery failed for ${link}`, token);
    assert.equal(error.includes(token), false);
  });

  it("tracks pending, sent, delivered, and failed from the latest attempt", () => {
    assert.equal(invitationEmailLabel("pending"), "Pending");
    assert.equal(invitationEmailLabel("sent"), "Sent");
    assert.equal(invitationEmailLabel("delivered"), "Delivered");
    assert.equal(invitationEmailLabel("failed"), "Failed");

    const snapshot = snapshotFromLogs([
      {
        status: "sent",
        sentAt: new Date("2026-12-11T08:00:00.000Z"),
        createdAt: new Date("2026-12-11T08:00:00.000Z"),
        lastError: null,
      },
      {
        status: "failed",
        sentAt: null,
        createdAt: new Date("2026-12-11T09:00:00.000Z"),
        lastError: "Mailbox unavailable",
      },
    ]);
    assert.equal(snapshot.status, "failed");
    assert.equal(snapshot.lastSentAt, "2026-12-11T08:00:00.000Z");
    assert.equal(snapshot.lastError, "Mailbox unavailable");
  });
});
