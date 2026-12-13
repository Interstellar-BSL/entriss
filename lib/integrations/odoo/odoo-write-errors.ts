/**
 * Classification of Rack Centre Access Request API v2.0 write errors.
 * Codes match the vendor guide — do not invent undocumented codes.
 */

export type OdooWriteErrorClass = "retryable" | "permanent" | "reconcile";

const PERMANENT_CODES = new Set([
  "invalid_parameter",
  "invalid_json",
  "unknown_field",
  "missing_token",
  "invalid_token",
  "read_only_token",
  "not_found",
  "request_not_approved",
  "access_ended",
  "card_in_use",
  "no_card",
  "not_checked_in",
  "duplicate_external_ref",
  "rejected",
  "write_not_enabled",
  "token_not_configured",
]);

const RECONCILE_CODES = new Set([
  "card_in_use",
  "duplicate_external_ref",
  "request_not_approved",
  "access_ended",
  "no_card",
  "not_checked_in",
]);

export function classifyOdooWriteError(input: {
  status: number | null;
  code: string | null;
}): OdooWriteErrorClass {
  const code = input.code?.trim() || null;

  if (code && RECONCILE_CODES.has(code)) {
    return "reconcile";
  }
  if (code && PERMANENT_CODES.has(code)) {
    return "permanent";
  }

  if (input.status === 401 || input.status === 403 || input.status === 404) {
    return "permanent";
  }
  if (input.status === 400 || input.status === 409 || input.status === 422) {
    return code && RECONCILE_CODES.has(code) ? "reconcile" : "permanent";
  }
  if (input.status === 503 && (code === "token_not_configured" || code === "write_not_enabled")) {
    return "permanent";
  }

  if (
    input.status === 408 ||
    input.status === 429 ||
    input.status === 500 ||
    input.status === 502 ||
    input.status === 503 ||
    input.status === 504 ||
    input.status === null
  ) {
    return "retryable";
  }

  return "permanent";
}

export function isRetryableOdooWrite(status: number | null, code: string | null): boolean {
  return classifyOdooWriteError({ status, code }) === "retryable";
}
