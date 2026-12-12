import assert from "node:assert/strict";
import test from "node:test";

import { ApiError } from "@/lib/api/client";
import {
  formatQrVisitorError,
  mapIncompleteScanError,
  mapQrResolveError,
  NON_RETRYABLE_QR_CODES,
} from "@/lib/kiosk/qr-resolve-errors";

test("maps signature, expired, revoked, tenant, and visit-not-found distinctly", () => {
  assert.equal(
    mapQrResolveError(new ApiError("QR_INVALID_SIGNATURE", "bad", 401)).title,
    "Invalid QR signature",
  );
  assert.equal(mapQrResolveError(new ApiError("QR_EXPIRED", "gone", 410)).title, "Expired QR");
  assert.equal(mapQrResolveError(new ApiError("QR_REVOKED", "rev", 400)).title, "Revoked QR");
  assert.equal(
    mapQrResolveError(new ApiError("QR_TENANT_MISMATCH", "org", 403)).title,
    "Wrong organization",
  );
  assert.equal(
    mapQrResolveError(new ApiError("VISIT_NOT_FOUND", "missing", 404)).title,
    "Visit not found",
  );
  assert.equal(
    mapQrResolveError(new ApiError("QR_MALFORMED", "bad", 400)).title,
    "Invalid QR format",
  );
});

test("incomplete scan and network failures include recovery text", () => {
  const incomplete = formatQrVisitorError(mapIncompleteScanError());
  assert.match(incomplete.message, /Find My Visit/i);
  const network = formatQrVisitorError(mapQrResolveError(new TypeError("fetch failed")));
  assert.equal(network.title, "Network failure");
});

test("signature and malformed errors are non-retryable", () => {
  assert.equal(NON_RETRYABLE_QR_CODES.has("QR_INVALID_SIGNATURE"), true);
  assert.equal(NON_RETRYABLE_QR_CODES.has("QR_MALFORMED"), true);
  assert.equal(NON_RETRYABLE_QR_CODES.has("QR_EXPIRED"), true);
});
