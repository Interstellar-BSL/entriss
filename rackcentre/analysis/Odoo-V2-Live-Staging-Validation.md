# Odoo API v2.0 — Controlled Live Staging Validation

Date: 13 December 2026 (UTC)  
Scope: Rack Centre staging only  
Script: `npx tsx --env-file=.env scripts/odoo-v2-live-staging-validate.ts`  
Raw evidence: [`_odoo-v2-live-staging-raw.json`](./_odoo-v2-live-staging-raw.json)

## Verdict

**Read path against staging: proven.**  
**Write path against staging: blocked by Odoo (`write_not_enabled`).**  

Entriss did **not** fabricate successful synchronization. No bulk writes, cards, Prembly calls, or historical outbound replay were performed.

---

## 1. Host and credentials (secrets not shown)

| Check | Result |
| --- | --- |
| `ODOO_BASE_URL` host | `rack-centre-limited-staging-v17-43039015.dev.odoo.com` |
| Staging confirmed | **Yes** (`staging` / `dev.odoo.com`) |
| Read configured | Yes |
| Write token present | **Yes** (length 43) |
| Write token equals legacy `ODOO_API_TOKEN` | **Yes** (same value in local env) |
| Production Odoo touched | **No** |

---

## 2. Authenticated read access

| Probe | Result |
| --- | --- |
| `GET /api/access_request/approved?limit=1` | HTTP success |
| Page `count` | 1 |
| Reported `total` | 22501 |
| Collected window for selection (`date_from=2026-11-01` … `date_to=2027-01-31`) | 545 approved requests |

---

## 3. Active staging request selected

| Field | Value |
| --- | --- |
| Selection rule | First approved request whose access window contains “now” |
| Active candidates | 42 |
| **Reference** | **REQ0000057848** |
| Organization | FCMB |
| Window (UTC) | 2026-11-14T17:14:00Z → 2026-12-14T16:08:00Z |
| Currently active | **Yes** |
| Visitors already on request | 5 |

No unrelated visitors were altered (write never succeeded).

---

## 4. Pending outbound / LIVE mode (Entriss DB)

Neon PostgreSQL returned quota exceeded during this run:

> Your account or project has exceeded the quota.

| Check | Result |
| --- | --- |
| Inspect pending outbound before LIVE | **Unavailable** (DB quota) |
| Switch organization outbound mode to LIVE in DB | **Unavailable** (DB quota) |
| Historical simulated / pending replay | **Not performed** (script never drains the outbound queue) |

Write validation proceeded through the Entriss **`odoo-write-client`** with the configured write token (the LIVE delivery path used by outbound adapters).

---

## 5. Controlled write attempt (add visitor)

| Step | Result |
| --- | --- |
| Operation | `POST /api/access_request/{reference}/visitors` |
| Reference | REQ0000057848 |
| Stable `external_ref` | `entriss-live-20261213` |
| HTTP | **503** |
| Odoo `error` | **`write_not_enabled`** |
| Message | Writing through the API is not switched on for this server. Contact Rack Centre. |
| Retryable (Entriss classification) | No (permanent) |
| Visitor id returned | **None** |
| Duplicate created | **No** (nothing written) |

---

## 6. Visitor mapping / reconciliation

| Item | Result |
| --- | --- |
| Odoo visitor id | *Not obtained* |
| Entriss `OdooRequestVisitor` update | *Not performed* (no id; DB also unavailable) |
| Retrieve updated request after add | *Skipped* (add failed) |

---

## 7. Check-in / checkout / idempotency

| Step | Result |
| --- | --- |
| Controlled check-in | **Not executed** (blocked by `write_not_enabled`) |
| Odoo `checked_in` confirmation | N/A |
| Controlled checkout | **Not executed** |
| Odoo `checked_out` confirmation | N/A |
| Idempotent add / check-in / check-out repeats | **Not executed** |
| Card issue / return | **Not performed** (per scope) |

---

## 8. Acknowledgments and audit

| Source | Evidence |
| --- | --- |
| Odoo write acknowledgment | Error body only: `write_not_enabled` / 503 |
| Entriss outbound audit rows | Not created for this attempt (direct write-client probe; queue not used) |
| Raw JSON artifact | `_odoo-v2-live-staging-raw.json` |

---

## 9. Remaining issues

1. **Staging write switch-off** — Rack Centre must enable API writes on `rack-centre-limited-staging-v17-43039015.dev.odoo.com` for the write credential.  
2. **Dedicated write token** — Local `ODOO_WRITE_TOKEN` currently matches the legacy read token. After writes are enabled, prefer a distinct write token as in the v2.0 guide.  
3. **Neon DB quota** — Restore database capacity before inspecting pending outbound, flipping LIVE in `organization_settings`, or reconciling `OdooRequestVisitor` rows in Entriss.  
4. **Re-run this script** after (1)–(3) to complete add → reconcile → check-in → checkout → idempotency against REQ0000057848 (or another then-active request).

---

## 10. Goal status

| Goal | Status |
| --- | --- |
| Prove staging host + authenticated read | **Met** |
| Identify one currently active approved request | **Met** (REQ0000057848) |
| Prove real Entriss → Odoo write + check-in/out | **Blocked by staging `write_not_enabled`** |
| No fabricated success / no production mutation | **Held** |

When Rack Centre enables writes on staging, re-run:

```bash
npx tsx --env-file=.env scripts/odoo-v2-live-staging-validate.ts
```
