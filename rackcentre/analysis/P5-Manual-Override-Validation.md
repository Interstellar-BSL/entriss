# P5 — Manual Visitor Override Validation

**Date:** 15 December 2026  
**Organization:** rack-centre  
**Script:** `npx tsx --env-file=.env scripts/p5-manual-override-validate.ts`  
**Raw evidence:** [`_p5-manual-override-raw.json`](./_p5-manual-override-raw.json)

## Verdict

An authorized Command Centre-style add-visitor path creates a local override with mandatory reason, can perform an **explicitly authorized LIVE** Odoo visitor create without flipping org outbound mode, reconciles the Odoo visitor id, sends the Graph invitation **after** Odoo success, and supports idempotent retries on the same `external_ref`.

Physical kiosk acceptance is **not** claimed.

| Claim | Classification |
| --- | --- |
| Override reason mandatory + operator audited | **IMPLEMENTED** · **UNIT TESTED** · **LIVE API VERIFIED** |
| Approved + window gates | **IMPLEMENTED** · **UNIT TESTED** |
| LIVE Odoo visitor create (id `63800`) | **LIVE API VERIFIED** |
| Idempotent same `external_ref` | **LIVE API VERIFIED** |
| Invitation after Odoo ack (Graph 202) | **LIVE API VERIFIED** · inbox open **PENDING ACCEPTANCE** |
| Org outbound mode remains SIMULATED | **LIVE API VERIFIED** |
| Mobile pre-check-in / QR / Prembly | **IMPLEMENTED** (existing) · this run **not exercised** |
| Kiosk fingerprint journey | **NOT PHYSICALLY VERIFIED** |
| Odoo check-in acknowledgment | **LIVE API VERIFIED** (write-client check-in only) |
| Entriss visit checked-in via kiosk | **PENDING ACCEPTANCE** |

---

## 1. Existing implementation findings

| Area | Finding |
| --- | --- |
| UI | Access Request detail → **Add visitor** → Batch Registration (reason + confirm + review) |
| Service | `addVisitorToAccessRequest` (`batch-registration.service.ts`) |
| Permissions | `ACCESS_REQUEST_READ` + `VISITOR_CREATE`; LIVE sync also needs `INTEGRATION_SYNC` |
| Reason | Zod `reason` min 3 chars + `operatorConfirmed` |
| Audit | `VISITOR_ADDED` with reason, operator `actorId`, reference |
| Odoo | `publishVisitorAdded` → outbound queue / deliver |
| Invitation | `issuePreCheckInInvitation` + Microsoft Graph |

### Gaps fixed in this pass

1. **Approved-only gate** — reject non-approved `sourceStatus` (`BATCH_NOT_APPROVED`).
2. **Invitation after Odoo** — invite only after outbound `SUCCEEDED`; LIVE failures defer invitation and keep the local pending visitor.
3. **Authorized one-off LIVE** — `authorizeLiveOdooSync` + `ODOO_AUTHORIZED_LIVE_OPS` + write token; event mode frozen to `LIVE` without changing org settings.
4. **Historical SIMULATED safety** — delivery uses the event’s stored mode (SIMULATED history does not upgrade to LIVE).
5. **API/UI surface** — response includes `odooSync`; success screen shows Odoo failure / deferred invitation honestly.
6. **UI gate** — Add visitor disabled for Expired / Cancelled / Archived windows.

---

## 2. Controlled staging request

Selected by **currently active approved window** (not assumed from prior REQ0000057903 / REQ0000057849).

| Field | Value |
| --- | --- |
| Reference | **REQ0000058219** |
| Odoo request id | 27079 |
| Organization | Rack Centre Ltd |
| Window (UTC) | 2026-11-30T11:30:00Z → 2026-12-31T16:00:00Z |
| Currently active | **Yes** |
| Entriss visitor | P5 Override mxo8f86e |
| Test mailbox | `adebanjisamuel6+p5…@gmail.com` (authorized plus-alias) |

Org outbound mode before/after: **SIMULATED**. Pending LIVE replay risk: **0**.

---

## 3. Override audit evidence

| Field | Value |
| --- | --- |
| Audit id | `cmxo8fdfe0002x425z19bav9w` |
| Action | `VISITOR_ADDED` |
| Actor id | `cmq5fji92000co0v3i7d94nxs` |
| Operator email (lookup) | `superadmin@entriss.local` |
| Timestamp (UTC) | 2026-12-15T04:59:29.594Z |
| Reason | `P5 controlled staging override 20261215 — unplanned specialist support validation.` |
| Request | REQ0000058219 |
| Visit id | `bb2e28ae-c209-4cb2-b0aa-8cd18b91a0db` |

