import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { workerBackoffMs, WORKER_LOCK_HOLD_MS } from "./odoo-connectivity";

describe("resilience worker constants", () => {
  it("holds the lock long enough for a recovery cycle", () => {
    assert.ok(WORKER_LOCK_HOLD_MS >= 60_000);
  });

  it("uses exponential backoff for probe failures", () => {
    assert.ok(workerBackoffMs(0) < workerBackoffMs(2));
    assert.ok(workerBackoffMs(2) <= workerBackoffMs(10));
  });
});
