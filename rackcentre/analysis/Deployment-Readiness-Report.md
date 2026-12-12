# Rack Centre POC — Deployment Readiness Report

Date: 12 December 2026  
Organization slug: `rack-centre`  
Scope: end-to-end visitor lifecycle, hardware integration readiness, security, performance, and deployment gate.

**Final recommendation: READY FOR CONTROLLED POC ONLY**

Evidence for that decision is in sections 2–14 and the Device-Independent Hardware Integration addendum. Production unrestricted deployment remains blocked by fingerprint agent/SDK gaps, access-control gaps, directory performance, missing scheduled Odoo poll, and incomplete physical QR acceptance (Windows detects the CECON wedge; end-to-end live QR check-in was not executed).

---

## 1. Executive summary

The Rack Centre experience inside Entriss implements a real software lifecycle from Odoo import through invitation, pre-check-in, Prembly identity, HSE, QR, kiosk/reception check-in, and checkout. The Figma screens are presentation only; the underlying services are largely real.

This pass audited code and APIs (not documentation alone), then shipped safe fixes:

| Fix | Why |
| --- | --- |
| Server-side `assertIdentityForCheckIn` | Identity was UI-gated only; API check-in could bypass when required |
| Prembly identity route rate limit (5 / 15 min per token+IP) | Public invitation links could burn paid Prembly calls |
| USB keyboard-wedge QR capture on Scan QR | Physical scanners often type tokens; camera-only was incomplete |
| `npm run typecheck`, `test`, `db:migrate:deploy` scripts | Deploy/ops gaps |

Hardware fingerprint enrollment and Kantech/HID/BioStar provisioning are **not implemented**. Physical QR wedge support is prepared in software but **not device-accepted** in this environment. Do not declare Enrolled or Connected without device evidence.

---

## 2. Visitor lifecycle status matrix

| Stage | Status | Evidence |
| --- | --- | --- |
| Odoo approved access request retrieval | WORKING | `lib/integrations/odoo/odoo-client.ts` Bearer GET + pagination |
| Access request import (manual) | WORKING | `POST /api/v1/odoo/sync` → `syncOdooAccessRequests` |
| Access request import (scheduled) | NOT IMPLEMENTED | No cron/internal poll; `POLL` trigger unused |
| Visitor create/reuse | WORKING | `odoo-persist.ts` partner id / email match; ambiguous email skipped |
| Visit projection | WORKING | `visit-projection.service.ts` (blocked when branch/host unresolved) |
| Invitation email | WORKING | Graph/SMTP via `invitation-email.ts`; sync send |
| Invitation resend | WORKING | Token rotate; draft preserved |
| Visitor pre-check-in | WORKING | Token hash, draft, confirm, complete |
| Identity verification (Prembly) | WORKING | Server-side NIN Basic; Verified = `00` / `VERIFIED` only |
| HSE induction | WORKING | Assignment, complete, expiry; check-in assert |
| Device declaration | PARTIAL | Free-text draft only; no structured inventory |
| Visitor photo capture | PARTIAL | Filename only; no image bytes stored |
| QR issuance | WORKING | After complete + identity gate when required |
| Visitor arrival / QR scan | WORKING | Camera + new wedge path; signed token verify |
| Visit lookup (Find My Visit) | WORKING | Secure search; reference needs extra identifier |
| Visitor confirmation | WORKING | Shared Figma confirm; live compliance |
| Compliance validation | WORKING | Client + server identity/HSE/window |
| Fingerprint enroll/verify | PARTIAL / BLOCKED | Provider adapter + APIs exist; DP 4500 needs Lite Client/WebSDK before real enroll |
| Reception processing | WORKING | Expected / awaiting / onsite; same check-in API |
| Access card / access control | SIMULATED | Kantech/HID/BioStar flags forced not connected |
| Check-in | WORKING | `checkInVisit` + occupancy + audit + outbound enqueue |
| Visitor onsite consistency | WORKING | Visit `checkedInAt` drives reception/register metrics |
| Check-out | WORKING | Reception/kiosk/API; duplicate blocked |
| Audit logging / reporting | WORKING | Visit events + audit log; QR checkout timeline gap |
| Odoo write-back | SIMULATED / BLOCKED | LIVE mode returns 405; API is read-only |

