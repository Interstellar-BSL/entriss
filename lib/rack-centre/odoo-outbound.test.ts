import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { OdooApiError } from "@/lib/integrations/odoo/odoo-errors";
import type { OdooWriteClient } from "@/lib/integrations/odoo/odoo-write-client";

import { deliverOutbound } from "./odoo-outbound-adapter";
import {
  OUTBOUND_MAX_ATTEMPTS,
  WRITE_TOKEN_MISSING_MESSAGE,
  applyDeliveryResult,
  checkInKey,
  decideCardVisitorDependency,
  decideCheckoutDependency,
  decideOutboundDelivery,
  eventNeedsOdooVisitorId,
  outboundStatusLabel,
  visitorAddedKey,
} from "./odoo-outbound";

const now = new Date("2026-12-10T12:00:00.000Z");

describe("decideOutboundDelivery", () => {
  it("creates a row when the business event has not been seen", () => {
    assert.equal(decideOutboundDelivery(null, now), "create");
  });

  it("does not deliver a succeeded event again", () => {
    assert.equal(
      decideOutboundDelivery(
        { status: "SUCCEEDED", attemptCount: 1, retryable: false, nextAttemptAt: null },
        now,
      ),
      "skip",
    );
  });

  it("waits until the next attempt is due", () => {
    assert.equal(
      decideOutboundDelivery(
        {
          status: "PENDING",
          attemptCount: 1,
          retryable: true,
          nextAttemptAt: new Date("2026-12-10T12:00:30.000Z"),
        },
        now,
      ),
      "skip",
    );
  });

  it("retries a due pending event and stops after the attempt cap", () => {
    assert.equal(
      decideOutboundDelivery(
        {
          status: "PENDING",
          attemptCount: 1,
          retryable: true,
          nextAttemptAt: new Date("2026-12-10T11:59:00.000Z"),
        },
        now,
      ),
      "deliver",
    );
    assert.equal(
      decideOutboundDelivery(
        {
          status: "FAILED",
          attemptCount: OUTBOUND_MAX_ATTEMPTS,
          retryable: false,
          nextAttemptAt: null,
        },
        now,
      ),
      "skip",
    );
  });
});

describe("applyDeliveryResult", () => {
  it("records success once", () => {
    const next = applyDeliveryResult({
      accepted: true,
      retryable: false,
      attemptCount: 1,
      now,
    });
    assert.equal(next.status, "SUCCEEDED");
    assert.equal(next.retryable, false);
    assert.equal(next.succeededAt?.toISOString(), now.toISOString());
  });

  it("keeps a retryable failure pending until the last attempt", () => {
    const first = applyDeliveryResult({
      accepted: false,
      retryable: true,
      attemptCount: 1,
      now,
    });
    assert.equal(first.status, "PENDING");
    assert.equal(first.nextAttemptAt?.toISOString(), "2026-12-10T12:00:30.000Z");

    const last = applyDeliveryResult({
      accepted: false,
      retryable: true,
      attemptCount: OUTBOUND_MAX_ATTEMPTS,
      now,
    });
    assert.equal(last.status, "FAILED");
    assert.equal(last.retryable, false);
  });

  it("defers without burning attempts when a dependency is unresolved", () => {
    const next = applyDeliveryResult({
      accepted: false,
      retryable: true,
      attemptCount: 1,
      now,
      deferred: true,
    });
    assert.equal(next.status, "PENDING");
    assert.equal(next.attemptCount, 1);
    assert.equal(next.nextAttemptAt?.toISOString(), "2026-12-10T12:00:30.000Z");
  });

  it("does not retry a permanent rejection", () => {
    const next = applyDeliveryResult({
      accepted: false,
      retryable: false,
      attemptCount: 1,
      now,
    });
    assert.equal(next.status, "FAILED");
    assert.equal(next.nextAttemptAt, null);
  });
});

