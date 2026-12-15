import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { mapPremblyOutcome } from "./identity";
import { verifyNinBasic } from "./prembly-nin-basic";

const NIN = "12345678901";
const PROVIDER_RECORD = {
  nin: NIN,
  photo: "data:image/jpeg;base64,abc",
  firstname: "Ada",
  surname: "Lovelace",
  birthdate: "01-01-1990",
  telephoneno: "08031234567",
  residence_address: "12 Example Street",
};

function fetchWith(body: unknown, status = 200): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;
}

describe("Prembly NIN Basic", () => {
  it("maps a successful response to verified and drops the provider record", async () => {
    let requestBody = "";
    const fetchImpl: typeof fetch = async (_input, init) => {
      requestBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          status: true,
          response_code: "00",
          message: `checked ${NIN}`,
          data: PROVIDER_RECORD,
          verification: { status: "VERIFIED", reference: "ref-verified" },
        }),
        { status: 200 },
      );
    };
    const result = await verifyNinBasic(NIN, { fetchImpl, apiKey: "test_sk_example" });
    const mapped = mapPremblyOutcome(result);
    const stored = JSON.stringify({
      status: mapped.status,
      provider: "Prembly",
      reference: mapped.reference,
      responseCode: mapped.responseCode,
    });

    assert.equal(mapped.status, "VERIFIED");
    assert.equal(mapped.responseCode, "00");
    assert.equal(mapped.reference, "ref-verified");
    assert.equal(result.sent, true);
    assert.equal(requestBody.includes(NIN), true);
    assert.equal(stored.includes(NIN), false);
    assert.equal(JSON.stringify(result).includes(NIN), false);
    // Verified names are temporarily available for identity matching.
assert.deepEqual(result.verifiedName, {
  firstName: "Ada",
  lastName: "Lovelace",
});

// Sensitive provider fields must not be retained.
assert.equal(JSON.stringify(result).includes("Example Street"), false);
    assert.equal(JSON.stringify(result).includes("08031234567"), false);
    assert.equal(JSON.stringify(result).includes("base64"), false);
    assert.equal("data" in result, false);
  });

  it("maps a failed Prembly verification to failed", async () => {
    const result = await verifyNinBasic(NIN, {
      apiKey: "test_sk_example",
      fetchImpl: fetchWith({
        status: false,
        response_code: "01",
        data: PROVIDER_RECORD,
        verification: { status: "NOT-VERIFIED", reference: "ref-failed" },
      }),
    });
    assert.equal(mapPremblyOutcome(result).status, "FAILED");
    assert.equal(JSON.stringify(result).includes(NIN), false);
  });

  it("rejects an invalid number before calling Prembly", async () => {
    let called = false;
    const fetchImpl: typeof fetch = async () => {
      called = true;
      return new Response("{}", { status: 200 });
    };
    const result = await verifyNinBasic("1234", { fetchImpl, apiKey: "test_sk_example" });
    assert.equal(called, false);
    assert.equal(result.sent, false);
    assert.equal(mapPremblyOutcome(result).status, "MANUAL_REVIEW");
  });

  it("maps a Prembly timeout to manual review", async () => {
    const fetchImpl: typeof fetch = async () => {
      const error = new Error("The operation was aborted due to timeout");
      error.name = "TimeoutError";
      throw error;
    };
    const result = await verifyNinBasic(NIN, { fetchImpl, apiKey: "test_sk_example" });
    assert.equal(result.transport, "timeout");
    assert.equal(result.sent, false);
    assert.equal(mapPremblyOutcome(result).status, "MANUAL_REVIEW");
    assert.equal(JSON.stringify(result).includes(NIN), false);
  });

  it("maps a Prembly API error to manual review", async () => {
    const result = await verifyNinBasic(NIN, {
      apiKey: "test_sk_example",
      fetchImpl: fetchWith({ response_code: "99", data: PROVIDER_RECORD }, 500),
    });
    assert.equal(result.transport, "outage");
    assert.equal(mapPremblyOutcome(result).status, "MANUAL_REVIEW");
    assert.equal(JSON.stringify(result).includes(NIN), false);
    assert.equal(JSON.stringify(result).includes("Example Street"), false);
  });

  it("does not call Prembly when the server key is missing", async () => {
    let called = false;
    const fetchImpl: typeof fetch = async () => {
      called = true;
      return new Response("{}", { status: 200 });
    };
    const previous = process.env.PREMBLY_API_KEY;
    delete process.env.PREMBLY_API_KEY;
    try {
      const result = await verifyNinBasic(NIN, { fetchImpl });
      assert.equal(called, false);
      assert.equal(result.sent, false);
    } finally {
      if (previous === undefined) {
        delete process.env.PREMBLY_API_KEY;
      } else {
        process.env.PREMBLY_API_KEY = previous;
      }
    }
  });
});
