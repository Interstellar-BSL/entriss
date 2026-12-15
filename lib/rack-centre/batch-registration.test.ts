import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  addBatchVisitorSchema,
  decideBatchDuplicate,
  evaluateBatchIdentity,
  isApprovedAccessRequest,
  isInsideAccessWindow,
  splitVisitorName,
} from "./batch-registration";

const now = new Date("2026-12-10T10:00:00.000Z");
const open = new Date("2026-12-20T10:00:00.000Z");
const closed = new Date("2026-12-01T10:00:00.000Z");

describe("isInsideAccessWindow", () => {
  it("keeps an open window and rejects one that has ended", () => {
    assert.equal(isInsideAccessWindow(null, now), true);
    assert.equal(isInsideAccessWindow(open, now), true);
    assert.equal(isInsideAccessWindow(closed, now), false);
    assert.equal(isInsideAccessWindow(open.toISOString(), now), true);
  });
});

describe("isApprovedAccessRequest", () => {
  it("accepts approved statuses only", () => {
    assert.equal(isApprovedAccessRequest("approved"), true);
    assert.equal(isApprovedAccessRequest("Approved"), true);
    assert.equal(isApprovedAccessRequest("approve"), true);
    assert.equal(isApprovedAccessRequest("cancelled"), false);
    assert.equal(isApprovedAccessRequest(null), false);
  });
});

describe("splitVisitorName", () => {
  it("requires a first and last name", () => {
    assert.equal(splitVisitorName("Ada"), null);
    assert.deepEqual(splitVisitorName("Ada Lovelace"), {
      firstName: "Ada",
      lastName: "Lovelace",
    });
  });
});

describe("decideBatchDuplicate", () => {
  it("creates a profile when nobody matches", () => {
    assert.equal(
      decideBatchDuplicate({
        matched: false,
        targetRequestId: "req-1",
        links: [],
        now,
      }).outcome,
      "create",
    );
  });

  it("reuses an existing profile that is not on an active request when names match", () => {
    assert.equal(
      decideBatchDuplicate({
        matched: true,
        targetRequestId: "req-1",
        links: [
          { accessRequestId: "req-old", reference: "REQ-OLD", windowEnd: closed },
        ],
        now,
        identity: evaluateBatchIdentity({
          enteredName: "Ada Lovelace",
          existing: { firstName: "Ada", lastName: "Lovelace" },
          matchedBy: "email",
        }),
      }).outcome,
      "reuse",
    );
  });

  it("blocks a visitor already on this request", () => {
    const decision = decideBatchDuplicate({
      matched: true,
      targetRequestId: "req-1",
      links: [{ accessRequestId: "req-1", reference: "REQ0000057996", windowEnd: open }],
      now,
    });
    assert.equal(decision.outcome, "already-on-request");
  });

  it("blocks a visitor on another request that is still open", () => {
    const decision = decideBatchDuplicate({
      matched: true,
      targetRequestId: "req-1",
      links: [{ accessRequestId: "req-2", reference: "REQ-OTHER", windowEnd: null }],
      now,
    });
    assert.equal(decision.outcome, "active-elsewhere");
  });

  it("requires resolution when the same email has a different name", () => {
    const identity = evaluateBatchIdentity({
      enteredName: "Bello Yahaya",
      existing: { firstName: "Samuel", lastName: "Adebanji" },
      matchedBy: "email",
    });
    const decision = decideBatchDuplicate({
      matched: true,
      targetRequestId: "req-1",
      links: [],
      now,
      identity,
    });
    assert.equal(decision.outcome, "identity-conflict");
  });

  it("reuses after an authorized same-person confirmation", () => {
    const identity = evaluateBatchIdentity({
      enteredName: "Bello Yahaya",
      existing: { firstName: "Samuel", lastName: "Adebanji" },
      matchedBy: "email",
    });
    assert.equal(
      decideBatchDuplicate({
        matched: true,
        targetRequestId: "req-1",
        links: [],
        now,
        identity,
        identityResolution: "reuse_confirmed",
      }).outcome,
      "reuse",
    );
  });

  it("creates a separate profile after an authorized different-person confirmation", () => {
    const identity = evaluateBatchIdentity({
      enteredName: "Bello Yahaya",
      existing: { firstName: "Samuel", lastName: "Adebanji" },
      matchedBy: "email",
    });
    assert.equal(
      decideBatchDuplicate({
        matched: true,
        targetRequestId: "req-1",
        links: [],
        now,
        identity,
        identityResolution: "create_separate",
      }).outcome,
      "create",
    );
  });
});

describe("addBatchVisitorSchema", () => {
  const visitor = {
    fullName: "Ada Lovelace",
    email: "Ada@Example.com",
    phone: "08031234567",
    reason: "Onsite support",
    operatorConfirmed: true,
  };

  it("requires the operator to confirm and keeps the email lowercase", () => {
    const accepted = addBatchVisitorSchema.safeParse(visitor);
    assert.equal(accepted.success, true);
    if (accepted.success) {
      assert.equal(accepted.data.email, "ada@example.com");
      assert.equal(accepted.data.operatorConfirmed, true);
    }

    const refused = addBatchVisitorSchema.safeParse({ ...visitor, operatorConfirmed: false });
    assert.equal(refused.success, false);
  });

  it("accepts an identity resolution for conflict handling", () => {
    const accepted = addBatchVisitorSchema.safeParse({
      ...visitor,
      identityResolution: "create_separate",
    });
    assert.equal(accepted.success, true);
  });
});