---

## 3. Email notification status

| Event | Status | Notes |
| --- | --- | --- |
| Invitation | WORKING | Graph configured in env (`GRAPH_*`) |
| Invitation resend | WORKING | New idempotency key per send (intentional) |
| Registration completed | NOT IMPLEMENTED | Audit only |
| Check-in / host arrival | WORKING | When org `emailEnabled` |
| Check-out | WORKING | When org `emailEnabled` |
| Exception emails | NOT IMPLEMENTED | Batch exception records exist; no mailer |
| HSE completed | PARTIAL | In-app notification only |
| Delivery = opened | NOT CLAIMED | Graph success → `sent` only |

Invitation failures are not auto-retried through the notification queue. Visit transactional emails use the retry queue.

---

## 4. QR scanner integration status

| Mode | Status |
| --- | --- |
| Browser camera (`html5-qrcode` / BarcodeDetector) | WORKING — via `browser-camera` adapter |
| USB keyboard-wedge capture | WORKING (software) — via `keyboard-wedge` adapter; CECON **detected** on Windows 11 as HID keyboard |
| Expired / revoked / bad signature / tenant mismatch | WORKING (server authoritative) |
| Duplicate check-in | WORKING |
| Simulate successful scan | Not exposed |

### Windows 11 CECON evidence (this laptop)

| Check | Result |
| --- | --- |
| VID/PID | `VID_9901&PID_0301` present |
| PnP class | HIDClass / Keyboard (`HID Keyboard Device` / `USB Input Device`) |
| Status | OK |
| Adapter path | Keyboard-wedge (manufacturer-agnostic) |

End-to-end live scan → visit resolve on a real invitation QR still needs operator sign-off on the kiosk browser (not executed in automated tests).

---

## 5. Fingerprint integration status

| Item | Status |
| --- | --- |
| Provider-independent interface | WORKING |
| HID DigitalPersona adapter | WORKING (honest unavailable until agent/WebSDK) |
| Enrollment / verify API | WORKING — refuses success without confirmed provider result |
| Enrollment reference store | WORKING — opaque refs in `Organization.settings` (no raw samples) |
| `@digitalpersona/devices` / WebSDK | NOT INSTALLED |
| Lite Client / Workstation agent | NOT INSTALLED |
| UI status | Truthful from adapter + enrollment store |
| Check-in blocker | Not mandatory in current rules |

### Windows 11 DigitalPersona 4500 evidence (this laptop)

| Check | Result |
| --- | --- |
| VID/PID | `VID_05BA&PID_000A` present |
| PnP name | `U.are.U 4500 Fingerprint Reader (WBF)` |
| WBF driver | Present (not sufficient for app enrollment) |
| HID DigitalPersona app stack | Missing |
| Agent / WebSDK | Missing |

Do not report Enrolled until the enrollment service confirms a provider reference.

---

## 6. Access-control integration status

| System | Code flag | Reality |
| --- | --- | --- |
| Kantech | `IMPLEMENTED_ACCESS_CONTROL.kantech = false` | NOT IMPLEMENTED |
| HID Manager | `hid = false` | NOT IMPLEMENTED |
| BioStar 2 | `biostar = false` | NOT IMPLEMENTED |

Reception never shows Connected for these systems. Card assignment UI shows stored Odoo card snapshots when present; no live provisioning.

---

## 7. Automated test results

Executed this session:

| Suite | Result |
| --- | --- |
| `lib/rack-centre/identity.test.ts` | PASS (includes new check-in gate) |
| `lib/kiosk/qr-wedge.test.ts` | PASS |
| `lib/rack-centre/kiosk-find-visit.test.ts` | PASS (prior) |
| `npx tsc --noEmit` | PASS |

Not re-run as a full monorepo suite in this session. Existing focused suites exist for Odoo persist/client, outbound SIMULATED/LIVE 405, HSE, Prembly mapping, reception queue, visit projection, invitations.

No live Graph, Prembly, Odoo write, or real visitor check-in was performed for this report.

---

## 8. Hardware test results

