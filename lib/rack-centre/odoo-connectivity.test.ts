import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ODOO_UNAVAILABLE_MESSAGE,
  connectivityHeadline,
  isConnectivityFailureResult,
  parseConnectivityState,
  workerBackoffMs,
} from "./odoo-connectivity";

describe("parseConnectivityState", () => {
  it("accepts known states", () => {
    assert.equal(parseConnectivityState("ONLINE"), "ONLINE");
    assert.equal(parseConnectivityState("UNAVAILABLE"), "UNAVAILABLE");
    assert.equal(parseConnectivityState("UNKNOWN"), "UNKNOWN");
  });

  it("falls back to UNKNOWN", () => {
    assert.equal(parseConnectivityState("nope"), "UNKNOWN");
    assert.equal(parseConnectivityState(null), "UNKNOWN");
  });
});

describe("workerBackoffMs", () => {
  it("grows then caps", () => {
    assert.equal(workerBackoffMs(0), 30_000);
    assert.equal(workerBackoffMs(1), 60_000);
    assert.equal(workerBackoffMs(4), 300_000);
    assert.equal(workerBackoffMs(99), 300_000);
  });
});

describe("connectivityHeadline", () => {
  it("shows the outage banner when Odoo is unavailable", () => {
    const headline = connectivityHeadline({
      state: "UNAVAILABLE",
      pendingOutbound: 2,
      lastRecoveryStatus: null,
      lastReachableAt: new Date("2026-12-13T10:00:00Z"),
      lastSuccessfulInboundAt: new Date("2026-12-13T10:00:00Z"),
    });
    assert.equal(headline.operatingOnCachedData, true);
    assert.equal(headline.indicator, "pending_outbound");
    assert.match(headline.detail, /last synchronized data/i);
    assert.match(headline.detail, /2 outbound/);
    assert.equal(headline.detail.includes(ODOO_UNAVAILABLE_MESSAGE), true);
  });

  it("reports synchronization resumed after recovery", () => {
    const headline = connectivityHeadline({
      state: "ONLINE",
      pendingOutbound: 0,
      lastRecoveryStatus: "SUCCEEDED",
      lastReachableAt: new Date(),
      lastSuccessfulInboundAt: new Date(),
    });
    assert.equal(headline.indicator, "synchronization_resumed");
    assert.equal(headline.operatingOnCachedData, false);
  });

  it("reports reconciliation failure separately", () => {
    const headline = connectivityHeadline({
      state: "ONLINE",
      pendingOutbound: 0,
      lastRecoveryStatus: "FAILED",
      lastReachableAt: new Date(),
      lastSuccessfulInboundAt: new Date(),
    });
    assert.equal(headline.indicator, "reconciliation_failed");
  });
});

describe("isConnectivityFailureResult", () => {
  it("treats network delivery errors as connectivity failures", () => {
    assert.equal(
      isConnectivityFailureResult({
        accepted: false,
        retryable: true,
        statusCode: 500,
        body: { error: "delivery_error" },
      }),
      true,
    );
  });

  it("does not treat permanent rejections as connectivity failures", () => {
    assert.equal(
      isConnectivityFailureResult({
        accepted: false,
        retryable: false,
        statusCode: 400,
        body: { error: "invalid_parameter" },
      }),
      false,
    );
  });
});
