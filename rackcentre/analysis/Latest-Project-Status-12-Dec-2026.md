# Rack Centre POC — Current State Report

**Date:** 12 December 2026  
**Branch:** `rackcentre-poc`  
**HEAD:** `c044f9d` (`feat(rack-centre): complete POC lifecycle and hardware integration`)  
**Remote alignment:** Local HEAD matches `origin/rackcentre-poc`  
**Inspection method:** Live codebase, Prisma schema/migrations, Git history, deployment workflow, and same-day analysis notes. Planning stubs (`POC-Requirements.md`, `P1-P11-Mapping.md`, `Gap-Analysis.md`) were **not** treated as authoritative because they contain purpose statements only.

**Rules observed for this report:** No application code changes, no migrations run, no env changes, no deploys, no secrets or visitor PII disclosed.

**Overall verdict:** The software visitor lifecycle for Rack Centre is largely implemented inside Entriss and is suitable for a **controlled POC only**. Hardware enrollment, access-control provisioning, offline resilience, true Odoo write-back, and production-grade directory performance remain incomplete or blocked. Live end-to-end demonstration of some paths (mailbox receipt, Prembly with a real NIN, physical QR acceptance, fingerprint enroll) is not fully evidenced on the deployed host.

---

## 1. Latest development updates

### 1.1 Branch vs `main`

| Item | Value |
| --- | --- |
| Commits on `rackcentre-poc` not in `main` | **9** |
| Commits on `main` not in `rackcentre-poc` | **0** (branch is ahead of `main`) |
| Merge-base | `ac95eb1` (2026-08-27 auth background fix) |
| Earliest Rack Centre foundation on this branch | `358f0c9` (9 Dec 2026) |

### 1.2 Recent commits (newest first)

| Date | SHA | Summary |
| --- | --- | --- |
| 12 Dec 2026 | `c044f9d` | POC lifecycle completion + device-independent hardware integration (QR wedge/camera adapters, DigitalPersona adapter that refuses fake success, device status/enroll/verify APIs, reception/visitor/visit UX, many unit tests, deployment-readiness analysis) |
| 12 Dec 2026 | `92dfe91` | POC workflows + UX refinements |
| 12 Dec 2026 | `60ea626` | POC workflows + mobile improvements |
| 11 Dec 2026 | `ac814df` | Fix post-login navigation (Vercel/login soft-refresh hang) |
| 11 Dec 2026 | `f6c06ac` | Restore audit + HSE modules missing from a prior deploy commit |
| 11 Dec 2026 | `1f6f1ea` | Deployment verification commit (later found incomplete; fixed by `f6c06ac`) |
| 11 Dec 2026 | `65f05b0` | Complete visitor lifecycle (invitations, pre-check-in, HSE, identity, QR, reception, checkout paths) |
| 9 Dec 2026 | `0c55472` | Odoo inbound client, mapper, persist, sync services |
| 9 Dec 2026 | `358f0c9` | Access-request foundation, Prisma Rack Centre models, RBAC permissions, feature gating |

Delta since foundation (`358f0c9` → `c044f9d`): **~458 files**, **~50k insertions**.

### 1.3 Features added recently (code evidence)

- Full Rack Centre navigation IA (Command Centre, Access Requests, Batch Registration, Visitors/Visits, Self Check-In, Reception, HSE, Check-Out, Reports, Audit, Integrations, Settings).
- Odoo inbound sync (manual) + outbound event queue (`SIMULATED` / `LIVE` modes).
- Invitations + Graph/SMTP transactional email path for pre-check-in links.
- Public remote pre-check-in wizard with identity (Prembly NIN Basic), HSE, QR issuance.
- Returning-visitor skip logic for identity/HSE reuse.
- Batch registration / registration exceptions.
- Kiosk QR (camera + keyboard-wedge adapters) and Find My Visit.
- Reception queue with compliance gates.
- Device abstraction layer for QR and fingerprint; Windows PnP probe.
- Audit log screens/APIs; HSE in-app manager notifications.
- Tenant isolation by organization slug `rack-centre` (not a customer-visible feature flag).

