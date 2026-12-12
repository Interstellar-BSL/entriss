import assert from "node:assert/strict";
import test from "node:test";

import { createHidFingerprintBrowserClient } from "@/lib/devices/fingerprint/browser/hid-fingerprint-client";

test("capture requires explicit consent and does not invent success", async () => {
  const client = createHidFingerprintBrowserClient();
  const outcome = await client.captureSample({ consentConfirmed: false });
  assert.equal(outcome.ok, false);
  assert.equal(outcome.code, "consent_required");
  assert.equal(outcome.sampleRef, undefined);
});

test("initialize fails outside a browser document", async () => {
  const client = createHidFingerprintBrowserClient();
  const result = await client.initialize();
  assert.equal(result.ok, false);
  assert.match(result.message, /browser|document|SDK/i);
});
