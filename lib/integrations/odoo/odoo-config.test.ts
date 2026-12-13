import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  getOdooAccessRequestBasePath,
  getOdooReadToken,
  getOdooWriteToken,
  isOdooConfigured,
  isOdooWriteConfigured,
} from "./odoo-config";

const ORIGINAL = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL)) {
      delete process.env[key];
    }
  }
  Object.assign(process.env, ORIGINAL);
});

describe("odoo-config tokens", () => {
  it("prefers ODOO_READ_TOKEN and keeps ODOO_API_TOKEN as fallback", () => {
    process.env.ODOO_BASE_URL = "https://odoo.example";
    process.env.ODOO_API_TOKEN = "legacy-token";
    delete process.env.ODOO_READ_TOKEN;
    assert.equal(getOdooReadToken(), "legacy-token");
    assert.equal(isOdooConfigured(), true);

    process.env.ODOO_READ_TOKEN = "read-token";
    assert.equal(getOdooReadToken(), "read-token");
  });

  it("does not fall back write token to the read token", () => {
    process.env.ODOO_BASE_URL = "https://odoo.example";
    process.env.ODOO_READ_TOKEN = "read-token";
    process.env.ODOO_API_TOKEN = "legacy-token";
    delete process.env.ODOO_WRITE_TOKEN;
    assert.equal(getOdooWriteToken(), undefined);
    assert.equal(isOdooWriteConfigured(), false);
  });

  it("derives the write base path from the approved-list path", () => {
    process.env.ODOO_ACCESS_REQUESTS_PATH = "/api/access_request/approved";
    assert.equal(getOdooAccessRequestBasePath(), "/api/access_request");
  });
});
