import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  completionPercentage,
  preCheckDraftProblems,
  sanitizePreCheckDraft,
} from "./precheckin-draft";
import {
  decideInvitationAccess,
  generateInvitationToken,
  hashInvitationToken,
  invitationExpiry,
  isInvitationTokenShape,
  PRECHECK_EXPIRED_MESSAGE,
  PRECHECK_INVALID_MESSAGE,
  PRECHECK_REVOKED_MESSAGE,
  resolveInvitationStatus,
  shouldBlockVisitQr,
} from "./precheckin-token";
import { emptyDraft } from "@/components/rack-centre/precheckin/types";

const now = new Date("2026-12-10T12:00:00.000Z");

describe("invitation tokens", () => {
  it("stores a hash that is not the raw token", () => {
    const token = generateInvitationToken();
    const hash = hashInvitationToken(token);
    assert.equal(isInvitationTokenShape(token), true);
    assert.notEqual(hash, token);
    assert.equal(hash, hashInvitationToken(token));
    assert.equal(hash.length, 64);
  });

  it("rejects a missing token", () => {
    const decision = decideInvitationAccess(null, now);
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.equal(decision.code, "PRECHECK_INVALID");
      assert.equal(decision.message, PRECHECK_INVALID_MESSAGE);
    }
  });

  it("rejects an expired invitation", () => {
    const decision = decideInvitationAccess({
      revokedAt: null,
      expiresAt: new Date("2026-12-10T11:00:00.000Z"),
      status: "IN_PROGRESS",
    }, now);
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.equal(decision.code, "PRECHECK_EXPIRED");
      assert.equal(decision.message, PRECHECK_EXPIRED_MESSAGE);
    }
  });

  it("rejects a revoked invitation before treating it as expired", () => {
    const decision = decideInvitationAccess({
      revokedAt: new Date("2026-12-09T11:00:00.000Z"),
      expiresAt: new Date("2026-12-01T11:00:00.000Z"),
      status: "REVOKED",
    }, now);
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.equal(decision.code, "PRECHECK_REVOKED");
      assert.equal(decision.message, PRECHECK_REVOKED_MESSAGE);
    }
  });

  it("keeps a completed invitation open until the QR expires", () => {
    const decision = decideInvitationAccess({
      revokedAt: null,
      expiresAt: new Date("2026-12-10T11:00:00.000Z"),
      qrExpiresAt: new Date("2026-12-11T11:00:00.000Z"),
      status: "COMPLETED",
    }, now);
    assert.equal(decision.ok, true);
  });

  it("labels a revoked invitation as revoked even when the window has passed", () => {
    assert.equal(resolveInvitationStatus(null, now), "NOT_STARTED");
    assert.equal(
      resolveInvitationStatus({
        revokedAt: new Date("2026-12-09T11:00:00.000Z"),
        expiresAt: new Date("2026-12-01T11:00:00.000Z"),
        status: "REVOKED",
      }, now),
      "REVOKED",
    );
    assert.equal(
      resolveInvitationStatus({
        revokedAt: null,
        expiresAt: new Date("2026-12-10T11:00:00.000Z"),
        status: "IN_PROGRESS",
      }, now),
      "EXPIRED",
    );
    assert.equal(
      resolveInvitationStatus({
        revokedAt: null,
        expiresAt: new Date("2026-12-11T11:00:00.000Z"),
        status: "COMPLETED",
      }, now),
      "COMPLETED",
    );
  });

  it("uses the access window when it ends sooner than seven days", () => {
    const windowEnd = new Date("2026-12-12T12:00:00.000Z");
    assert.equal(invitationExpiry({ now, windowEnd }).toISOString(), windowEnd.toISOString());
  });
});

describe("pre-check-in drafts", () => {
  it("tracks completion from the current step", () => {
    assert.equal(completionPercentage(0, false), 20);
    assert.equal(completionPercentage(4, false), 100);
    assert.equal(completionPercentage(1, true), 100);
  });

  it("drops unknown fields and keeps only the draft", () => {
    const draft = sanitizePreCheckDraft({
      step: 2,
      email: "visitor@example.com",
      identityNumber: "12345678901",
    }, "REQ1");
    assert.equal(draft.reference, "REQ1");
    assert.equal(draft.email, "visitor@example.com");
    assert.equal("identityNumber" in draft, false);
  });

  it("requires every acknowledgement before completion", () => {
    const draft = {
      ...emptyDraft("REQ1"),
      email: "visitor@example.com",
      phone: "08012345678",
      photoName: "placeholder.jpg",
      photoDataUrl: "data:image/jpeg;base64,abc",
    };
    assert.equal(preCheckDraftProblems(draft), "Acknowledge the visitor policies.");
  });
});

describe("QR availability", () => {
  it("blocks a Rack Centre visit until pre-check-in is complete", () => {
    assert.equal(shouldBlockVisitQr({ flagEnabled: true, rackLinked: true, completed: false }), true);
    assert.equal(shouldBlockVisitQr({ flagEnabled: true, rackLinked: true, completed: true }), false);
  });

  it("leaves ordinary visits and a disabled flag alone", () => {
    assert.equal(shouldBlockVisitQr({ flagEnabled: false, rackLinked: true, completed: false }), false);
    assert.equal(shouldBlockVisitQr({ flagEnabled: true, rackLinked: false, completed: false }), false);
  });
});