| Device | Result |
| --- | --- |
| CECON CEO01GT-OM (USB) | DETECTED — Windows HID keyboard wedge (`VID_9901&PID_0301`, Status OK). Software adapter ready. Live invitation QR acceptance not signed off. |
| HID DigitalPersona 4500 | DETECTED — present under WBF only. Lite Client/WebSDK/`@digitalpersona/devices` absent. Capture/enroll/verify correctly refused. |
| Access controllers | NOT TESTED |

Execution boundary: Node/`npm run dev` is on the same Windows 11 host as the USB ports, so `probeWindowsDevices()` can see PnP. A remotely hosted API would not see these USB devices — kiosk workstations must report local status or run the probe locally.

---

## 9. Security findings

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| S1 | P0 | Prembly identity endpoint lacked rate limit | **Fixed** (5/15min token+IP) |
| S2 | P0 | Check-in API did not enforce identity when required | **Fixed** (`assertIdentityForCheckIn`) |
| S3 | P1 | Active QR payload returned in visit-detail API | Open — staff-auth only; needed for badge QR render |
| S4 | P1 | In-memory rate limits do not share across Azure instances | Open — use Redis for production HA |
| S5 | P1 | Public pre-check-in GET/PATCH/POST still unrate-limited | Open — lower risk than Prembly |
| S6 | — | NIN not stored; Prembly `data` discarded | Working |
| S7 | — | Invitation tokens hashed at rest | Working |
| S8 | — | Tenant isolation via `organizationId` + Rack Centre scope | Working |

Cross-organization access depends on session org context; resource helpers assert org scope.

---

## 10. Performance findings

| Area | Observation | Priority |
| --- | --- | --- |
| Visitor Directory | Loads/filters/sorts full set (~2,230) before paging; ~9–10s | P0 for demo comfort / P1 for prod |
| Visits Register | Same full-set pattern (~3,540 visits) | P1 |
| CSV exports | Same underlying loaders | P2 |
| Indexes | Present but underused for page-sized queries | — |

**Recommendation:** push filter/sort/pagination into Prisma queries; keep status labels consistent. Not completed in this pass to avoid risky register/directory rewrites under time pressure.

---

## 11. P0 / P1 / P2 / P3 issues

### P0 — deployment blockers for unrestricted production

1. Fingerprint mandatory? If deployment requires live enrollment, **BLOCKED** until device+SDK integrated. If not mandatory for POC, soft blocker.  
2. Physical QR scanner acceptance not evidenced.  
3. Visitor Directory ~10s load for day-one operators.  
4. ~~Identity bypass on check-in API~~ — fixed.  
5. ~~Prembly abuse spend~~ — fixed with rate limit (still in-memory).

### P1 — high priority

1. Scheduled Odoo import not implemented (manual sync only).  
2. Access control (Kantech/HID/BioStar) not connected.  
3. Photo capture stores filename only.  
4. Visit-detail QR payload exposure.  
5. Multi-instance rate limiting.  
6. CI has no migrate/test/typecheck gate.  
7. Registration-complete / exception emails missing.

### P2 — medium

1. Invitation email failures not queued for retry.  
2. QR checkout may omit visit timeline event vs manual checkout.  
3. Lint debt (94 errors) not CI-blocking.  
4. Odoo cancel/archive feed-drop does not cancel visits.  
5. Device declaration unstructured.

### P3 — low

1. Build warnings (`sslmode`, middleware→proxy).  
2. Login branding still Entriss.  
3. Audit rows with empty visitor names.

---

## 12. Fixes completed this session

1. `assertIdentityForCheckIn` + `identityAllowsCheckIn` (aligned with reception).  
2. Prembly identity `enforceApiRateLimit`.  
3. USB keyboard-wedge QR helper + hook on Rack Centre Scan QR.  
4. Unit tests for check-in identity gate and wedge buffer.  
5. npm scripts: `typecheck`, `test`, `db:migrate:deploy`.  
6. Device-independent QR + fingerprint adapter architecture, Windows probe, status/enroll/verify APIs.  
7. CECON/DigitalPersona Windows 11 detection documented with honest availability.

No Figma screens were redesigned. No production push/deploy. No live emails, Prembly charges, or visitor mutations for validation.

---

## 13. Outstanding dependencies

