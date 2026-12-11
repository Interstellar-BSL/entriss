import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { deliverOutbound } from "./odoo-outbound-adapter";
import {
  LIVE_OUTBOUND_MESSAGE,
  OUTBOUND_MAX_ATTEMPTS,
  applyDeliveryResult,
  checkInKey,
  decideOutboundDelivery,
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

  it("does not retry a contract rejection", () => {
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

  it("rejects live delivery because the API has no write method", async () => {
    const result = await deliverOutbound(
      "LIVE",
      { event: "check_out", reference: "REQ0000057996" },
      now,
    );
    assert.equal(result.accepted, false);
    assert.equal(result.retryable, false);
    assert.equal(result.statusCode, 405);
    assert.equal(result.body.message, LIVE_OUTBOUND_MESSAGE);
    assert.equal(result.body.sent, false);
  });
});

describe("idempotency keys", () => {
  it("keeps one key per business event", () => {
    assert.equal(visitorAddedKey("link-1"), "visitor-added:link-1");
    assert.equal(checkInKey("visit-1"), "check-in:visit-1");
    assert.notEqual(checkInKey("visit-1"), "check-out:visit-1");
  });
});
