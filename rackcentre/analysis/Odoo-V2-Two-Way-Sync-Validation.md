# Odoo API v2.0 — Two-Way Sync Validation

Date: 13 December 2026  
Scope: Rack Centre POC (`rack-centre` only)  
Contract: [`rackcentre/docs/Odoo-API-v2.md`](../docs/Odoo-API-v2.md)

## 1. API contract changes

v2.0 keeps `GET /api/access_request/approved` and adds:

- Filter: `updated_since`
- Fields: `updated_at`, `visitors[].id`, `visitors[].external_ref`
- Writes: add visitor, patch visitor details, card issue/return, check-in, check-out
- Separate read and write tokens

v1 documentation is preserved in `rackcentre/docs/Odoo-API.md`.

## 2. New endpoints implemented (client)

| Operation | Method / path | Entriss adapter |
|---|---|---|
| Incremental / full read | `GET .../approved` | Existing client + `updatedSince` |
| Add visitor | `POST /{reference}/visitors` | `odoo-write-client.addVisitor` |
| Update visitor | `PATCH /visitors/{id}` | `odoo-write-client.updateVisitor` |
| Issue card | `POST /visitors/{id}/card` | `odoo-write-client.issueCard` |
| Return card | `POST /visitors/{id}/card/return` | `odoo-write-client.returnCard` |
| Check-in | `POST /visitors/{id}/check_in` | `odoo-write-client.checkIn` |
| Check-out | `POST /visitors/{id}/check_out` | `odoo-write-client.checkOut` |

No undocumented endpoints were invented.

## 3. Authentication configuration

| Variable | Role |
|---|---|
| `ODOO_READ_TOKEN` | Inbound GET (falls back to legacy `ODOO_API_TOKEN`) |
| `ODOO_WRITE_TOKEN` | Outbound writes only — **no** fallback to read/legacy token |
| `ODOO_BASE_URL` | HTTPS host |

LIVE mode with a missing write token returns a clear `token_not_configured` / configuration failure. Simulated mode remains available and is labelled separately.

## 4. Visitor ID mapping

Persisted on `OdooRequestVisitor`:

- `odooVisitorId` ← `visitors[].id`
- `externalRef` ← `visitors[].external_ref` (local adds use the request-visitor id)
- `sourceUpdatedAt` ← visitor / request `updated_at`

Partner keys prefer `odoo:{id}` when present, with legacy hash-key reconciliation to avoid duplicate visitors.

## 5. Incremental inbound sync

- Watermark: `organization_settings.odooInboundWatermark`
- Overlap: 5 minutes before watermark
- Poll ceiling: once per minute (`odooLastInboundSyncAt`)
- Pagination + reference de-duplication retained
- Incomplete imports do not advance the watermark
- Absence from an incremental page is not treated as cancellation
- Locally added visitors are retained

## 6. Outbound queue changes

- Real LIVE delivery via write client
- SIMULATED retained and labelled **Simulated success**
- LIVE confirmed labelled **Live success**
- New event types: `VISITOR_UPDATED`, `CARD_ISSUED`, `CARD_RETURNED`
- Fields: `requestVisitorId`, `correlationId`, `odooAcknowledgment`
- Card issue skips redundant check-in; card return skips redundant check-out
- BioStar physical card assignment enqueues `CARD_ISSUED` when a card is newly assigned

## 7. Dependency ordering

For locally added visitors:

1. `VISITOR_ADDED` (stable `external_ref`)
2. Persist returned Odoo visitor id
3. Dependent `CHECK_IN` / `CHECK_OUT` / card events wait (deferred, attempts not burned)
4. Permanent addition failure blocks operational sync and surfaces to staff

## 8. Error handling

Documented codes classified as retryable / permanent / reconcile in `odoo-write-errors.ts`. Permanent validation failures are not retried indefinitely.

## 9. Unit test results

Executed 2026-12-13 (automated, no live Odoo writes):

| Suite | Result |
|---|---|
| `odoo-client.test.ts` | Pass (includes `updated_since`) |
| `odoo-config.test.ts` | Pass |
| `odoo-mapper.test.ts` | Pass (id / external_ref / updated_at) |
| `odoo-persist.test.ts` | Pass |
| `odoo-write-errors.test.ts` | Pass |
| `odoo-outbound.test.ts` | Pass (simulated, missing write token, live mock check-in, card_in_use) |

**45 / 45 tests passed** in the Odoo-focused run above.

## 10. Live staging validation results

**Pending — blocked.**

Observed environment:

- `ODOO_BASE_URL` points at Rack Centre staging
- A read-capable token is present (`ODOO_API_TOKEN` / optional `ODOO_READ_TOKEN`)
- **`ODOO_WRITE_TOKEN` is not configured**

Therefore:

- Live write mutations were **not** executed
- No production Odoo data was modified
- No bulk outbound replay was performed

When a staging write token is available, run a single controlled visitor journey against one approved staging request only.

## 11. Remaining blockers

1. Provide `ODOO_WRITE_TOKEN` for the staging database.
2. Confirm the environment is staging/test before enabling LIVE mode.
3. Apply migration `20261213170000_odoo_api_v2` to the target database.
4. Optionally set `ODOO_READ_TOKEN` explicitly (legacy token continues to work for reads).

## 12. End-to-end acceptance results

**Not claimed.** End-to-end Odoo write confirmation requires successful live acknowledgments for:

Approved request → import → invitation → pre-check-in → Prembly → HSE → QR → kiosk → HID/BioStar → Entriss check-in → **Odoo check-in confirmed** → reception → checkout → **Odoo checkout confirmed**

Those live confirmations remain pending until section 10 is unblocked.

## UI / audit notes

Integrations outbound panel now distinguishes:

- Last outbound / last live success
- Live confirmed vs simulated counts
- Pending / retrying / failed
- Per-event attempts, HTTP status, acknowledgment flag, correlation id

Tokens and Authorization headers are not exposed in UI or audit metadata.
