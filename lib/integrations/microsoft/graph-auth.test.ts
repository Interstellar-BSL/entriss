import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { describeGraphTokenFailure } from "./graph-auth";

describe("describeGraphTokenFailure", () => {
  it("keeps the Microsoft error code, AADSTS id, and correlation id", () => {
    const failure = describeGraphTokenFailure(
      400,
      JSON.stringify({
        error: "invalid_client",
        error_description:
          "AADSTS7000215: Invalid client secret provided. Ensure the secret being sent in the request is the client secret value, not the client secret ID, for a secret added to app '00000000-0000-4000-8000-000000000000'. Trace ID: abc Correlation ID: 11111111-2222-4333-8444-555555555555 Timestamp: 2026-12-12",
        error_codes: [7000215],
        correlation_id: "11111111-2222-4333-8444-555555555555",
      }),
    );

    assert.equal(failure.status, 400);
    assert.equal(failure.code, "invalid_client");
    assert.equal(failure.aadsts, "AADSTS7000215");
    assert.equal(failure.correlationId, "11111111-2222-4333-8444-555555555555");
    assert.match(failure.message, /AADSTS7000215/);
    assert.match(failure.message, /GRAPH_CLIENT_SECRET or AZURE_CLIENT_SECRET/);
    assert.match(failure.message, /11111111-2222-4333-8444-555555555555/);
    assert.doesNotMatch(failure.message, /Trace ID/);
    assert.equal(JSON.stringify(failure).includes("client_secret"), false);
  });

  it("does not treat an HTML failure as a token error", () => {
    const failure = describeGraphTokenFailure(400, "<html>bad gateway</html>");
    assert.match(failure.message, /did not return a token error/);
    assert.equal(failure.code, undefined);
    assert.equal(failure.aadsts, undefined);
  });

  it("names an expired secret", () => {
    const failure = describeGraphTokenFailure(
      400,
      JSON.stringify({
        error: "invalid_client",
        error_description: "AADSTS7000222: The provided client secret keys are expired.",
        correlation_id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      }),
    );
    assert.equal(failure.aadsts, "AADSTS7000222");
    assert.match(failure.message, /expired/);
  });
});
