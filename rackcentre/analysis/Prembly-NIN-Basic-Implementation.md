# Prembly NIN Basic implementation

The identity step calls Prembly NIN Basic on the server. NIN Level 2 is not used. The Prembly SDK is not used. The mock sample response has been removed.

The configured `PREMBLY_API_KEY` is a live secret key. A live call is billed and Prembly returns a real registry record. That record is read only long enough to decide the outcome, then discarded. This check was not sent to Prembly during validation. The tests use a stand-in HTTP client.

## Endpoint

`POST https://api.prembly.com/api/v1/verification/api/nin_basic/`

Reference: https://docs.prembly.com/api-reference/identity-verification/verify_nin_basic

Authentication is the `X-API-Key` header, set from `PREMBLY_API_KEY` on the server. The browser calls only `/api/v1/pre-check-in/{token}/identity`. The secret is not included in that response, in page code, or in client storage.

The request body is `{ "number": "<11 digits>" }`. Anything other than 11 digits is rejected before Prembly is called. A missing key or a public key is not sent.

## Status mapping

Prembly's `response_code` decides the outcome. HTTP 200 can still be a failure. The provider `data` object is not used.

| Result | Prembly signal | Stored status |
|---|---|---|
| Verified | `00`, or verification status `VERIFIED` | Verified |
| Failed | `01`, verification status `NOT-VERIFIED`, or `05` / HTTP 400 | Failed |
| Pending | Verification status `PENDING`, and the call was not a timeout or outage | Pending |
| Manual review | Timeout, HTTP 429 or 5xx, source unavailable (`02`), wallet codes `03` and `04`, unexpected code, or a body that cannot be read | Manual review |

Only Verified can receive a visit QR when "Require identity verification before a visit QR is issued" is on. Not started, Pending, Failed, and Manual review block issuance. The same rule is applied in the identity step and again when the QR is issued.

## What is stored

One identity row per visitor, updated in place:

- Verification status
- Provider `Prembly`
- Verification reference
- Verification date
- Prembly response code

The audit event uses the same four outcome fields: provider, status, reference, and response code.

## Security controls

- The NIN is collected in component state, sent once in the identity request, and cleared when the request finishes.
- The pre-check-in draft sanitizer drops `identityNumber`, so the number is not written to the saved draft.
- The identity table has no column for the number, photo, phone, address, or provider payload.
- The public identity response returns status, provider, reference, date, and a fixed message. It does not return the number or the Prembly `data` object.
- QR issuance stores an opaque visit token. The token payload is not given the NIN or the provider record.
- The Prembly call does not log the request body, the response body, or the error text. A timeout or network failure becomes Manual review without copying the error.
- Prembly's own `message` field is ignored, because it can repeat the number.

## Data minimization

Prembly NIN Basic can return the number, name, date of birth, photo, phone, and address. `readPremblyOutcome` reads `response_code`, `verification.status`, and `verification.reference` only. The `data` object is not copied into the result, the database row, or the audit metadata.

## Validation results

`npx tsx --test` on the identity, Prembly, and pre-check-in suites: 26 passed, 0 failed.

| Check | Result |
|---|---|
| Verified result | `00` with a full provider record becomes Verified. The stored outcome does not contain the number, name, photo, phone, or address. |
| Failed result | `01` becomes Failed. The provider record is not retained. |
| Invalid length | Four digits do not call Prembly. |
| Timeout | A timeout becomes Manual review. The number is not in the result. |
| API error | HTTP 500 becomes Manual review. The provider record is not retained. |
| Missing server key | Prembly is not called. |
| Draft | `identityNumber` is removed by the draft sanitizer. |
| Audit | Metadata keys are provider, status, reference, and response code. |
| QR gate | With the setting on, only Verified is allowed. Pending, Failed, and Manual review are blocked. |

Migration `20261211120000_identity_response_code` added `responseCode` to `identity_verifications`.
