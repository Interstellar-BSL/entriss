import assert from "node:assert/strict";
import test from "node:test";

import {
  resolveKioskBlocker,
  statusClassForTone,
} from "@/lib/kiosk/kiosk-blocker-messages";

test("maps access-window and compliance blockers to clear titles", () => {
  assert.equal(
    resolveKioskBlocker("ACCESS_WINDOW_EXPIRED").title,
    "Outside approved access window",
  );
  assert.equal(
    resolveKioskBlocker("IDENTITY_REQUIRED").title,
    "Identity verification required",
  );
  assert.equal(resolveKioskBlocker("HSE_REQUIRED").title, "HSE induction required");
  assert.equal(resolveKioskBlocker("QR_SCAN_FAILED").title, "QR scan failed");
  assert.equal(
    resolveKioskBlocker("ALREADY_CHECKED_IN").title,
    "Visitor already checked in",
  );
  assert.equal(
    resolveKioskBlocker("ALREADY_CHECKED_OUT").title,
    "Visitor already checked out",
  );
  assert.equal(
    resolveKioskBlocker("FINGERPRINT_UNAVAILABLE").title,
    "Fingerprint reader unavailable",
  );
});

test("prefers known labels over a generic failure", () => {
  const blocker = resolveKioskBlocker("OUTSIDE_VISIT_HOURS", "custom hours text");
  assert.equal(blocker.title, "Outside operating hours");
  assert.equal(blocker.message, "custom hours text");
  assert.equal(statusClassForTone(blocker.tone), "status warning");
});