| Dependency | Needed for |
| --- | --- |
| QR scanner model + on-site acceptance | Hardware gate |
| Fingerprint model, SDK, drivers, OS service | Enrollment |
| Kantech / HID / BioStar credentials and APIs | Access provisioning |
| Redis (or equivalent) for shared rate limits | Multi-instance hardening |
| Directory/register query rewrite | Operator performance |
| Internal cron + `ODOO_SYNC_CRON_SECRET` wiring | Automated import |
| Explicit authorization for live Prembly/Graph drills | Live integration proof |
| Production `prisma migrate deploy` on target host | Schema safety |

Configured env names observed locally (values not listed):  
`DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `GRAPH_TENANT_ID`, `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `GRAPH_SENDER`, `ODOO_BASE_URL`, `ODOO_API_TOKEN`, `ODOO_ACCESS_REQUESTS_PATH`, `PREMBLY_API_KEY`, `PREMBLY_PROVIDER`, `PREMBLY_ENABLED`, `REQUIRE_IDENTITY_VERIFICATION`.

Confirm on the deployment server: `NEXT_PUBLIC_APP_URL`, `QR_SIGNING_SECRET` (or accept `NEXTAUTH_SECRET` fallback), `PREMBLY_BASE_URL` if non-default, Graph mailbox permissions, and Postgres SSL mode.

---

## 14. Deployment checklist

- [ ] `npm run build` passes on the deployment host image  
- [ ] `npx prisma migrate deploy` against the target database  
- [ ] Secrets present and rotated (Auth, Graph, Odoo, Prembly, DB)  
- [ ] Manual Odoo sync succeeds for a known approved request  
- [ ] Invitation Graph send verified with a controlled mailbox  
- [ ] Prembly test with **authorized** live call or verified sandbox  
- [ ] Camera and/or USB QR scanner acceptance signed  
- [ ] Fingerprint decision: required or waived for POC  
- [ ] Access-control decision: Pending accepted or connected  
- [ ] Controlled check-in/out on a **test** visitor (not production guests)  
- [ ] Tenant isolation spot-check (other org session cannot read RC visits)  
- [ ] Directory performance acceptable or mitigated  
- [ ] No unresolved P0 for the chosen deployment mode  

---

## 15. DEVICE-INDEPENDENT HARDWARE INTEGRATION

### 1. Architecture

Visitor lifecycle services never import CECON or DigitalPersona APIs. Capture goes through provider adapters:

- `lib/devices/qr/interface.ts` — QR scanner adapter contract  
- `lib/devices/fingerprint/interface.ts` — fingerprint adapter contract  
- Registries create adapters by provider id; unsupported providers throw  
- `GET /api/v1/devices/status` — org-scoped status + Windows probe  
- `POST /api/v1/devices/fingerprint/enroll|verify` — authorized enroll/verify  
- Device health mirrored to existing `IntegrationConnection` keys `device-qr` / `device-fingerprint`  
- Provider selection via env (`DEVICE_QR_PROVIDER`, `DEVICE_FP_PROVIDER`, …) or `Organization.settings.devices` (no schema migration)

### 2. Supported QR adapters

| Provider id | Role |
| --- | --- |
| `keyboard-wedge` | USB HID keyboard scanners (CECON and compatible wedges) |
| `browser-camera` | Workstation/webcam fallback (`html5-qrcode`) |

Both emit `NormalizedQrScan`. Server `resolveVisitFromQrScan` remains authoritative.

### 3. Supported fingerprint adapters

| Provider id | Role |
| --- | --- |
| `hid-digitalpersona` | HID DigitalPersona readers via WebSDK + local agent |

Future vendors: `registerFingerprintProvider(id, factory)` — no lifecycle rewrite. Unsupported devices do not silently work.

### 4. CECON compatibility

CECON CEO01GT-OM is **not** special-cased in lifecycle code. It is a keyboard-wedge device and uses the generic wedge adapter (Enter/Tab suffix).

### 5. DigitalPersona 4500 compatibility

Supported only through `hid-digitalpersona`. Browser cannot open USB directly; requires Lite Client/Workstation + WebSDK + matching engine (DP Auth Server or own engine).

### 6. Windows 11 driver findings

| Device | Finding |
| --- | --- |
| CECON | Enumerated as HID keyboard / USB input — wedge-compatible |
| DP 4500 | Enumerated as U.are.U 4500 **(WBF)**. WBF ≠ application enrollment stack |

