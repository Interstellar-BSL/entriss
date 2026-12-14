# Odoo API v2.0 — Write Token Staging Validation

**Date:** 14 December 2026 (UTC)  
**Scope:** Controlled staging write credential proof (visitor add only)  
**Script:** `npx tsx --env-file=.env scripts/odoo-v2-write-token-validate.ts`  
**Raw evidence:** [`_odoo-v2-write-token-raw.json`](./_odoo-v2-write-token-raw.json)

## Verdict

**Staging write credential works.**  
`POST /api/access_request/{reference}/visitors` returned **HTTP 201** with Odoo visitor id **`63798`**. Idempotent repeat returned the **same** id with **no duplicate**.  

Outbound organization mode was **not** switched to LIVE. Historical events were **not** replayed. Check-in/checkout were **not** attempted. Bulk sync was **not** run. Credentials are **not** logged here.

---

## 1. Configuration

| Check | Result |
| --- | --- |
| Staging host | `rack-centre-limited-staging-v17-43039015.dev.odoo.com` |
| Staging confirmed | **Yes** (`dev.odoo.com` / staging) |
| Read configured | **Yes** |
| `ODOO_WRITE_TOKEN` present | **Yes** (length 43) |
| Write token ≠ read / legacy API token | **Yes** (distinct fingerprints) |
| Neon database reachable | **Yes** (`prisma migrate status`: schema up to date, 31 migrations) |
| Access request write base path | `/api/access_request` |
| Global outbound mode flipped to LIVE | **No** |
| Historical outbound replay | **No** |

Token values are omitted. Fingerprints in raw JSON are SHA-256 prefixes for correlation only.

---

## 2. Read access

| Probe | Result |
| --- | --- |
| `GET /api/access_request/approved?limit=1` | **HTTP 200** |
| Page `count` | 1 |
| Reported `total` | 22501 |
| Window collected for active selection (`2026-11-01` … `2027-01-31`) | 545 approved requests |
| Currently active windows | 41 |

---

## 3. Controlled test request

Selection rule: first approved request whose access window contains “now” (not assumed from the prior run).

| Field | Value |
| --- | --- |
| **Reference** | **REQ0000057849** |
| Odoo request id | 26731 |
| Organization | TDS Technologies |
| Approval status | approved |
| Window (UTC) | 2026-11-14T20:20:00Z → 2026-12-14T18:53:00Z |
| Currently active | **Yes** |
| Visitors before write | 2 |

Prior validation used REQ0000057848; that request was **not** reused blindly.

---

## 4. Entriss persistence before write

Stable `external_ref`: **`entriss-write-token-20261214`**

| Persist step | Result |
| --- | --- |
| Access request upsert in Rack Centre org | Created/updated |
| Designated visitor row | Created |
| `OdooRequestVisitor.externalRef` set before first write | **Yes** |
| `odooVisitorId` before write | `null` |

---

## 5. Controlled write

| Step | Result |
| --- | --- |
| Operation | `POST /api/access_request/REQ0000057849/visitors` |
| Payload visitor name | Entriss Write Token Visitor |
| `external_ref` | `entriss-write-token-20261214` |
| NIN / biometric | **Not sent** |
| **HTTP** | **201** |
| `changed` | `true` |
| **Odoo visitor id** | **`63798`** |
| Returned name | Entriss Write Token Visitor |
| Returned `external_ref` | `entriss-write-token-20261214` |
| Request reference | REQ0000057849 |

No `write_not_enabled`, `read_only_token`, `request_not_approved`, or `access_ended`.

---

## 6. Read-back

| Probe | Result |
| --- | --- |
| `GET` approved by reference | Visitor found |
| Odoo visitor id | **63798** |
| Name | Entriss Write Token Visitor |
| `external_ref` | `entriss-write-token-20261214` |
| Duplicate `external_ref` count | **1** |
| Visitors on request after write | **3** |
| Entriss `OdooRequestVisitor.odooVisitorId` updated | **63798** |

---

## 7. Idempotency

| Step | Result |
| --- | --- |
| Repeat add with same `external_ref` | **HTTP 200** |
| `changed` | `false` |
| Returned visitor id | **63798** (same) |
| Duplicate visitors for ref | **None** (`duplicateExternalRefCount: 1`) |

---

## 8. Remaining blockers

| Item | Status |
| --- | --- |
| Staging write for visitor add | **Cleared** for this credential |
| Check-in / checkout on staging | **Not validated** in this pass (intentionally skipped) |
| Card issue / Prembly | **Not in scope** |
| Global LIVE outbound queue | **Still not enabled** (by design for this test) |
| Production Odoo | **Not touched** |

Optional follow-up: controlled check-in/out against visitor `63798` on REQ0000057849, still without flipping org-wide LIVE mode or replaying history.

---

## 9. Tests

| Check | Result |
| --- | --- |
| `npm run typecheck` | **Pass** |
| Odoo unit tests (`odoo-mapper`, `odoo-client`, `odoo-persist`) | **Pass** |

---

## 10. Comparison to prior attempt (13 Dec 2026)

| | Prior | This run |
| --- | --- | --- |
| Write token vs read token | Same value | **Distinct** |
| Write HTTP | **503 `write_not_enabled`** | **201** |
| Odoo visitor id | None | **63798** |
| Neon DB | Quota exhausted | Reachable |
