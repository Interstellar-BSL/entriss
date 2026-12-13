import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import {
  createBioStarFetch,
  isUsingInsecureBioStarTls,
  resetBioStarHttpAgents,
} from "./biostar-http";

const PREV = {
  BIOSTAR_TLS_INSECURE: process.env.BIOSTAR_TLS_INSECURE,
  NODE_TLS_REJECT_UNAUTHORIZED: process.env.NODE_TLS_REJECT_UNAUTHORIZED,
};

describe("biostar-http transport", () => {
  beforeEach(() => {
    resetBioStarHttpAgents();
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  });

  afterEach(() => {
    resetBioStarHttpAgents();
    if (PREV.BIOSTAR_TLS_INSECURE === undefined) {
      delete process.env.BIOSTAR_TLS_INSECURE;
    } else {
      process.env.BIOSTAR_TLS_INSECURE = PREV.BIOSTAR_TLS_INSECURE;
    }
    if (PREV.NODE_TLS_REJECT_UNAUTHORIZED === undefined) {
      delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    } else {
      process.env.NODE_TLS_REJECT_UNAUTHORIZED = PREV.NODE_TLS_REJECT_UNAUTHORIZED;
    }
  });

  it("does not enable insecure TLS when BIOSTAR_TLS_INSECURE is unset", () => {
    delete process.env.BIOSTAR_TLS_INSECURE;
    assert.equal(isUsingInsecureBioStarTls(), false);
    const fetchImpl = createBioStarFetch();
    assert.equal(typeof fetchImpl, "function");
    assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED, undefined);
  });

  it("scopes insecure TLS to the undici dispatcher without mutating process TLS", () => {
    process.env.BIOSTAR_TLS_INSECURE = "true";
    assert.equal(isUsingInsecureBioStarTls(), true);
    const fetchImpl = createBioStarFetch();
    assert.equal(typeof fetchImpl, "function");
    assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED, undefined);
  });

  it("uses validating transport when BIOSTAR_TLS_INSECURE=false", () => {
    process.env.BIOSTAR_TLS_INSECURE = "false";
    assert.equal(isUsingInsecureBioStarTls(), false);
    createBioStarFetch();
    assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED, undefined);
  });
});
