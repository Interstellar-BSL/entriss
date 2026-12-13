import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { authorizeResilienceCron } from "@/lib/integrations/internal-cron-auth";

import {
  isOdooResilienceCronPath,
  isOrgContextExemptApiPath,
  isPublicApiPath,
  requiresOrganizationContext,
} from "./middleware-org-resolution";

function middlewareRequiresUserSession(pathname: string, method = "GET"): boolean {
  if (isOdooResilienceCronPath(pathname)) {
    return false;
  }
  if (isPublicApiPath(pathname, method)) {
    return false;
  }
  return true;
}

describe("isOdooResilienceCronPath", () => {
  it("matches the exact resilience worker path", () => {
    assert.equal(isOdooResilienceCronPath("/api/v1/internal/odoo/resilience"), true);
    assert.equal(isOdooResilienceCronPath("/api/v1/internal/odoo/resilience/"), true);
  });

  it("does not match other internal or Odoo APIs", () => {
    assert.equal(isOdooResilienceCronPath("/api/v1/internal/analytics-snapshots"), false);
    assert.equal(isOdooResilienceCronPath("/api/v1/internal/odoo/resilience/run"), false);
    assert.equal(isOdooResilienceCronPath("/api/v1/odoo/sync"), false);
    assert.equal(isOdooResilienceCronPath("/api/v1/odoo/connectivity"), false);
  });
});

describe("middleware session gate", () => {
  it("does not require a signed-in session for the Odoo resilience cron path", () => {
    assert.equal(
      middlewareRequiresUserSession("/api/v1/internal/odoo/resilience", "POST"),
      false,
    );
    assert.equal(
      middlewareRequiresUserSession("/api/v1/internal/odoo/resilience", "GET"),
      false,
    );
  });

  it("still requires a user session for other internal APIs", () => {
    assert.equal(
      middlewareRequiresUserSession("/api/v1/internal/analytics-snapshots", "POST"),
      true,
    );
  });

  it("still requires a user session for normal tenant APIs", () => {
    assert.equal(middlewareRequiresUserSession("/api/v1/visits", "GET"), true);
    assert.equal(middlewareRequiresUserSession("/api/v1/odoo/outbound", "PATCH"), true);
  });

  it("does not treat the cron path as a public unauthenticated API", () => {
    assert.equal(isPublicApiPath("/api/v1/internal/odoo/resilience", "POST"), false);
    assert.equal(isPublicApiPath("/api/v1/internal/odoo/resilience", "GET"), false);
  });

  it("does not exempt the cron path from org context for other routes", () => {
    assert.equal(
      isOrgContextExemptApiPath("/api/v1/internal/analytics-snapshots", "POST"),
      false,
    );
    assert.equal(requiresOrganizationContext("/api/v1/visits", "GET"), true);
  });
});

describe("cron Bearer still required at the handler", () => {
  it("accepts a valid ODOO_SYNC_CRON_SECRET Bearer token", () => {
    process.env.VERCEL = "1";
    process.env.ODOO_SYNC_CRON_SECRET = "sync-secret";
    delete process.env.CRON_SECRET;
    const result = authorizeResilienceCron(
      new Request("https://example.test/api/v1/internal/odoo/resilience", {
        method: "POST",
        headers: { authorization: "Bearer sync-secret" },
      }),
    );
    assert.equal(result.authorized, true);
  });

  it("rejects a missing token on Vercel", () => {
    process.env.VERCEL = "1";
    process.env.ODOO_SYNC_CRON_SECRET = "sync-secret";
    const result = authorizeResilienceCron(
      new Request("https://example.test/api/v1/internal/odoo/resilience", {
        method: "POST",
      }),
    );
    assert.equal(result.authorized, false);
    assert.equal(result.reason, "invalid_cron_secret");
  });

  it("rejects an invalid token", () => {
    process.env.VERCEL = "1";
    process.env.ODOO_SYNC_CRON_SECRET = "sync-secret";
    const result = authorizeResilienceCron(
      new Request("https://example.test/api/v1/internal/odoo/resilience", {
        method: "GET",
        headers: { authorization: "Bearer wrong" },
      }),
    );
    assert.equal(result.authorized, false);
  });
});