### 7. SDK dependencies

- Official docs: https://hidglobal.github.io/digitalpersona-devices/  
- Driver package: https://www.hidglobal.com/drivers/39477  
- Runtime: HID DigitalPersona Workstation or Lite Client  
- Browser: WebSdk script + optional `@digitalpersona/devices`  
- Matching: `@digitalpersona/enrollment` / authentication server **or** separate engine  

None of the DigitalPersona agent/WebSDK packages are installed on this laptop.

### 8. Actual hardware test results

See section 8. Summary: CECON detected OK; DP 4500 present but agent/WebSDK missing; enroll/verify refuse fabricated success.

### 9. Device replacement process

1. Connect replacement hardware.  
2. For QR keyboard wedges: no code change — reuse `keyboard-wedge`.  
3. For QR cameras: select `browser-camera`.  
4. For fingerprint: use an existing adapter or implement/register a new provider adapter.  
5. Update `DEVICE_*` env or org `settings.devices`.  
6. Do **not** change visit records, check-in service, reception business rules, or audit event definitions for a swap.

### 10. Biometric template portability

`templatesPortable = false` for DigitalPersona adapter. Changing fingerprint providers requires **re-enrollment**. Cross-vendor template migration is not promised.

### 11. Remaining blockers

1. Install HID DigitalPersona non-WBF driver path as required by HID for WebSDK.  
2. Install Lite Client/Workstation + load WebSDK on kiosk/reception PCs.  
3. Wire live `@digitalpersona/devices` capture channel inside the adapter once agent is present.  
4. Provide matching engine (DP Auth Server or approved alternative).  
5. Sign off live CECON scan of a real invitation QR in the kiosk browser.  
6. Remote API hosts cannot see USB — keep probe/agent on the workstation.

### 12. Updated deployment recommendation

Still **READY FOR CONTROLLED POC ONLY**.

Device abstraction is in place so CECON/DigitalPersona are not hardwired into visitor lifecycle. Physical fingerprint enrollment remains **blocked** until the HID agent/WebSDK stack is installed. QR wedge detection is evidenced; live payload acceptance still needs a controlled on-site pass.

---

## 16. Final recommendation

### READY FOR CONTROLLED POC ONLY

**Why not READY FOR DEPLOYMENT**

- Fingerprint capture/enroll blocked on missing DigitalPersona agent/WebSDK (WBF-only today).  
- Access-control integrations remain disconnected.  
- Live CECON invitation QR acceptance not signed off.  
- Visitor Directory performance is not production-smooth.  
- Scheduled Odoo sync and true Odoo write-back are absent (write-back blocked by API contract).

**Why not BLOCKED for a controlled POC**

- Core software path works: import → invite → pre-check-in → Prembly/HSE → QR → kiosk/reception check-in → checkout.  
- Device-independent adapters are in place; CECON is Windows-detected as a wedge.  
- Critical identity/Prembly gaps found in audit were fixed.  
- Email and Odoo **read** paths are configured and implemented.  
- UI/API remain truthful about fingerprint readiness.

**Controlled POC conditions**

1. Operators use manual Odoo sync.  
2. Fingerprint at desk until Lite Client/WebSDK installed; software shows Not available / refuses fake enroll.  
3. Access cards remain offline/manual.  
4. Complete live CECON QR acceptance on the kiosk PC before go-live day.  
5. Live Prembly/Graph drills only with explicit authorization.  
6. Expect slow first directory/register loads until query work lands.

---

## Appendix A — Production build

This hardware pass:

| Command | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run test` | PASS (203) |
| `npm run build` | PASS (Next.js 16.2.7) |

Routes include `/api/v1/devices/status`, `/api/v1/devices/fingerprint/enroll`, `/api/v1/devices/fingerprint/verify`, `/kiosk`, `/reception`.

## Appendix B — Classification legend

| Label | Meaning |
| --- | --- |
| WORKING | Real implementation with evidence |
| PARTIAL | Real but incomplete or uneven |
| SIMULATED | UI or tracking without live external effect |
| BLOCKED | Cannot complete without external contract/device |
| NOT IMPLEMENTED | No meaningful code path |
