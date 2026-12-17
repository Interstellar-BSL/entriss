import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { cardIssuedKey, decideOutboundDelivery } from "@/lib/rack-centre/odoo-outbound";

import {
  handOffReceptionCardIssue,
  listAssignableTestCards,
  planReceptionCardAssignment,
  planReceptionCardOdooHandoff,
  receptionCardKey,
} from "./reception-card-assignment";

const cards = [
  { cardNumber: "E0:100", status: "INACTIVE" as const, visitorId: "old" },
  { cardNumber: "E0:200", status: "ACTIVE" as const, visitorId: "someone" },
  { cardNumber: "E0:100", status: "UNKNOWN" as const, visitorId: "other" },
];

describe("Reception test-card assignment", () => {
  it("offers only card numbers that are not currently active", () => {
    assert.deepEqual(listAssignableTestCards(cards), [{ cardNumber: "E0:100" }]);
  });

  it("assigns an available test card to a checked-in visitor", () => {
    const plan = planReceptionCardAssignment({
      sameOrganization: true,
      checkedIn: true,
      requestApproved: true,
      visitorId: "visitor-1",
      cardNumber: " E0:100 ",
      cards,
    });
    assert.equal(plan.ok, true);
    if (plan.ok) {
      assert.equal(plan.cardNumber, "E0:100");
      assert.equal(plan.odooCardId, receptionCardKey("E0:100"));
    }
  });

  it("does not assign a card that is already active for another visitor", () => {
    const plan = planReceptionCardAssignment({
      sameOrganization: true,
      checkedIn: true,
      requestApproved: true,
      visitorId: "visitor-1",
      cardNumber: "E0:200",
      cards,
    });
    assert.equal(plan.ok, false);
    if (!plan.ok) {
      assert.match(plan.message, /not assigned to a second visitor/);
    }
  });

  it("does not invent a card number", () => {
    const plan = planReceptionCardAssignment({
      sameOrganization: true,
      checkedIn: true,
      requestApproved: true,
      visitorId: "visitor-1",
      cardNumber: "MADE-UP-9",
      cards,
    });
    assert.equal(plan.ok, false);
    if (!plan.ok) {
      assert.match(plan.message, /new card numbers are not created/);
    }
  });

  it("requires check-in and stays inside the organization", () => {
    const early = planReceptionCardAssignment({
      sameOrganization: true,
      checkedIn: false,
      requestApproved: true,
      visitorId: "visitor-1",
      cardNumber: "E0:100",
      cards,
    });
    assert.equal(early.ok, false);
    const otherOrg = planReceptionCardAssignment({
      sameOrganization: false,
      checkedIn: true,
      requestApproved: true,
      visitorId: "visitor-1",
      cardNumber: "E0:100",
      cards,
    });
    assert.equal(otherOrg.ok, false);
    if (!otherOrg.ok) {
      assert.match(otherOrg.message, /not found in this workspace/);
    }
  });

  it("does not rewrite Odoo card rows or call a network", () => {
    const source = readFileSync(new URL("./reception-card-assignment.service.ts", import.meta.url), "utf8");
    assert.equal(/fetch\s*\(|https?:\/\//.test(source), false);
    assert.match(source, /plan\.odooCardId/);
    assert.match(source, /accessCard\.create/);
    assert.match(source, /publishCardIssued/);
    assert.equal(source.includes("publishVisitMovement"), false);
    assert.equal(source.includes("modeOverride"), false);
    assert.equal(/odooAccessRequest\.update|visit\.update/.test(source), false);
    const persisted = source.lastIndexOf("accessCard.create");
    const handedOff = source.lastIndexOf("publishCardIssued(");
    assert.equal(persisted > 0 && handedOff > persisted, true);
  });
});

describe("Reception card assignment Odoo handoff", () => {
  const issuedAt = new Date("2026-12-17T10:00:00.000Z");

  it("enqueues CARD_ISSUED for the assigned visit and visitor", () => {
    const plan = planReceptionCardOdooHandoff({
      actorOrganizationId: "org-a",
      visitOrganizationId: "org-a",
      visitId: "visit-1",
      visitorId: "visitor-1",
      cardNumber: "E0:100",
      holderName: "Dev Leumas",
      odooVisitorId: "63218",
    });
    assert.equal(plan.enqueueCardIssued, true);
    assert.equal(plan.enqueueCheckIn, false);
    assert.equal(plan.visitId, "visit-1");
    assert.equal(plan.visitorId, "visitor-1");
    assert.equal(plan.cardNumber, "E0:100");
    assert.equal(plan.holderName, "Dev Leumas");
    assert.equal(plan.idempotencyKey, cardIssuedKey("visit-1", "E0:100"));
  });

  it("does not create a second event when that card was already issued", () => {
    const key = cardIssuedKey("visit-1", "E0:100");
    assert.equal(cardIssuedKey("visit-1", "E0:100"), key);
    assert.equal(
      decideOutboundDelivery(
        { status: "SUCCEEDED", attemptCount: 1, retryable: false, nextAttemptAt: null },
        issuedAt,
      ),
      "skip",
    );
  });

  it("still enqueues when the Odoo visitor id is missing", () => {
    const plan = planReceptionCardOdooHandoff({
      actorOrganizationId: "org-a",
      visitOrganizationId: "org-a",
      visitId: "visit-1",
      visitorId: "visitor-1",
      cardNumber: "E0:100",
      holderName: "Dev Leumas",
      odooVisitorId: null,
    });
    assert.equal(plan.enqueueCardIssued, true);
    assert.equal(plan.missingOdooVisitorId, true);
    assert.equal(plan.enqueueCheckIn, false);
  });

  it("keeps the local assignment when Odoo delivery throws", async () => {
    const outcome = await handOffReceptionCardIssue(async () => {
      throw new Error("Odoo unavailable");
    });
    assert.equal(outcome, "retained");
  });

  it("issues a card after an acknowledged check-in without a second check-in", () => {
    const plan = planReceptionCardOdooHandoff({
      actorOrganizationId: "org-a",
      visitOrganizationId: "org-a",
      visitId: "visit-1",
      visitorId: "visitor-1",
      cardNumber: "E0:09101",
      holderName: "Dev Leumas",
      odooVisitorId: "63218",
    });
    assert.equal(plan.enqueueCardIssued, true);
    assert.equal(plan.enqueueCheckIn, false);
    assert.equal(plan.idempotencyKey, cardIssuedKey("visit-1", "E0:09101"));
    assert.equal(
      decideOutboundDelivery(
        { status: "SUCCEEDED", attemptCount: 1, retryable: false, nextAttemptAt: null },
        issuedAt,
      ),
      "skip",
    );
  });

  it("does not hand the card to another organization", () => {
    const plan = planReceptionCardOdooHandoff({
      actorOrganizationId: "org-a",
      visitOrganizationId: "org-b",
      visitId: "visit-1",
      visitorId: "visitor-1",
      cardNumber: "E0:100",
      holderName: "Dev Leumas",
      odooVisitorId: "63218",
    });
    assert.equal(plan.enqueueCardIssued, false);
    assert.equal(plan.idempotencyKey, null);
  });
});
