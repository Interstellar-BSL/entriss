# P11 — Role-Based Views, Reporting and Audit Validation

**Date:** 14 December 2026 (UTC)  
**Organization:** `rack-centre`  
**POC:** Version 1.1 · SOW 2.1 · Scenario P11  
**Probe:** `npx tsx --env-file=.env scripts/p11-views-reporting-validate.ts`  
**Raw evidence:** [`_p11-views-reporting-raw.json`](./_p11-views-reporting-raw.json)

## Final P11 acceptance status

| Status | Meaning |
| --- | --- |
| **Implemented** | Role views, operational reports, RBAC hardening, HSE export, kiosk timing persistence path |
| **Unit tested** | Report helpers, RBAC navigation/routes, HSE, audit mapping, reception, kiosk timing (34 tests) |
| **Data probed** | Live Neon reads for people-on-site, pre-check-in rate, HSE register, audit sample, RBAC checks |
| **Browser tested** | Not fully re-walked in this session for every role UI |
| **Physically verified** | Not claimed (Guard House / reception desk hardware) |
| **Stakeholder acceptance** | **Pending** — do not treat P11 as fully accepted without demonstration |

No automatic deploy. No live Odoo mutations. No Prembly calls. No extra HSE emails.

---

## 1. Existing functionality

| Area | Already present |
| --- | --- |
| Guard House | Self Check-In kiosk (`/kiosk`): Scan → Confirm → Fingerprint → Check-In; visit register expected/onsite; photos, identity, HSE, devices on confirm/profile |
| Secure Reception | `/reception` queue: awaiting / expected / onsite; host, areas, devices, card/BioStar labels (BioStar sync separate from fingerprint enrollment) |
| HSE Manager | `/hse` register + Reports → Induction completions (P7 validated earlier) |
| Command Centre | `/` KPIs, access requests, activity feed, Odoo/integrations screens |
| Visit register / directory | Search, filters, CSV export |
| Audit | `/audit` operational log + analytics audit panels |
| Performance | SQL paging, narrow selects, photo hydrate limits, notification poll, Neon pool |

---

## 2. Gaps discovered

1. **People-on-site report** — onsite existed in Visits/Reception, but not a dedicated report with host + duration + CSV.
2. **Pre-check-in completion rate** — no explicit report with defined denominator.
3. **Average check-in time** — `[KIOSK_TIMING]` was client-only (console/memory); no persisted measurements or report (“No measured check-ins yet”).
4. **RBAC** — Settings nav/routes allowed `visitor:read` (Guard House / HSE could open admin Settings). `/audit` was not gated to `audit:read`.
5. **HSE export** — register lacked CSV export for authorized induction reports.

---

## 3. Fixes implemented

| Fix | Location |
| --- | --- |
| People-on-site API + CSV | `lib/rack-centre/operational-reports.service.ts`, `app/api/v1/rack-centre/reports/people-on-site` |
| Pre-check-in completion rate API | `.../reports/precheck-completion` (bounded invitation scan) |
| Average check-in time API | `.../reports/check-in-time` from `VisitEvent` `kiosk.timing` |
| Persist kiosk total duration | `POST /api/v1/rack-centre/kiosk-timing` + kiosk confirm after successful check-in |
| Operational reports UI | Reports & Analytics → **Operational reports** |
| Settings / audit RBAC | `lib/rbac/navigation.ts`, `lib/rack-centre/navigation.ts` |
| HSE CSV export | `GET /api/v1/hse?format=csv` + Export on HSE page |
| Unit tests | `operational-reports.test.ts`, `navigation.test.ts` |

---

## 4. Guard House validation

| Capability | Status |
| --- | --- |
| Expected visitors / search | **Implemented** (Visits + Reception expected) |
| Scan arrival QR / retrieve visitor | **Implemented** (kiosk journey preserved) |
| Photo / identity / HSE / devices | **Implemented** on confirm + profile |
| Incomplete pre-check-in indicators | **Implemented** (blockers / compliance) |
| Eligible check-in / onsite / outside window | **Implemented** (access-window + reception rules) |
| No admin Settings | **Fixed + unit tested** (`securityCanSettings: false`) |
| Browser / physical | Partial / pending stakeholder |

---

## 5. Reception validation

| Capability | Status |
| --- | --- |
| Checked-in / awaiting / host / areas / devices | **Implemented** |
| Access-card vs BioStar status separated | **Implemented** (UI labels; Kantech/HID **not** claimed live) |
| BioStar sync proven; fingerprint enrollment unavailable | Documented separately (existing architecture) |
| Checkout / card-return status | **Implemented** where recorded; do not invent card returns |

---

## 6. HSE Manager validation

P7 remains the email/induction proof. For P11:

| Capability | Probe result |
| --- | --- |
| Valid inductions | **6** (sample includes John Doe, Dev Leumas, Samuel Adebanji) |
| Expired filter | **0** currently (filter works; empty set honest) |
| Completion / expiry dates | Shown on register + report |
| Search / Valid–Expired filters | **Implemented** |
| Export | **CSV export added** |
| Duplicate HSE emails | Not triggered in this run |

---

## 7. Command Centre validation

| Capability | Status |
| --- | --- |
| Approved requests, expected, onsite KPIs | **Implemented** |
| Pre-check-in pending, activity, overrides, Odoo/integrations | **Implemented** (existing modules) |
| Operational reports access | **Added** under Reports & Analytics |
| Design preserved | No new dashboard widget clutter on Command Centre home |

---

## 8. People-on-site report

| Field | Evidence |
| --- | --- |
| Count | **1** checked-in (not checked out) from visit records |
| Sample | Dev Leumas · Rack Centre Ltd · Host Rack Centre Owner · Lagos · REQ0000058037 · duration from `checkedInAt` |
| Scope | Organization-scoped; status `CHECKED_IN` + `checkedOutAt` null |
| Export | CSV supported |
| Source | Entriss visit check-in/out — **not** Odoo sync status alone |

---

## 9. Pre-check-in completion report

**Formula:** Completed ÷ Eligible invited × 100  

**Denominator:** Latest non-revoked `PreCheckIn` per request visitor (date filter optional; newest 8,000 invitation rows scanned). Revoked excluded; one count per request visitor.

| Metric | Live value |
| --- | --- |
| Eligible invited | 8 |
| Completed | 5 |
| Incomplete | 3 |
| Rate | **62.5%** |

---

## 10. Average check-in time report

| Item | Status |
| --- | --- |
| Instrumentation | Existing `[KIOSK_TIMING]` stages reused |
| Persistence | New: successful kiosk check-in writes `VisitEvent` `kiosk.timing` (`qr_to_checkin_total`) |
| Report | Count / avg / median / min / max + segments (pre-registered / assisted / returning) |
| Current data | **No measured check-ins yet** (honest empty state until a post-fix kiosk check-in) |
| Excludes | Remote pre-check-in duration |

---

## 11. Audit coverage

Recent org audit actions include (among others):

- `HSE_COMPLETED` / `HSE_MANAGER_EMAIL_SENT`
- `FINGERPRINT_CAPTURE_COMPLETED` / `FAILED` (payload length discarded — not templates)
- `BIOSTAR_USER_UPSERTED` / `BIOSTAR_VISITOR_SYNCHRONIZED`
- Check-in/out and invitation actions via existing writers

Metadata keys reviewed in sample: visitor/request refs, outcomes, BioStar ids — **no NIN, fingerprint samples, tokens, or passwords** in the sample.

Audit log is append-only in schema; ordinary ops UIs do not expose edit/delete.

---

## 12. RBAC test results

Probe + unit tests:

| Role | Kiosk | Settings | HSE | Audit |
| --- | --- | --- | --- | --- |
| Security (Guard House) | Allow | **Deny** | Allow (visitor read) | Deny |
| HSE Manager | Deny | **Deny** | Allow | Allow |
| Admin / Command Centre | Allow (if granted check-in) | Allow | Allow | Allow |

Hiding Settings in nav is backed by `ROUTE_PERMISSION_RULES` (`user:manage` or `branch:manage`). Server settings **PATCH** already required `user:manage`.

---

## 13. Performance findings

- People-on-site: count + capped list (≤500), narrow selects, no photo blobs.
- Pre-check-in rate: invitation-table scan capped at 8,000 (avoids Neon nested parameter blow-ups).
- Check-in time: last 500 timing events.
- Existing visit register scan cap and photo hydrate limits preserved.

---

## 14. Remaining limitations

1. Average check-in time needs at least one successful kiosk check-in **after** timing persistence shipped.
2. Full browser UAT per role and physical Guard House walkthrough still pending.
3. Kantech / HID card provisioning not proven — reception must not claim those systems live.
4. Fingerprint **enrollment** still unavailable; BioStar user sync remains the proven path.
5. HSE Manager mailbox remains `.local` for automatic Graph routing (P7 used authorized test recipient).
6. Pre-check rate uses a bounded invitation window; extremely old invitations outside the 8,000 newest rows are not included.

---

## 15. Tests run

| Suite | Result |
| --- | --- |
| `tsc --noEmit` | Pass |
| Operational report helpers | Pass |
| RBAC navigation/routes | Pass |
| HSE / returning visitor / reception / audit mapping / kiosk timing | Pass (**34** tests) |
| P11 data probe script | Pass |

---

## Distinction summary

| Claim | Level |
| --- | --- |
| Role views exist and are wired | **Implemented** |
| People-on-site + pre-check rate accurate against Neon | **Data probed** |
| Average check-in time report | **Implemented**; measurements **pending** first timed check-in |
| RBAC Settings/Audit hardening | **Unit tested** + probed |
| Full P11 stakeholder acceptance | **Pending** |