describe("deliverOutbound", () => {
  it("accepts a simulated payload without calling Odoo", async () => {
    const result = await deliverOutbound(
      "SIMULATED",
      { event: "check_in", reference: "REQ0000057996" },
      now,
    );
    assert.equal(result.accepted, true);
    assert.equal(result.statusCode, 200);
    assert.equal(result.body.simulated, true);
    assert.equal(result.body.sent, false);
    assert.equal(result.body.reference, "REQ0000057996");
  });

  it("fails live delivery clearly when the write token is missing", async () => {
    const result = await deliverOutbound(
      "LIVE",
      { event: "check_out", eventType: "CHECK_OUT", reference: "REQ0000057996" },
      now,
      { isWriteConfigured: () => false },
    );
    assert.equal(result.accepted, false);
    assert.equal(result.retryable, false);
    assert.equal(result.statusCode, 503);
    assert.equal(result.body.message, WRITE_TOKEN_MISSING_MESSAGE);
    assert.equal(result.body.sent, false);
  });

  it("delivers a live check-in through the write client", async () => {
    const calls: Array<{ visitorId: string; body: { at?: string } }> = [];
    const writeClient: OdooWriteClient = {
      addVisitor: async () => {
        throw new Error("unused");
      },
      updateVisitor: async () => {
        throw new Error("unused");
      },
      issueCard: async () => {
        throw new Error("unused");
      },
      returnCard: async () => {
        throw new Error("unused");
      },
      checkIn: async (visitorId, body) => {
        calls.push({ visitorId, body });
        return {
          statusCode: 200,
          changed: true,
          visitor: { id: 63218, check_in_status: "checked_in" },
          body: { changed: true, visitor: { id: 63218 } },
        };
      },
      checkOut: async () => {
        throw new Error("unused");
      },
    };

    const result = await deliverOutbound(
      "LIVE",
      {
        event: "check_in",
        eventType: "CHECK_IN",
        reference: "REQ0000058068",
        odooVisitorId: "63218",
        at: "2026-12-11T09:28:00+01:00",
      },
      now,
      { writeClient, isWriteConfigured: () => true },
    );

    assert.equal(result.accepted, true);
    assert.equal(result.body.sent, true);
    assert.equal(result.body.simulated, false);
    assert.equal(result.body.odooVisitorId, "63218");
    assert.deepEqual(calls, [
      { visitorId: "63218", body: { at: "2026-12-11T09:28:00+01:00" } },
    ]);
  });

  it("classifies permanent Odoo write failures", async () => {
    const writeClient: OdooWriteClient = {
      addVisitor: async () => {
        throw new Error("unused");
      },
      updateVisitor: async () => {
        throw new Error("unused");
      },
      issueCard: async () => {
        throw new OdooApiError("Access card is held by someone else", 409, false, "card_in_use");
      },
      returnCard: async () => {
        throw new Error("unused");
      },
      checkIn: async () => {
        throw new Error("unused");
      },
      checkOut: async () => {
        throw new Error("unused");
      },
    };

    const result = await deliverOutbound(
      "LIVE",
      {
        event: "card.issued",
        eventType: "CARD_ISSUED",
        odooVisitorId: "63218",
        cardNumber: "E0:05744",
      },
      now,
      { writeClient, isWriteConfigured: () => true },
    );

    assert.equal(result.accepted, false);
    assert.equal(result.retryable, false);
    assert.equal(result.statusCode, 409);
    assert.equal(result.body.error, "card_in_use");
  });
});

describe("idempotency keys and labels", () => {
  it("keeps one key per business event", () => {
    assert.equal(visitorAddedKey("link-1"), "visitor-added:link-1");
    assert.equal(checkInKey("visit-1"), "check-in:visit-1");
    assert.notEqual(checkInKey("visit-1"), "check-out:visit-1");
  });

  it("labels simulated and live success differently", () => {
    assert.equal(outboundStatusLabel("SUCCEEDED", "SIMULATED"), "Simulated success");
    assert.equal(outboundStatusLabel("SUCCEEDED", "LIVE"), "Live success");
    assert.equal(outboundStatusLabel("PENDING", "LIVE", true), "Retrying");
  });

  it("requires an Odoo visitor id for dependent writes", () => {
    assert.equal(eventNeedsOdooVisitorId("VISITOR_ADDED"), false);
    assert.equal(eventNeedsOdooVisitorId("CHECK_IN"), true);
    assert.equal(eventNeedsOdooVisitorId("CARD_RETURNED"), true);
  });
});

