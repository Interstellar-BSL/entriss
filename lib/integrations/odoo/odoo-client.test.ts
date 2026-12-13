import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createOdooClient } from "./odoo-client";
import { OdooApiError } from "./odoo-errors";

const config = {
  baseUrl: "https://odoo.example",
  apiToken: "secret-token",
  accessRequestsPath: "/api/access_request/approved",
  pageSize: 1,
};

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), { status, headers });
}

function row(id: number) {
  return {
    id,
    reference: `REQ${String(id).padStart(10, "0")}`,
    state: "approved",
    visitors: [],
    areas_accessed: [],
  };
}

describe("createOdooClient", () => {
  it("calls the approved endpoint with a bearer token, limit, and offset", async () => {
    const urls: string[] = [];
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async (input, init) => {
        urls.push(String(input));
        assert.equal(
          new Headers(init?.headers).get("authorization"),
          "Bearer secret-token",
        );
        return jsonResponse({
          count: 0,
          total: 0,
          limit: 1,
          offset: 0,
          results: [],
        });
      },
    });

    await client.listApprovedAccessRequests();
    const url = new URL(urls[0]);
    assert.equal(url.pathname, "/api/access_request/approved");
    assert.equal(url.searchParams.get("limit"), "1");
    assert.equal(url.searchParams.get("offset"), "0");
    assert.equal(url.searchParams.get("status"), null);
    assert.equal(url.searchParams.get("page"), null);
    assert.equal(url.searchParams.get("reference"), null);
  });

  it("pages with offset until total is reached and de-duplicates by reference", async () => {
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async (input) => {
        const offset = Number(new URL(String(input)).searchParams.get("offset"));
        const id = offset === 0 ? 1 : 2;
        return jsonResponse({
          count: 1,
          total: 3,
          limit: 1,
          offset,
          results: [row(id)],
        });
      },
    });

    const rows = await client.listAllApprovedAccessRequests();
    assert.deepEqual(
      rows.map((request) => request.reference),
      ["REQ0000000001", "REQ0000000002"],
    );
  });

  it("looks up a reference with ref and does not guess a different row", async () => {
    let ref: string | null = null;
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async (input) => {
        const url = new URL(String(input));
        ref = url.searchParams.get("ref");
        assert.equal(url.searchParams.get("status"), null);
        return jsonResponse({
          count: 1,
          total: 1,
          limit: 1,
          offset: 0,
          results: [row(5)],
        });
      },
    });

    const found = await client.getAccessRequestByReference("REQ0000000005");
    assert.equal(ref, "REQ0000000005");
    assert.equal(found?.id, "5");

    const missed = await client.getAccessRequestByReference("req0000000005");
    assert.equal(missed, null);
  });

  it("sends updated_since for incremental sync", async () => {
    let query = "";
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async (input) => {
        query = new URL(String(input)).search;
        return jsonResponse({
          count: 0,
          total: 0,
          limit: 1,
          offset: 0,
          results: [],
        });
      },
    });

    await client.listApprovedAccessRequests({
      updatedSince: "2026-12-11T08:00:00Z",
    });
    const params = new URLSearchParams(query);
    assert.equal(params.get("updated_since"), "2026-12-11T08:00:00Z");
  });

  it("sends a UTC date range and a Lagos day as that UTC window", async () => {
    const queries: string[] = [];
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async (input) => {
        queries.push(new URL(String(input)).search);
        return jsonResponse({
          count: 0,
          total: 0,
          limit: 1,
          offset: 0,
          results: [],
        });
      },
    });

    await client.listAccessRequestsByDateRange("2026-11-01", "2026-11-30");
    const range = new URLSearchParams(queries[0]);
    assert.equal(range.get("date_from"), "2026-11-01");
    assert.equal(range.get("date_to"), "2026-11-30");

    await client.listAccessRequestsForLagosDay("2026-11-24");
    const lagos = new URLSearchParams(queries[1]);
    assert.equal(lagos.get("date_from"), "2026-11-23 23:00:00");
    assert.equal(lagos.get("date_to"), "2026-11-24 22:59:59");
  });

  it("retries a server error and then reads the page", async () => {
    let calls = 0;
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return jsonResponse(
            { error: "server_error", message: "temporary" },
            500,
          );
        }
        return jsonResponse({
          count: 1,
          total: 1,
          limit: 1,
          offset: 0,
          results: [row(8)],
        });
      },
    });

    const page = await client.listApprovedAccessRequests();
    assert.equal(calls, 2);
    assert.equal(page.requests[0]?.id, "8");
    assert.equal(page.count, 1);
  });

  it("does not retry an invalid token or a missing token parameter", async () => {
    let calls = 0;
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse(
          { error: "token_not_configured", message: "Token is not set" },
          503,
        );
      },
    });

    await assert.rejects(
      () => client.listApprovedAccessRequests(),
      (error: unknown) =>
        error instanceof OdooApiError &&
        error.retryable === false &&
        error.code === "token_not_configured",
    );
    assert.equal(calls, 1);
  });

  it("does not retry a 401 and rejects a page that is not the envelope", async () => {
    let calls = 0;
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse(
          { error: "invalid_token", message: "Invalid access token" },
          401,
        );
      },
    });

    await assert.rejects(
      () => client.listApprovedAccessRequests(),
      (error: unknown) => error instanceof OdooApiError && error.status === 401,
    );
    assert.equal(calls, 1);

    const envelope = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async () => jsonResponse([row(1)]),
    });
    await assert.rejects(
      () => envelope.listApprovedAccessRequests(),
      (error: unknown) =>
        error instanceof OdooApiError && error.code === "INVALID_ENVELOPE",
    );
  });

  it("does not call Odoo when a date filter is unreadable", async () => {
    let calls = 0;
    const client = createOdooClient({
      config,
      sleep: async () => undefined,
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse({ results: [] });
      },
    });

    await assert.rejects(
      () => client.listAccessRequestsByDateRange("foo", "2026-11-30"),
      (error: unknown) =>
        error instanceof OdooApiError && error.code === "INVALID_DATE",
    );
    assert.equal(calls, 0);
  });
});
