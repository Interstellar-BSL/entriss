/** Shared visit QR format constants (safe for client + server). */

export const QR_TOKEN_VERSION = "v1";
export const QR_TOKEN_PREFIX = `entriss.${QR_TOKEN_VERSION}`;

/** Compact CECON-safe format: ev1.<visitId>.<sig10> */
export const QR_COMPACT_PREFIX = "ev1";
export const QR_COMPACT_SIG_LENGTH = 10;

/** Full HMAC-SHA256 digest as base64url (no padding). */
export const QR_CLASSIC_SIG_LENGTH = 43;