### 1.4 Bugs fixed recently (documented + code)

| Issue | Fix evidence |
| --- | --- |
| Post-login blank background / stuck on `/login` after successful auth | `ac814df`; login now `getSession()` then `router.replace(callbackUrl)` |
| Missing audit/HSE modules in deploy artifact (`git commit -am` skipped untracked files) | `f6c06ac` |
| Check-in API could bypass required identity | `assertIdentityForCheckIn` (Deployment-Readiness-Report, 12 Dec) |
| Prembly public endpoint lacked rate limit | 5 / 15 min per token+IP |
| Mobile menu button hidden below 760px; batch `<select>` empty on phones | Mobile-Experience-Validation + `60ea626` / UX commits |
| Access-request register burying open windows under newest imports | UX-Journey-Refinement ordering rules |

### 1.5 Committed vs uncommitted

| State | Items |
| --- | --- |
| Committed & pushed | All Rack Centre application work through `c044f9d` |
| Uncommitted (local only) | `entriss.rar` (archive), `package-lock.json` (untracked) — **not** part of the POC feature set |
| Working tree dirty for app code? | **No** (`git diff` empty against HEAD) |

### 1.6 Changes since earlier POC foundation

Compared with `358f0c9` / `0c55472` (access requests + Odoo read), the branch now includes the rest of the lifecycle: pre-check-in, Prembly, HSE, batch exceptions, outbound queue, kiosk/reception UX, audit/integrations screens, device adapters, and Figma-aligned UI. Earlier acceptance notes that claimed “invitation is link-only / no email” and “no Audit Log menu” are **superseded by later commits**; treat Dec 11 `POC-Acceptance-Test.md` as a historical run, not current code truth.

---

## 2. Current functional status

Legend used below:

- **Implemented (code + unit/local evidence)** — real services and UI exist; automated or documented local checks exist.
- **Implemented, not fully verified live** — code path exists; live mailbox / Prembly / hardware / deploy host proof incomplete.
- **Partial** — significant pieces missing or non-authoritative.
- **Simulated** — intentionally records success without talking to the external system, or UI forces non-connected.
- **Not implemented** — no real connector / no offline stack.
- **Blocked by external dependency** — code refuses success until vendor stack/API exists.

### 2.1 Feature matrix

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Rack Centre organization isolation | **Implemented** | `isRackCentrePocEnabled` resolves slug `rack-centre` only; `RACK_CENTRE_POC` is not a customer-togglable flag (`lib/rack-centre/flag.ts`, `tenant.test.ts`, Feature-Flag-Isolation.md) |
| Dashboard + mobile responsiveness | **Implemented, not fully verified on physical phones** | Command Centre + responsive shell; Mobile-Experience-Validation used **viewport emulation** only |
| Odoo inbound sync | **Implemented (manual)** | `GET` approved access requests; persist + visit projection; **no scheduled/cron poll** (`odoo-sync.service.ts` explicitly does not schedule) |
| Odoo outbound sync | **Simulated / blocked live** | Queue + adapter; `SIMULATED` accepts locally; `LIVE` returns contract message — API is **GET-only** (405 on writes) |
| Visitor invitations + email | **Implemented, deploy host unverified** | `invitation-email.ts` via Graph then SMTP; UX notes say deployed host previously lacked Graph/SMTP |
| Remote pre-check-in | **Implemented** | Public `/pre-check-in/[token]` + APIs; draft, identity, HSE, QR |
| Prembly NIN verification | **Implemented, live call not freely demoable** | Real Prembly NIN Basic mapping; NIN not stored; requires visitor-entered number + API key; rate-limited |
| HSE induction + notifications | **Implemented (in-app)** | Completions + validity; check-in assert; `HSE_COMPLETED` **in-app** notifications (not email) |
| Returning visitors | **Implemented** | `returning-visitor.ts` reuse/skip for verified identity + valid HSE; unit tests |
| Batch registration | **Implemented** | Local add + `RegistrationException`; outbound `VISITOR_ADDED` enqueue |
| QR generation + scanning | **Implemented (software); physical scan not signed off** | Signed QR after complete + identity gate; camera + keyboard-wedge adapters; CECON detected as HID keyboard on a Windows host; live invitation QR acceptance not signed off |
| Check-in / check-out | **Implemented** | Shared visit services; reception + kiosk; `/check-out` page exists (reuses visits page) |
| Fingerprint enrollment | **Partial / blocked** | APIs + store for opaque refs; DigitalPersona adapter **refuses** capture/enroll/verify without WebSDK/agent |
| HID DigitalPersona | **Partial / blocked** | Adapter + Windows probe; WBF driver ≠ enrollment stack; `@digitalpersona/devices` / Lite Client not installed |
| BioStar 2 | **Not implemented (UI honest)** | `IMPLEMENTED_ACCESS_CONTROL.biostar = false`; never shows Connected |
| Kantech | **Not implemented (UI honest)** | Same flag pattern; HID Manager also false |
| Offline operation + sync | **Not implemented** | No service worker / offline queue / conflict resolution found under `lib/` |
| Reporting + audit logs | **Implemented** | Analytics + `/audit` + APIs; some timeline gaps called out in readiness report |
| User roles + permissions | **Implemented** | Owner, Org Admin, Admin, Receptionist, Security, HSE Manager, Viewer, Host + Rack Centre nav gating |

