# P7 — HSE Manager Notification Validation

**Date:** 14 December 2026 (UTC)  
**Scope:** Rack Centre POC only — automatic HSE Manager notice after induction completion  
**Script:** `npx tsx --env-file=.env scripts/p7-hse-notification-validate.ts`  
**Raw evidence:** [`_p7-hse-notification-raw.json`](./_p7-hse-notification-raw.json)

## Verdict

**P7 email notification is implemented and proven on staging Graph.**  
Completing a site induction still writes the existing in-app notice, audit, and activity records. It now also sends a Microsoft Graph email to HSE Manager recipients (with delivery logging and idempotency). Controlled delivery to an authorized mailbox returned **HTTP 202**. Returning-visitor HSE reuse was preserved. The induction register shows visitor, completion date, expiry, and **Valid / Expired** status.

Standard Entriss organizations were not modified.

---

## 1. Existing implementation findings

| Capability | Before this task |
| --- | --- |
| HSE induction + completion tracking | **Present** (`syncPreCheckInHse`) |
| One-year validity | **Present** (`HSE_VALIDITY_DAYS = 365`) |
| Returning visitor reuse | **Present** (still-valid induction is not re-completed) |
| In-app `HSE_COMPLETED` notification | **Present** (HSE Manager / Security fallback) |
| Audit + visit activity on completion | **Present** |
| Microsoft Graph email infrastructure | **Present** (invitations / arrival QR) |
| **HSE Manager email on completion** | **Missing** (documented as P7 gap) |

Prior note: `rackcentre/analysis/HSE-Notification-Validation.md` validated **in-app** notices only (11 Dec 2026).  
Project status (`Latest-Project-Status-12-Dec-2026.md`) listed P7 as partially implemented for that reason.

---

## 2. Changes made

| Change | Detail |
| --- | --- |
| `lib/rack-centre/hse-manager-message.ts` | Pure Graph email builder (visitor, company, request, completed, expires). No NIN / biometrics. |
| `lib/rack-centre/hse-manager-email.ts` | Send via `deliverTransactionalEmail`, `EmailDeliveryLog` + `EmailFailureLog`, unique idempotency `hse-completed:{completionId}:{toEmail}`. |
| `lib/rack-centre/hse.service.ts` | After successful completion: in-app notify **and** HSE Manager email. Facts include company. |
| Register status label | Display status **Valid** (was “Completed”) when induction is still within validity; **Expired** unchanged. |
| Returning visitor | `hseCanReuse` accepts `Valid` (and legacy `Completed`). |
| Validation script | `scripts/p7-hse-notification-validate.ts` |

Email is sent **only after** a successful `COMPLETED` write. Failures are logged and do not roll back the induction.

---

## 3. Email delivery evidence

Controlled test recipient: **`adebanjisamuel6@gmail.com`** (prior successful Graph deliveries on this workspace; override via `HSE_NOTIFICATION_TEST_TO`).

| Field | Value |
| --- | --- |
| Visitor | John Doe |
| Company | MCEE |
| Access request | REQ0000000004 |
| Completion id | `cmxnoguyn0000co250qb9kwjd` |
| Completed | 2026-12-14T19:40:44.109Z |
| Expires | 2027-12-14T19:40:44.109Z |
| Graph result | **202 Accepted** |
| Delivery log | `cmxnoh2oi0007co25dm6nlj35` · type `HSE_MANAGER_COMPLETION` · status **sent** |
| Idempotent retry | Same idempotency key; **no second Graph send** |
| In-app notice | 1 row to HSE Manager user (includes company + dates) |

Subject pattern: `HSE induction completed · {reference}`  
Body fields: visitor, company, access request, induction completed, induction expires.

Workspace HSE account remains `hse@rackcentre.local` (not Graph-deliverable). Production routing emails active HSE Manager members with real addresses; `.local` addresses are skipped. `HSE_NOTIFICATION_TEST_TO` can append an authorized mailbox for POC proof.

---

## 4. Induction register validation

| Column / fact | Confirmed |
| --- | --- |
| Visitor | John Doe |
| Completion date | 2026-12-14T19:40:44.109Z |
| Expiry date | 2027-12-14T19:40:44.109Z |
| Status | **Valid** |
| Company / request | MCEE · REQ0000000004 |

UI: HSE Management → Induction register (`components/rack-centre/hse/hse-page.tsx`). Reports → Induction completions filters **Valid**.

---

## 5. Returning visitor behaviour

| Check | Result |
| --- | --- |
| `hseCanReuse("Valid")` | **true** |
| Second `syncPreCheckInHse` acknowledge on same visitor | Same completion id (no new completion) |
| No duplicate email on reuse path | Reuse returns early before notify |

---

## 6. Tests passed

| Suite | Result |
| --- | --- |
| TypeScript `tsc --noEmit` | **Pass** |
| `lib/rack-centre/hse.test.ts` | **Pass** |
| `lib/rack-centre/hse-manager-email.test.ts` | **Pass** |
| `lib/rack-centre/returning-visitor.test.ts` | **Pass** |
| `lib/rack-centre/visitor-compliance.test.ts` | **Pass** |
| Controlled Graph delivery script | **Pass** (202 + idempotent retry) |

---

## 7. Remaining blockers

1. **HSE Manager mailbox is `.local`** — automatic production email to `hse@rackcentre.local` is intentionally skipped until that account (or another HSE Manager member) has a real deliverable address. Set a real HSE Manager email or `HSE_NOTIFICATION_TEST_TO` for POC demos.
2. **Inbox human confirmation** — Graph accepted the message (202); open the test mailbox to confirm rendering if stakeholder sign-off requires a screenshot.
3. Standard Entriss orgs unchanged; feature remains behind Rack Centre completion path + existing email settings.

---

## Goal status

| Goal | Status |
| --- | --- |
| Auto-notify HSE Manager after induction | **Done** (in-app + Graph email) |
| Required fields without NIN/biometrics | **Done** |
| Duplicate prevention + delivery tracking | **Done** |
| Register Valid / Expired | **Done** |
| Returning visitor reuse preserved | **Done** |
| Controlled email proof | **Done** (Graph 202) |
