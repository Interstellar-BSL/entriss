# Odoo API v2.0 — Check-In / Checkout Write-Back Validation

**Date:** 14 December 2026 (UTC)  
**Scope:** Controlled staging API write-back for visitor create → check-in → checkout  
**Script:** `npx tsx --env-file=.env scripts/odoo-v2-checkin-checkout-validate.ts`  
**Raw evidence:** [`_odoo-v2-checkin-checkout-raw.json`](./_odoo-v2-checkin-checkout-raw.json)

## Verdict

**API write-back succeeded against Odoo staging.**  
Entriss delivered real LIVE check-in and checkout through `deliverOutbound` for visitor **`63799`** on **`REQ0000057903`**. Odoo acknowledged both operations; read-back confirmed `checked_in` then `checked_out`. Idempotent retries returned `changed=false`. Acknowledgments were persisted on Entriss outbound rows.

**This is not a complete kiosk visitor-acceptance claim.** Prembly, HSE, photo, and full kiosk gates were not exercised. Organization outbound mode remained **SIMULATED**. Historical outbound events were not replayed. Credentials are not logged here.

---

## 1. Pre-flight

| Check | Result |
| --- | --- |
| Neon connectivity | **Yes** |
| Migrations | **Up to date** (schema current) |
| Staging host | `rack-centre-limited-staging-v17-43039015.dev.odoo.com` |
| Staging confirmed | **Yes** |
| Read configured | **Yes** |
| Write token configured | **Yes** (fingerprint `5c0c159ee450`) |
| Access request base path | `/api/access_request` |
| Current org outbound mode | **SIMULATED** |
| Org mode switched to LIVE | **No** |
| Pending retryable outbound events | **0** |
| Historical outbound replay | **No** |

---

## 2. Test visitor selection

Preferred request from prior write-token validation was inspected first and **not forced** after the access window ended.

| Field | Prior preferred | Controlled active used |
| --- | --- | --- |
| Reference | REQ0000057849 | **REQ0000057903** |
| Odoo visitor ID | 63798 | **63799** |
| external_ref | entriss-write-token-20261214 | **entriss-checkin-20261214** |
| Approval status | approved | **approved** |
| Access window (UTC) | 2026-11-14T20:20:00Z → 2026-12-14T18:53:00Z | 2026-11-17T08:15:00Z → 2026-12-17T20:00:00Z |
| Currently active | **No** (window ended) | **Yes** |
| Organization | — | Access Bank Plc |
| Visitor create | Prior (already existed) | **HTTP 201**, `changed=true` |

`external_ref` was set on Odoo create and persisted on the Entriss `OdooRequestVisitor` link **before** check-in/checkout writes.

---

## 3. Check-in write-back

| Step | Result |
| --- | --- |
| Path | `deliverOutbound(LIVE)` → `POST /visitors/{id}/check_in` |
| Kiosk journey | **Not exercised** |
| Timestamp sent | `2026-12-14T19:59:44+01:00` |
| HTTP | **200** |
| Accepted | **Yes** |
| `changed` | **true** |
| Odoo visitor id | **63799** |
| Read-back `check_in_status` | **`checked_in`** |
| Odoo `checked_in` | `2026-12-14T18:59:44` |
| Entriss outbound row | `cmxnn1mty0004ng250bgiykzc` — `CHECK_IN` / `SUCCEEDED` / `LIVE` |

Acknowledgment visitor snapshot (key fields): `check_in_status=checked_in`, `external_ref=entriss-checkin-20261214`, request `REQ0000057903` / state `approved`.

---

## 4. Checkout write-back

| Step | Result |
| --- | --- |
| Path | `deliverOutbound(LIVE)` → `POST /visitors/{id}/check_out` |
| Timestamp sent | `2026-12-14T20:00:44+01:00` |
| HTTP | **200** |
| Accepted | **Yes** |
| `changed` | **true** |
| Read-back `check_in_status` | **`checked_out`** |
| Odoo `checked_out` | `2026-12-14T19:00:44` |
| Card return invented | **No** |
| Entriss outbound row | `cmxnn1nxh0005ng255rwhmshv` — `CHECK_OUT` / `SUCCEEDED` / `LIVE` |

---

## 5. Idempotency

Repeated the same LIVE check-in and checkout with the **original** timestamps.

| Operation | Retry HTTP | `changed` | Duplicate visitor |
| --- | --- | --- | --- |
| Check-in | 200 | **false** | No (`external_ref` count = 1) |
| Checkout | 200 | **false** | No |

No duplicate check-in or checkout state transitions observed on retry.

---

## 6. Outbound queue (Entriss)

| Check | Result |
| --- | --- |
| Org mode before | SIMULATED |
| Org mode after | SIMULATED |
| Mode unchanged | **Yes** |
| Validation events | 2 (`CHECK_IN`, `CHECK_OUT`) |
| Status | Both **SUCCEEDED** |
| Mode on rows | **LIVE** (per-event delivery, not org-wide flip) |
| Correct visitor ID | **63799** |
| Correct timestamps | Check-in / checkout stamps as sent |
| Acknowledgments stored | **Yes** |
| Historical pending replay | **None** (pending count was 0; not drained) |

---

## 7. Automated validation

| Suite | Result |
| --- | --- |
| TypeScript `tsc --noEmit` | **Pass** |
| Odoo integration tests (`lib/integrations/odoo/*.test.ts`) | **Pass** |
| Outbound queue tests (`lib/rack-centre/odoo-outbound.test.ts`) | **Pass** |
| Access-window + visit check-in policy + kiosk unit tests | **Pass** (84 tests, 0 fail) |

---

## 8. Entriss reconciliation

| Artifact | Value |
| --- | --- |
| Request reference | REQ0000057903 |
| Odoo request id | 26782 |
| Odoo visitor id | 63799 |
| Stable external_ref | entriss-checkin-20261214 |
| Entriss visitor link id | cmxnn1ky30002ng25s6f63c4b |
| Check-in outbound id | cmxnn1mty0004ng250bgiykzc |
| Checkout outbound id | cmxnn1nxh0005ng255rwhmshv |
| Prior preferred request | REQ0000057849 / visitor 63798 — **not used** (window ended) |

---

## 9. Remaining issues / explicit non-claims

1. **Full kiosk acceptance not proven** — Prembly, HSE induction, photo capture, and access-window kiosk gates were not run for this visitor.
2. **Org outbound remains SIMULATED** — production-style drain of the org queue was not enabled; only controlled LIVE per-event delivery was used.
3. **Prior visitor 63798** was left alone after its access window ended; no forced check-in was attempted.
4. **Card issue / return** was not part of this contract test (`access_card.status` remained `none`).
5. Complete end-to-end visitor acceptance (kiosk → Entriss → Odoo) remains a **separate** validation once a controlled staging visitor can satisfy all mandatory gates.

---

## Goal status

| Capability | Proven |
| --- | --- |
| Visitor creation (staging write) | **Yes** (this run + prior write-token validation) |
| Check-in write-back + read-back | **Yes** |
| Checkout write-back + read-back | **Yes** |
| Idempotent create / check-in / checkout | **Yes** |
| Entriss outbound acknowledgment persistence | **Yes** |
| Complete kiosk visitor acceptance | **No** (not claimed) |
