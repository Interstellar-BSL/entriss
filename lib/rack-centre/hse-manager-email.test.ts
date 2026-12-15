import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildHseManagerCompletionEmail,
  hseManagerEmailIdempotencyKey,
} from "./hse-manager-message";

describe("HSE Manager completion email", () => {
  it("includes visitor, company, request, completion and expiry", () => {
    const email = buildHseManagerCompletionEmail({
      visitorName: "Ada Okonkwo",
      company: "Entriss POC",
      requestReference: "REQ0000057903",
      completedAt: "2026-12-14T19:00:00.000Z",
      expiresAt: "2027-12-14T19:00:00.000Z",
    });
    assert.match(email.subject, /REQ0000057903/);
    assert.match(email.text ?? "", /Ada Okonkwo/);
    assert.match(email.text ?? "", /Entriss POC/);
    assert.match(email.text ?? "", /REQ0000057903/);
    assert.match(email.text ?? "", /Induction completed/);
    assert.match(email.text ?? "", /Induction expires/);
    assert.match(email.html, /Ada Okonkwo/);
    assert.match(email.html, /Entriss POC/);
  });

  it("does not include NIN or biometric fields", () => {
    const email = buildHseManagerCompletionEmail({
      visitorName: "Ada Okonkwo",
      company: "Entriss POC",
      requestReference: "REQ0001",
      completedAt: "2026-12-14T19:00:00.000Z",
      expiresAt: "2027-12-14T19:00:00.000Z",
    });
    const blob = `${email.subject}\n${email.text}\n${email.html}`.toLowerCase();
    for (const forbidden of [
      " nin",
      "nin:",
      "national identity",
      "biometric",
      "fingerprint",
      "face template",
      "facial",
    ]) {
      assert.equal(blob.includes(forbidden), false, `unexpected: ${forbidden}`);
    }
  });

  it("keeps one idempotency key per completion and recipient", () => {
    assert.equal(
      hseManagerEmailIdempotencyKey("completion-1", "HSE@Example.com"),
      "hse-completed:completion-1:hse@example.com",
    );
  });
});
