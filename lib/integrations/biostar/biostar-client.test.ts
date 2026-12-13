import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { clearBioStarSessionCache, createBioStarClient } from "./biostar-client";

const PREV = {
  BIOSTAR_BASE_URL: process.env.BIOSTAR_BASE_URL,
  BIOSTAR_LOGIN_ID: process.env.BIOSTAR_LOGIN_ID,
  BIOSTAR_PASSWORD: process.env.BIOSTAR_PASSWORD,
  BIOSTAR_MODE: process.env.BIOSTAR_MODE,
  BIOSTAR_TLS_INSECURE: process.env.BIOSTAR_TLS_INSECURE,
};

describe("biostar-client", () => {
  beforeEach(() => {
    process.env.BIOSTAR_BASE_URL = "https://biostar.test";
    process.env.BIOSTAR_LOGIN_ID = "admin";
    process.env.BIOSTAR_PASSWORD = "secret";
    process.env.BIOSTAR_MODE = "live";
    process.env.BIOSTAR_TLS_INSECURE = "false";
    clearBioStarSessionCache();
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(PREV)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    clearBioStarSessionCache();
  });

  it("authenticates and stores bs-session-id from response headers", async () => {
    const calls: Array<{ url: string; headers?: HeadersInit }> = [];
    const fetchImpl = async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, headers: init?.headers });
      if (url.endsWith("/api/login")) {
        return new Response(
          JSON.stringify({ Response: { code: "1003", message: "Success" } }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "bs-session-id": "session-abc",
            },
          },
        );
      }
      if (url.includes("/api/users")) {
        const headers = new Headers(init?.headers);
        assert.equal(headers.get("bs-session-id"), "session-abc");
        return new Response(
          JSON.stringify({
            Response: { code: "0" },
            UserCollection: { rows: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    };

    const client = createBioStarClient({
      fetchImpl: fetchImpl as never,
      wait: async () => undefined,
    });
    const session = await client.authenticate();
    assert.equal(session.sessionId, "session-abc");
    const health = await client.healthCheck();
    assert.equal(health.ok, true);
    assert.equal(calls.length >= 2, true);
  });

  it("creates a user payload without fingerprint fields", async () => {
    const bodies: unknown[] = [];
    const fetchImpl = async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/login")) {
        return new Response(JSON.stringify({ Response: { code: "1003" } }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "bs-session-id": "session-xyz",
          },
        });
      }
      if (url.endsWith("/api/users") && init?.method === "POST") {
        bodies.push(JSON.parse(String(init.body)));
        return new Response(
          JSON.stringify({ Response: { code: "0" }, User: { user_id: "900000001" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/api/users/900000001")) {
        return new Response(
          JSON.stringify({
            Response: { code: "0" },
            User: {
              user_id: "900000001",
              name: "Ada Okafor",
              login_id: "entriss_visitor1",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("no", { status: 404 });
    };

    const client = createBioStarClient({
      fetchImpl: fetchImpl as never,
      wait: async () => undefined,
    });
    const user = await client.createUser({
      userId: "900000001",
      loginId: "entriss_visitor1",
      name: "Ada Okafor",
      startDatetime: "2026-12-13T08:00:00.00Z",
      expiryDatetime: "2026-12-13T17:00:00.00Z",
      userGroupId: 1,
    });
    assert.equal(user.userId, "900000001");
    const body = bodies[0] as { User: Record<string, unknown> };
    assert.equal(body.User.name, "Ada Okafor");
    assert.equal(body.User.login_id, "entriss_visitor1");
    assert.equal(body.User.fingerprint_templates, undefined);
    assert.equal(body.User.email, undefined);
  });
});