Also logged via outbound audits (`ODOO_OUTBOUND_*`) and Insights → Audit Logs mapping (`VISITOR_ADDED` / Odoo module).

**Never logged:** NIN, fingerprint samples, templates, tokens, passwords.

---

## 4. Odoo visitor synchronization

| Step | Result | Class |
| --- | --- | --- |
| LIVE `VISITOR_ADDED` outbound | `SUCCEEDED` / mode `LIVE` | **LIVE API VERIFIED** |
| Odoo visitor id | **63800** | **LIVE API VERIFIED** |
| Entriss reconcile (`odooVisitorId` + `externalRef`) | `externalRef` = requestVisitorId `410fbc60-…` | **LIVE API VERIFIED** |
| Idempotent repeat same `external_ref` | HTTP 200, same id `63800` | **LIVE API VERIFIED** |
| Duplicate email on other active request | Blocked (`BATCH_DUPLICATE`) before unique alias | **LIVE API VERIFIED** |

---

## 5. Invitation

| Step | Result | Class |
| --- | --- | --- |
| Timing | Sent **after** LIVE Odoo success | **IMPLEMENTED** |
| Graph | HTTP **202**, status `sent` | **LIVE API VERIFIED** |
| Subject | Complete pre-check-in for REQ0000058219 | **LIVE API VERIFIED** |
| Inbox open / link click | Not confirmed in this session | **PENDING ACCEPTANCE** |

---

## 6. Pre-check-in / kiosk / Entriss check-in

| Step | Result | Class |
| --- | --- | --- |
| Mobile pre-check-in | Existing flow unchanged; not run for this visitor | **IMPLEMENTED** · run **PENDING ACCEPTANCE** |
| Prembly | Not triggered (no billable call authorized) | — |
| Physical kiosk (scan → fingerprint → check-in) | Not performed | **NOT PHYSICALLY VERIFIED** |
| Odoo check-in write | HTTP 200, `checked_in`, visitor `63800` | **LIVE API VERIFIED** |
| Entriss visit status via kiosk policy | Not exercised in this run | **PENDING ACCEPTANCE** |

---

## 7. Failure / retry behaviour (covered by code + tests)

| Scenario | Behaviour |
| --- | --- |
| Not approved | `BATCH_NOT_APPROVED` |
| Window ended | `BATCH_WINDOW` |
| Missing reason / confirm | Zod validation |
| Unauthorized LIVE | `BATCH_LIVE_NOT_AUTHORIZED` / missing `INTEGRATION_SYNC` |
| LIVE not configured | `BATCH_LIVE_NOT_CONFIGURED` |
| Duplicate on request / active elsewhere | `BATCH_DUPLICATE` |
| LIVE Odoo reject | Local visitor kept; invitation deferred |
| Uncertain / retry | Stable `external_ref` = `requestVisitorId`; idempotent key `visitorAddedKey` |

---

## 8. Tests passed

| Suite | Result |
| --- | --- |
| `tsc --noEmit` | Pass |
| `batch-registration.test.ts` | Pass |
| `odoo-outbound.test.ts` | Pass |
| `audit-log.test.ts` | Pass |
| `invitation-email.test.ts` | Pass |
| `visit-checkin.policy.test.ts` | Pass |
| `navigation.test.ts` (RBAC) | Pass |
| P5 preflight script (no mutate) | Pass |
| P5 LIVE script | Pass (see raw JSON) |

---

## 9. Remaining blockers / acceptance

1. Open the Graph invitation and complete mobile pre-check-in + QR for visitor `39c54f8a-…` (**PENDING ACCEPTANCE**).
2. Physical kiosk + HID fingerprint for this visitor (**NOT PHYSICALLY VERIFIED**).
3. Prefer Entriss check-in path to also enqueue LIVE check-in outbound under the same authorized-live gate if org mode stays SIMULATED (today’s Odoo check-in proof used the write client directly after id reconcile).
4. Keep `ODOO_AUTHORIZED_LIVE_OPS` off except controlled staging runs.

---

## 10. How to re-run LIVE safely

```bash
# Preflight only
npx tsx --env-file=.env scripts/p5-manual-override-validate.ts

# Controlled LIVE (staging write + Graph to authorized mailbox)
ODOO_AUTHORIZED_LIVE_OPS=1 P5_RUN_LIVE=1 P5_TEST_EMAIL=you+p5@example.com \
  npx tsx --env-file=.env scripts/p5-manual-override-validate.ts
```

Do not flip organization `odooOutboundMode` to LIVE for this validation.
