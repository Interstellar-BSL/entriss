# Physical Device & Check-In Validation

**Date:** 12 Dec 2026 (updated — scanner performance + signature)  
**Scope:** Rack Centre POC — CECON QR, HID DigitalPersona 4500, access-window vs operating hours, kiosk status messages  
**Constraint:** No claim of physical hardware success without using the devices on the kiosk PC. Signature verification is never weakened.

---

## 1. Actual root causes

### A. Truncation at 10 characters (fixed earlier)

`WedgeCaptureField` and idle flush submitted at length ≥ 10 (`entriss.v1`), discarding the rest of the CECON stream. Notepad proved the device delivers the full token.

### B. Slow capture after the truncation fix

Over-long assemble (2.5s) / abandon (8s) timers and a 900ms idle path made scans feel laggy. Resolver also **retried permanent failures** (including `QR_INVALID_SIGNATURE`) up to 3× with 750ms delays (~2s extra).

### C. Empty diagnostics after a scan

Trailing **Enter** after a successful immediate submit (or incomplete Enter handling) republished diagnostics with an empty buffer (`terminator: enter`, length 0), overwriting the real attempt.

### D. Invalid QR signature (environment, not scanner corruption)

Local `.env` status (values not disclosed):

| Variable | Local status |
|----------|----------------|
| `QR_SIGNING_SECRET` | **MISSING** |
| `NEXTAUTH_SECRET` | SET (fallback used for QR HMAC) |
| `DATABASE_URL` | SET |
| `NEXTAUTH_URL` | SET (localhost) |
| `NEXT_PUBLIC_APP_URL` | MISSING |

Visit QRs are HMAC-signed with `QR_SIGNING_SECRET ?? NEXTAUTH_SECRET` (`lib/utils/crypto.ts` → `lib/server/qr/qr-token-codec.ts`).

A QR issued on **deployed Vercel** is signed with that host’s secret. Localhost verifies with a **different** secret (local `NEXTAUTH_SECRET`, no `QR_SIGNING_SECRET`). Verification correctly throws `QR_INVALID_SIGNATURE`.

This is **not** solved by disabling verification. Supported options:

1. **Preferred:** Test CECON against the **same environment that issued the QR** (deployed kiosk URL).
2. Regenerate the arrival QR on localhost (same DB + local signing secret).
3. Manually align `QR_SIGNING_SECRET` across environments only when intentional (never auto-copy production secrets into chat/logs).

Also confirm `DATABASE_URL` points at the same org/visit data you expect; signature failure happens **before** visit lookup.

---

## 2. Changes implemented

| Area | Change |
|------|--------|
| Capture timing | Submit **immediately** when `bufferLooksComplete`; assemble gap 750ms; abandon 2.5s; idle debounce 80ms |
| Dedup | Same token fingerprint suppressed for 2s |
| Trailing Enter | Ignored on empty buffer (does not wipe diagnostics) |
| Incomplete | Snapshot retained in diagnostics (length/bursts/terminator) |
| Resolver | Distinct visitor errors; **no retry** on signature/malformed/expired/revoked/tenant/not-found |
| Capture field | Still focus-only; no length-based flush |

Files: `lib/kiosk/qr-wedge.ts`, `keyboard-wedge.adapter.ts`, `resolve-qr-with-retry.ts`, `qr-resolve-errors.ts`, `qr-scan-flow.tsx`, tests, this document.

---

## 3. Scanner performance improvements

- Completeness-first submission (no fixed multi-second wait after a full token).
- Mid-token CECON pauses still join within 750ms.
- Permanent QR errors fail fast (no 3× retry tax).
- Find My Visit unchanged.

---

## 4. Signature verification findings

- Algorithm: HMAC-SHA256 over base64url body; token shape `entriss.v1.<body>.<signature>`.
- Verification remains mandatory in `decodeVisitQrToken` / `verifyVisitQR`.
- Unit tests cover valid signature, invalid signature, and different secrets.
- Scanner sanitization only strips control chars / extracts embedded tokens — it does not alter HMAC material when the full token is captured.

---

## 5. Environment configuration findings

- Localhost lacks `QR_SIGNING_SECRET` → falls back to `NEXTAUTH_SECRET`.
- Deployed Rack Centre QRs will not verify locally unless secrets (and typically data) match.
- Recommendation: physical CECON acceptance on the **deployed** origin, or issue a fresh QR from the environment under test.

---

## 6. Tests passed

| Suite | Coverage |
|-------|----------|
| `lib/kiosk/qr-wedge.test.ts` | Enter/Tab/no-Enter, multi-burst + pause after 10, immediate complete, diagnostics snapshot, normalization |
| `lib/kiosk/qr-resolve-errors.test.ts` | Distinct errors + non-retryable set |
| `lib/server/qr/qr-token-codec.test.ts` | Valid / invalid / different secrets / trim |
| Typecheck | `npm run typecheck` |

---

## 7. Remaining physical tests

1. Hard-refresh localhost kiosk: scan should feel immediate; diagnostics must show non-zero length after attempts; trailing Enter must not zero them out.
2. Expect **Invalid QR signature** on localhost when using a **Vercel-issued** QR until secrets/environments align — that is correct security behavior.
3. Retest CECON on the **deployed** Rack Centre URL with a QR issued there → resolver should succeed.
4. Or regenerate arrival QR on localhost and scan locally.
5. DigitalPersona Code 28 / Lite Client / WebSDK still required for real enrollment.
6. Access-window vs office-hours fix remains as previously documented.

---

## 8. Fingerprint / access-window (unchanged summary)

- DP4500: Code 28 = driver missing; need HID driver + Lite Client/Workstation + WebSDK; never fake enrollment.
- Rack Centre Odoo-linked visits skip branch office hours; approved access window still enforced.

---

## Goal check

A complete CECON scan of a QR **issued and verified in the same environment** should resolve almost immediately, with clear errors for incomplete scan, bad format, bad signature, expiry, revoke, wrong org, visit missing, or network — without weakening signature verification.