### 2.2 Schema (migrations present in repo)

Rack Centre–relevant Prisma models/migrations (Dec 2026):

- `OdooSyncRun`, `OdooAccessRequest`, `OdooRequestVisitor`, `AccessCard`
- `RegistrationException` (batch)
- `PreCheckIn` (token hash, draft, QR)
- `IdentityVerification` (no NIN storage)
- `HseRequirement`, `HseCompletion`, `HseValidity`
- `OdooOutboundEvent` (`SIMULATED` / `LIVE`)
- Invitation email delivery via `EmailDeliveryLog` (`preCheckInId`, type `PRECHECKIN_INVITATION`)

**Cannot verify from repo alone:** whether every migration has been applied on Vercel/Azure production databases.

---

## 3. Deployment status

### 3.1 Architecture (as built)

- **App:** Next.js modular monolith (Entriss) with Rack Centre experience gated by org slug.
- **DB:** PostgreSQL via Prisma.
- **Integrations:** Odoo (read), Microsoft Graph / SMTP (email), Prembly (identity), device adapters on kiosk workstations.

### 3.2 Platforms

| Platform | Config in repo? | Auto-deploys `rackcentre-poc`? | Notes |
| --- | --- | --- | --- |
| **Azure App Service** `entriss-visitor-system` | Yes — `.github/workflows/main_entriss-visitor-system.yml` | **No** — triggers on push to **`main` only** (+ `workflow_dispatch`) | Builds standalone zip; no `eslint`/`tsc`/migrate/test in CI |
| **Vercel** `rackcentre-poc.vercel.app` | **No** `vercel.json` / Vercel workflow in repo | **Cannot verify from repo** | Referenced in analysis docs as the POC URL; deploy wiring is outside this repository |

### 3.3 Environment requirements (names only)

From `.env.example` and code `readEnv` usage:

`DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `QR_SIGNING_SECRET`, `NEXT_PUBLIC_APP_URL`, `ODOO_BASE_URL`, `ODOO_API_TOKEN`, `ODOO_ACCESS_REQUESTS_PATH` / `ODOO_APPROVED_ACCESS_REQUESTS_PATH`, `ODOO_PAGE_SIZE`, `ODOO_SYNC_ORGANIZATION_ID`, `PREMBLY_API_KEY`, `PREMBLY_BASE_URL`, `GRAPH_*` / `AZURE_*`, `GRAPH_SENDER` / `GRAPH_SENDER_EMAIL`, `SMTP_*`, `DEVICE_QR_*`, `DEVICE_FP_*`, seed-related vars.

### 3.4 Production / staging differences

- Odoo docs distinguish staging Odoo host vs production host once module `0.1.22` is released; Entriss uses env for base URL/token.
- Azure workflow deploys Production slot of `entriss-visitor-system` from **`main`**, which **does not include** the 9 Rack Centre commits until merged.
- Vercel POC host may lag local HEAD; Dec 12 notes repeatedly say login/email fixes were local until redeployed.

### 3.5 Deployment-related issues (do not assume success)

1. **`rackcentre-poc` is not on the Azure auto-deploy path** — merging/pushing to `main` (or manual dispatch with that SHA) is required for Azure.
2. **Vercel deploy currency cannot be proven from Git alone** — prior docs warned the public app still had old login/email behavior.
3. **Invitation email on deployed host** previously failed with “No email provider configured (Graph or SMTP)” — must be re-checked after secrets are set.
4. **CI does not run** `prisma migrate deploy`, unit tests, or typecheck.
5. Earlier deploy commit omitted untracked audit/HSE files (fixed in `f6c06ac`) — illustrates risk of incomplete artifacts.
6. Readiness recommendation remains **READY FOR CONTROLLED POC ONLY**, not unrestricted production.

---

## 4. POC compliance (P1–P11)

Scenario definitions (from the original Rack Centre assessment brief; planning markdown files were never populated beyond purpose headers):

| ID | Scenario | Compliance | Real vs simulated |
| --- | --- | --- | --- |
| **P1** | Access Request Sync and Pre-Check-In Email | **Partially implemented** — inbound sync + invitation email code **Implemented**; scheduled sync **Not implemented**; deployed email **not verified** | Odoo **real read**; email **real providers** when configured; no invent of write |
| **P2** | Remote Pre-Check-In | **Implemented but not fully verified** end-to-end on a physical phone with completed Prembly | Real wizard; Prembly live dependency for identity gate |
| **P3** | QR Code Check-In at Kiosk | **Implemented but not verified** for physical scanner acceptance | Real QR crypto + camera/wedge software; live CECON scan of invitation QR **not signed off** |
| **P4** | Time-Bound Access Validation | **Implemented** (unit + service gates on windows / Lagos calendar) | Real |
| **P5** | Batch Registration / Exception Handling | **Implemented** locally; Odoo does not receive the add | Exception stored in Entriss; outbound to Odoo **simulated or fails LIVE** |
| **P6** | Returning Visitor | **Implemented** (logic + tests); broad UAT not claimed here | Real reuse rules |
| **P7** | HSE Induction Notification | **Partially implemented** — induction + **in-app** notify **Implemented**; email to HSE managers **Not implemented** | Real HSE data model |
| **P8** | Fingerprint Enrollment and Transfer to Access Control | **Blocked by external dependency** / **Not implemented** for transfer | Fingerprint adapter honest-fail; BioStar/Kantech/HID **not connected** |
| **P9** | Visitor Checkout | **Implemented** (API + reception/kiosk/check-out nav) | Real visit timestamps |
| **P10** | Resilience and Connectivity Loss | **Not implemented** | No offline cache/sync stack found |
| **P11** | Role-Based Views, Reporting and Audit Logs | **Implemented but not verified** across every role in a formal UAT | Real RBAC + audit/report screens |

---

## 5. Remaining issues

### 5.1 Outstanding bugs / gaps

- Directory / visits register load full datasets before paging (~seconds at demo scale) — operational risk for demos.
- Invitation email failures are not retried via the notification queue.
- Photo capture stores filename only (no image bytes).
- Device declaration is free-text draft, not structured inventory.
- Some audit/timeline gaps (e.g. QR checkout vs manual checkout event parity).
- Odoo cancel/archive feed-drop does not cancel local visits.
- In-memory rate limits do not share across multi-instance hosts.
- Lint debt exists; not a deploy gate today.

### 5.2 Incomplete workflows

- Scheduled Odoo inbound poll.
- True Odoo write-back (API contract has no write method).
- Fingerprint enroll → access-control push.
- Offline mode.
- Registration-complete / exception emails.
- HSE completion email (in-app only).

### 5.3 Mobile usability

- Emulation checks passed for shell/nav/overflow after Dec 12 fixes.
- Physical handset + SMS/email client open of invitation link **not** evidenced in this inspection.
- Deployed host may still lag fixes until redeployed.

### 5.4 Integration limitations

| Integration | Limitation |
| --- | --- |
| Odoo | Read-only approved requests; no push; no scheduled poll |
| Prembly | Paid live API; demo blocked without authorized NIN entry |
| Graph/SMTP | Must be present on **deployed** process env |
| DigitalPersona | Needs non-WBF path + Lite Client/WebSDK + matching engine |
| BioStar / Kantech / HID Manager | No connectors |
| CECON QR | Detected as wedge; end-to-end acceptance pending |

### 5.5 Security concerns

- Fixed: Prembly rate limit; server-side identity assert on check-in.
- Open: visit-detail returns active QR payload to staff; public pre-check-in routes still largely unrate-limited; multi-instance rate-limit store.

### 5.6 Deployment issues

- Azure path ignores `rackcentre-poc` until merge to `main`.
- Vercel currency / Graph secrets unverified from repo.
- No migrate/test gate in CI.

### 5.7 Remaining POC requirements

- P8 and P10 essentially outstanding.
- P1 email + P3 physical QR + P2 Prembly completion need live proof on the host used for demos.
- Stakeholder decision: waive fingerprint for POC vs install HID stack.

---

## 6. Recommended next steps (priority)

### P0 — Unblock a credible controlled demo

1. **Confirm deploy target** for demos (Vercel vs Azure). Redeploy **current** `c044f9d` (or later) and verify login navigation.
2. **Set Graph or SMTP** on that host; send one controlled invitation to a test mailbox and confirm receipt.
3. **Run `prisma migrate deploy`** on the target DB (ops action — not done in this report).
4. **Decide fingerprint requirement** for POC: waive (software already honest) or install DigitalPersona Lite Client/WebSDK before promising enrollment.
5. **Sign off one physical QR path** (camera or CECON wedge) with a test visitor QR.

### P1 — Close high-value POC gaps without breaking the lifecycle

1. Directory/register **server-side pagination** (performance).
2. Optional: scheduled Odoo inbound sync with a protected cron secret.
3. Keep outbound in **SIMULATED** for demos unless Odoo gains a write API — avoid LIVE mode that records FAILED writes.
4. Formal role walkthrough (Receptionist, Security, HSE Manager, Viewer).
5. Prembly authorized sandbox/live drill with a willing test subject.

### P2 — External / longer horizon

1. BioStar / Kantech / HID Manager connectors only after vendor API access.
2. Offline resilience design (P10) — greenfield; do not bolt on casually.
3. Redis (or equivalent) for shared rate limits before multi-instance production.
4. Merge `rackcentre-poc` → `main` only when Azure should receive the POC build; coordinate migrations.

### Guardrails

- Do not claim BioStar/Kantech/HID “Connected”.
- Do not claim fingerprint “Enrolled” without provider confirmation.
- Do not treat Figma Make (`rackcentre/designs/Figma Design`) as runtime product — presentation only.
- Prefer extending adapters over rewriting visit check-in/reception rules when swapping devices.

---

## 7. What cannot be verified from the repository alone

- Whether Vercel or Azure currently serve commit `c044f9d`.
- Whether production/staging DBs have all Dec 2026 migrations applied.
- Whether Graph/Prembly/Odoo secrets on remote hosts are valid today.
- Live mailbox delivery, live Prembly verification, live kiosk check-in of a real visitor, or live hardware enrollment in this inspection session.
- Physical mobile handset UX beyond browser emulation notes.

---

## 8. Copilot-oriented snapshot

Use Section “Chat summary” in the companion chat message, or the short form below:

**Status:** Controlled-POC-ready software lifecycle on `rackcentre-poc` @ `c044f9d`; hardware ACS + offline + Odoo write still out.  
**Deploy:** Azure CI = `main` only; Vercel POC URL documented but not configured in-repo.  
**Do not redo:** isolation, manual Odoo import, pre-check-in, Prembly mapping, HSE model, batch exceptions, QR/kiosk/reception software, RBAC, audit screens, device adapter skeleton.  
**Do next:** redeploy + email proof, migrate target DB, demo gates (QR/Prembly), directory perf, then vendor-blocked P8/P10.
