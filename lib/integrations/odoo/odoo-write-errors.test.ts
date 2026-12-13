import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { classifyOdooWriteError } from "./odoo-write-errors";

describe("classifyOdooWriteError", () => {
  it("marks documented validation conflicts as permanent or reconcile", () => {
    assert.equal(
      classifyOdooWriteError({ status: 409, code: "card_in_use" }),
      "reconcile",
    );
    assert.equal(
      classifyOdooWriteError({ status: 400, code: "unknown_field" }),
      "permanent",
    );
    assert.equal(
      classifyOdooWriteError({ status: 403, code: "read_only_token" }),
      "permanent",
    );
  });

  it("retries server and network class failures", () => {
    assert.equal(
      classifyOdooWriteError({ status: 500, code: "server_error" }),
      "retryable",
    );
    assert.equal(classifyOdooWriteError({ status: null, code: null }), "retryable");
  });

  it("treats write_not_enabled as permanent", () => {
    assert.equal(
      classifyOdooWriteError({ status: 503, code: "write_not_enabled" }),
      "permanent",
    );
  });
});