describe("card visitor dependency", () => {
  const notSent = {
    status: "FAILED" as const,
    retryable: false,
    errorSummary: "The Rack Centre Odoo API accepts GET /api/access_request/approved only. This update was not sent.",
    response: {
      statusCode: 405,
      body: {
        sent: false,
        accepted: false,
        error: "method_not_allowed",
        message: "The Rack Centre Odoo API accepts GET /api/access_request/approved only. This update was not sent.",
      },
    },
  };

  it("uses a verified Odoo visitor id when an older addition failed", () => {
    const decision = decideCardVisitorDependency({
      odooVisitorId: "63218",
      addition: notSent,
    });
    assert.equal(decision.action, "deliver");
    if (decision.action === "deliver") {
      assert.equal(decision.odooVisitorId, "63218");
    }
  });

  it("does not treat an unsent visitor addition as an Odoo rejection", () => {
    const decision = decideCardVisitorDependency({
      odooVisitorId: null,
      addition: notSent,
    });
    assert.equal(decision.action, "defer");
    if (decision.action === "defer") {
      assert.match(decision.message, /was not sent/);
      assert.equal(decision.message.includes("not accepted by Odoo"), false);
    }
  });

  it("keeps a sent Odoo rejection as a permanent card block", () => {
    const decision = decideCardVisitorDependency({
      odooVisitorId: null,
      addition: {
        status: "FAILED",
        retryable: false,
        errorSummary: "Visitor already exists",
        response: {
          statusCode: 409,
          body: { sent: true, accepted: false, error: "duplicate_external_ref" },
        },
      },
    });
    assert.equal(decision.action, "block");
    if (decision.action === "block") {
      assert.equal(
        decision.message,
        "Visitor addition was not accepted by Odoo. Resolve the conflict before continuing.",
      );
    }
  });

  it("does not replay a permanently failed card event", () => {
    assert.equal(
      decideOutboundDelivery(
        { status: "FAILED", attemptCount: 0, retryable: false, nextAttemptAt: null },
        now,
      ),
      "skip",
    );
  });
});

describe("checkout dependency", () => {
  it("allows acknowledged live check-in", () => {
    assert.equal(
      decideCheckoutDependency([
        {
          eventType: "CHECK_IN",
          status: "SUCCEEDED",
          mode: "LIVE",
          acknowledged: true,
          retryable: false,
        },
      ]),
      "ready",
    );
  });

  it("does not accept simulated check-in", () => {
    assert.equal(
      decideCheckoutDependency([
        {
          eventType: "CHECK_IN",
          status: "SUCCEEDED",
          mode: "SIMULATED",
          acknowledged: true,
          retryable: false,
        },
      ]),
      "reconcile",
    );
  });

  it("defers while live check-in is pending", () => {
    assert.equal(
      decideCheckoutDependency([
        {
          eventType: "CHECK_IN",
          status: "PENDING",
          mode: "LIVE",
          acknowledged: false,
          retryable: true,
        },
      ]),
      "defer",
    );
  });

  it("holds permanently failed check-in for reconciliation", () => {
    assert.equal(
      decideCheckoutDependency([
        {
          eventType: "CHECK_IN",
          status: "FAILED",
          mode: "LIVE",
          acknowledged: false,
          retryable: false,
        },
      ]),
      "reconcile",
    );
  });

  it("does not treat card issuance alone as confirmed check-in", () => {    assert.equal(
      decideCheckoutDependency([
        {
          eventType: "CARD_ISSUED",
          status: "SUCCEEDED",
          mode: "LIVE",
          acknowledged: true,
          retryable: false,
        },
      ]),
      "reconcile",
    );
  });

  it("requires reconciliation when no check-in history exists", () => {
    assert.equal(decideCheckoutDependency([]), "reconcile");
  });
});