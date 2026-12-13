import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  authorizeResilienceCron,
  resilienceCronAuthRequired,
} from "./internal-cron-auth";

const env = process.env;

afterEach(() => {
  process.env = { ...env };
});

describe("resilienceCronAuthRequired", () => {
  it("requires auth when Odoo write token is configured", () => {
    process.env.ODOO_WRITE_TOKEN = "write-test";
    process.env.ODOO_BASE_URL = "https://example.odoo.com";
    delete process.env.VERCEL;
    assert.equal(resilienceCronAuthRequired(), true);
  });

  it("requires auth on Vercel even without write token", () => {
    delete process.env.ODOO_WRITE_TOKEN;
    process.env.ODOO_BASE_URL = "https://example.odoo.com";
    process.env.ODOO_API_TOKEN = "read";
    process.env.VERCEL = "1";
    assert.equal(resilienceCronAuthRequired(), true);
  });
});

describe("authorizeResilienceCron", () => {
  it("rejects missing secret when auth is required", () => {
    process.env.VERCEL = "1";
    delete process.env.ODOO_WRITE_TOKEN;
    delete process.env.ODOO_SYNC_CRON_SECRET;
    delete process.env.CRON_SECRET;
    const result = authorizeResilienceCron(new Request("http://localhost"));
    assert.equal(result.authorized, false);
    assert.equal(result.reason, "missing_cron_secret");
  });

  it("accepts ODOO_SYNC_CRON_SECRET bearer", () => {
    process.env.VERCEL = "1";
    process.env.ODOO_SYNC_CRON_SECRET = "sync-secret";
    const result = authorizeResilienceCron(
      new Request("http://localhost", {
        headers: { authorization: "Bearer sync-secret" },
      }),
    );
    assert.equal(result.authorized, true);
  });

  it("accepts Vercel CRON_SECRET bearer", () => {
    process.env.VERCEL = "1";
    process.env.CRON_SECRET = "vercel-cron";
    const result = authorizeResilienceCron(
      new Request("http://localhost", {
        headers: { authorization: "Bearer vercel-cron" },
      }),
    );
    assert.equal(result.authorized, true);
  });
});