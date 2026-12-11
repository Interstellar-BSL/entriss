# Rack Centre Visitor Self Check-In System
## Enterprise product and UX blueprint

**Status:** Proposed product blueprint for stakeholder review, not a claim that capabilities are already implemented.  
**Audience:** Product, operations, security, HSE, reception, engineering, integration, legal and testing teams.  
**Scope:** Odoo-approved visits through invitation, identity and safety checks, physical arrival, access provisioning, checkout, reconciliation and audit.  
**Source:** The supplied UX inventory brief and earlier Rack Centre concept. No new UI or application code is included.

---

## 1. Product boundaries and decisions

### 1.1 Product intent
Provide a secure, observable visitor lifecycle across remote mobile, onsite kiosk and staff workspaces. Odoo is the proposed source of truth for access requests and their approval; the visitor platform orchestrates visit processing, evidence, operational tasks and integration outcomes. Physical access systems remain authoritative for their own grants and events until integration behavior is confirmed.

### 1.2 Design principles
- Separate an approved request, an individual visit, a successful check-in and an actual access grant. None implies the next.
- Minimize waiting and data re-entry while maintaining explicit human handoffs and real verification outcomes.
- Fail closed on identity, approval, expiry, biometric and access-control uncertainty. Keep safe read-only and recovery functions available.
- Show current state, next action, owner, timestamps, evidence, dependency health and reason for any block.
- Design for staffed assistance, accessibility, unreliable networks, shared kiosks and operational recovery.
- Protect visitor information and biometric data by default; disclose only the minimum needed for the current task.

### 1.3 Proposed rules versus unresolved policy
The concept does not settle the following. They are **decisions required**, not current business rules:
1. Which Odoo request fields, locations, visitor identities and change events are authoritative; whether local amendments are permitted and how they are approved and synchronized back.
2. Who approves additional visitors, manual identity checks, HSE exceptions, late arrival, emergency access and overrides; whether two-person approval is mandatory and whether Odoo must approve first.
3. Approved identity methods, NIN provider, NIN handling, consent/lawful basis, manual fallback, retry limits and what constitutes a verified result.
4. Biometric provider capabilities, template ownership, lawful basis, retention, alternate accommodation, retry limits and whether an existing enrollment may be reused. Never assume a fingerprint checkout or enrollment API exists.
5. HSE module, passing score, validity period, site-specific requirements, attestation authority and expiry rules.
6. QR contents, signing, expiry, rotation and reissue rules; delivery channels and whether multiple uses are permitted.
7. Offline operations: which cached records are permitted, how fresh approvals must be, which authorized procedures can continue, and how later conflict resolution works. **Default: do not grant physical access or assert successful external verification while offline.**
8. Access zones, card inventory ownership, provisioning acknowledgement, expiry, revocation and responsible controller per site; escort requirements and whether a card is mandatory.
9. Checkout behavior when a device/card is not returned, a controller is offline, or a visitor is missing; emergency evacuation and mustering procedures.
10. Retention, residency, deletion, audit hold, export, message templates, language and legal/compliance sign-off, including applicable Nigerian data-protection obligations.
11. Staff authentication method, MFA, Entra federation and break-glass policy. Earlier concept mentions username/password and Microsoft Entra; do not enable both without security approval.
12. Notification recipients, delivery providers, SLAs, operating hours, user access scope and metrics targets.

**Site convention:** LGS1 and LGS2 are examples from the original concept, not an exhaustive or confirmed site list. All locations, zones, thresholds and schedules must be configurable.

### 1.4 Actors and terminology
- **V** visitor; **S** security officer; **R** reception officer; **H** HSE officer; **C** command centre; **A** administrator. **Host** and external provider are supporting actors, not assumed platform roles.
- **Request:** Odoo record for an approved visit or group. **Visit:** one named person's scheduled visit under a request. **Visitor profile:** reusable identity and history, not itself permission to enter.
- **Arrival:** person is present. **Checked in:** operational check-in recorded. **Access granted:** controller has confirmed an authorized grant. **Onsite:** occupancy derived from a verified arrival/check-in and not yet resolved checkout; uncertainty is surfaced, not hidden.
- **Override:** a controlled exception; cannot create an external approval, fabricate verification, or bypass a non-waivable control.

---

## 2. Role and authorization model

All staff operations require server-side authentication, resource/site-scoped authorization and current account state. Role names below indicate proposed default access; final grants require policy approval. Visitor links are scoped to one visit and expire; possession of a link alone is not proof of identity. No broad visitor directory is public.

| Role | Primary pages / dashboards | Main forms and actions | Proposed scope and restrictions |
|---|---|---|---|
| V | Invitation, pre-check-in wizard, QR/pass, visit status, checkout confirmation | Confirm profile, supply approved identity evidence, declare devices, complete HSE, acknowledge policies, present QR | Own visit only; cannot approve requests, alter access rights, view other visitors or decide verification outcome. |
| S | Security arrival queue, kiosk assistance, verification, device review, exceptions | Scan/search, verify arrival and identity, inspect declared items, request an exception, assist enrollment, record departure | Assigned sites/queues; cannot create controller access or mark failed checks as passed without explicitly authorized independent procedure. |
| R | Reception dashboard, arrival queue, visit details, card inventory and handover | Verify prerequisites, assign/return card, print pass, request provisioning, reconcile checkout | Assigned sites; access grants require policy and confirmed controller response; no unrestricted identity-data access. |
| H | HSE dashboard, induction register and record details | Review completion/evidence, manage valid training attestations, request remediation | HSE fields and assigned sites; manual attestation requires evidence, authority and audit. |
| C | Command centre, onsite roster, requests, exceptions, integration health, reports | Monitor, coordinate incidents, request/approve exceptions if permitted, reconcile discrepancies, trigger authorized retries | Operational visibility scoped by site; elevated actions explicitly permissioned and, where policy requires, independently approved. |
| A | Administration, roles, sites, integration configuration, notifications, retention, audit | Manage users, policies and connections; review configurations and audit | Separate administrative permissions from operational approvals; no automatic access to raw biometric data. |

**Segregation of duties:** Requester and approver should be distinct for high-risk exceptions where policy requires; access configuration changes are separately authorized and audited. Every action is checked against the current visit, site, status, window, policy and actor permissions, including asynchronous retries and callbacks. Host receives minimum necessary status/notifications; host approval only exists if explicitly designed and authorized.

---

## 3. Primary navigation and screen hierarchy

Navigation is role-filtered, site-scoped and responsive. Deep links always re-check authorization. Public/visitor, kiosk and staff sessions are isolated.

```text
Public / visitor (single-visit invitation link)
├─ Invitation landing / verify link
├─ Pre-check-in wizard
│  ├─ Identity → visitor details → photo → devices
│  ├─ Policies / consent → HSE → review → submitted
│  └─ Resume, help, errors and assisted-handoff
├─ Visit status and QR / pass → reissue request
└─ Checkout confirmation / help

Kiosk (locked to a site + device session)
├─ Welcome → QR scan or approved search
├─ Visit match → eligibility / arrival
├─ Assisted missing pre-check-in → device / HSE status
├─ Fingerprint enrollment → result / assistance
├─ Reception handoff → completion / blocked
└─ Checkout → scan or supported biometric → reconciliation → confirmation

Staff workspace
├─ Role dashboard: Security / Reception / HSE / Command Centre
├─ Access requests → request detail → visitors → batch-add / amendment
├─ Visits → queue / onsite roster → visit detail
│  ├─ Identity / HSE / devices / enrollment / access / activity
│  ├─ Arrival → exception → approval / recovery
│  └─ Checkout → card and device reconciliation
├─ Visitors → directory → profile → history / linked visits
├─ Security → arrival queue / identity & device review / exceptions
├─ Reception → handoff queue / card inventory / pass print
├─ HSE → register / records / expiring / content and attestation
├─ Operations → command centre / onsite / incidents / exceptions
├─ Reports → report catalog → report detail / export jobs
├─ Integrations → health → connector detail / event & retry queues
├─ Audit → event list → event detail
├─ Notifications → delivery queue / message detail
└─ Administration
   ├─ Users / roles / permissions / sessions
   ├─ Sites / zones / devices / kiosks / access policy
   ├─ HSE / identity / retention / exception policies
   ├─ Templates / delivery settings
   └─ Integrations / mapping / certificates / health thresholds
```

**Shared global controls:** site selector, authorized global search, notifications, current user/session, help and sign-out. Do not show navigation for unauthorized resources; absence of navigation does not substitute for server authorization. Kiosks expose neither staff navigation nor browser settings.

---

## 4. Inventory conventions

Every inventory row has an ID, **name**, **purpose**, **trigger**, **role**, and **key components**. A row may represent a reusable state of a named screen, not necessarily a separate route. Inventory is a proposed full target-state, not proof that the current proof of concept implements it. Shared interactions can appear on more than one surface. Critical actions always confirm the target and result; risky actions require reason and an audit event.

### 4.1 Dashboards and operational workspaces

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| D01 Command centre overview | Coordinate site-wide visitor operations | Open Operations | C | Site/date scope, visitors today, onsite, overdue checkout, pre-check-in completion, average processing time, queues, incidents, integrations, recent activity, authorized quick actions. |
| D02 Security overview | Prioritize arrivals and security blockers | Open Security | S | Scheduled/arrived queue, identity and device status, expired windows, exceptions, site filter, scanner/search actions. |
| D03 Reception overview | Manage handoff and issuance | Open Reception | R | Arrivals awaiting reception, HSE/identity/biometric indicators, site tabs, card availability, integration health, assign/print actions. |
| D04 HSE overview | Monitor training compliance | Open HSE | H | Inductions today, pending, expired/expiring, training records, site and date filters, review/attest action. |
| D05 Administrator overview | Surface governance and system risk | Open Administration | A | User/role summary, integration incidents, failed jobs, device health, policy changes, audit and configuration shortcuts. |
| D06 Visitor visit status | Tell visitor what remains and where to go | Invitation link or resume | V | Visit summary, site/time, progress, outstanding checks, QR availability, help, privacy-safe status messages. |
| D07 Onsite occupancy board | Support safety and operational accountability | Open onsite roster | C, S, R | Count with as-of time, visitor roster, location/zone if reliable, overdue or uncertain entries, reconciliation and export permissions. |
| D08 Integration operations | Prioritize external dependency failures | Open Integrations | C, A | Per-connector health, last successful sync, latency, backlog, failed jobs, incident banner, details and retry links. |

### 4.2 List, queue and register pages

All lists use accessible table or mobile list patterns, server-side permissions, search, filter, sort, pagination, refresh/as-of, row selection only where authorized, loading/empty/error states, and contextual actions. Sensitive search must be rate-limited and not reveal account existence to public users.

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| L01 Access requests | Locate approved and relevant requests | Access requests | S, R, C | Request ID, company, host, visit date, site, original/current count, source status, sync state, detail and authorized amendment/cancellation actions. |
| L02 Visits / scheduled arrivals | Track individual visit readiness | Visits | S, R, C | Visitor, request, window, site, invitation, pre-check-in, identity, HSE, arrival and exception status; filters and detail. |
| L03 Arrival / security queue | Process present visitors | Security queue or scan match | S | Arrival time, verification, device declaration, window, blocker, owner, next action and escalation. |
| L04 Reception handoff queue | Issue cards only after prerequisites | Reception queue | R | Identity, HSE, fingerprint, device review, eligibility, card and controller acknowledgement; assign/print/hold actions. |
| L05 Onsite / overdue roster | Track occupancy and overdue departures | Operations or dashboard KPI | S, R, C | Arrival/check-in timestamps, last known access, expected exit, site, card, exception, manual-reconciliation flag. |
| L06 Visitor directory | Find authorized visitor profiles | Visitors | S, R, C, A as granted | Minimum name/company/contact identifiers, verification summary, profile link, duplicate indicators; masked details. |
| L07 HSE induction register | Track individual training completion | HSE register | H, C | Course/version, visitor, completion, evidence, result, validity and expiry, attestation, site. |
| L08 Device declaration register | Inspect declared items and exits | Security / report | S, C | Visit, item category, description, masked serial, declared/inspected/returned/discrepant status and timestamps. |
| L09 Exceptions / approval queue | Assign and resolve blockers | Exceptions | S, R, H, C, A as policy allows | Type, visit/request, severity, reason, status, owner, approver, SLA, evidence, escalation, outcome. |
| L10 Cards / credentials inventory | Manage issuance and reconciliation | Reception / administration | R, A | Card ID masked as appropriate, site, state, assigned visit, last seen, maintenance, return/lost actions. |
| L11 Notification delivery queue | Diagnose invitation and message delivery | Notifications | C, A | Event, recipient masked, channel, attempts, provider response category, delivery state, time, retry if allowed. |
| L12 Integration event / job queue | Diagnose sync and provisioning | Integration detail | C, A | Correlation ID, operation, source/target, status, attempt, timestamps, error classification, authorized retry/reconcile. |
| L13 Audit log | Search immutable operational history | Audit | C, A, designated auditors | Actor, action, site, timestamp, outcome, module, target, reference, reason, correlation ID and filters. |
| L14 Users and service identities | Administer accounts | Administration / users | A | Identity, role, site, account status, MFA/federation status, last activity, invite/disable/role actions. |
| L15 Roles and permissions | Inspect least-privilege grants | Administration / roles | A | Role, scoped capabilities, assigned users, sensitivity, change history, view/edit with approval if required. |
| L16 Sites, zones and kiosks | Maintain operational estate | Administration / locations | A | Site, zone, status, timezone, kiosk/device ownership, health, policy assignments. |
| L17 Incidents and reconciliation queue | Manage mismatches and downtime | Operations / incidents | C, A; S/R for assigned tasks | Incident, affected site/dependency, severity, owner, timeline, pending reconciliation and closure evidence. |
| L18 Export jobs | Track report generation and access | Reports / exports | C, A, authorized report users | Report, filters, requester, state, timestamps, expiry, download/revoke actions. |

### 4.3 Detail pages

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| P01 Access request detail | Inspect source approval and visitor group | Select L01 row | S, R, C | Request ID, Odoo reference/version and last sync, company/host, site, window/zones, approved and current counts, individual visitors, source changes, audit, authorized actions. |
| P02 Individual visit detail | Coordinate end-to-end processing | Select visit / scan | S, R, H, C scoped | Summary, window, owner, current blockers, invitation, identity, HSE, devices, enrollment, arrival, credential, controller state, checkout, timeline and audit. |
| P03 Visitor profile | View reusable verified information | Select L06 row | S, R, H, C scoped | Name/company/contact, photo where permitted, masked verification reference/status, visit, HSE/device/consent histories, biometric enrollment status only, edit and merge-review. |
| P04 HSE training record | Review a training outcome | Open L07 row | H, C | Version, completion, assessment result, expiry, supporting evidence, attestor, history and remediation. |
| P05 Device declaration detail | Compare items at entry and exit | Open L08 row | S, C | Items and identifiers, declaration edits, inspection outcomes, discrepancies, resolution notes, chain-of-custody events. |
| P06 Exception case | Work through a documented exception | Open L09 row | S, R, H, C, A scoped | Reason, required evidence, risk, target, requester/owner/approver, policy, decision, conditions, expiry, timeline and next action. |
| P07 Card / credential detail | Track a physical credential | Open L10 row | R, A | Card status, site, assignment, grant/revoke operations, controller references, return/loss history. |
| P08 Integration detail | Diagnose one connector | Open D08 or L12 | C, A | Health and freshness, service capabilities, sync direction, mapped fields, failures, retries, last successful event, configuration link. Secrets never displayed. |
| P09 Integration event detail | Reconcile a specific operation | Open L12 row | C, A | Correlation/source IDs, idempotency reference, timestamps, sanitized payload metadata, attempts, failure, safe retry / reconciliation. |
| P10 Audit event detail | Establish who did what and why | Open L13 row | C, A, authorized auditor | Actor, action, target, outcome, site/time, before/after metadata as permitted, reason, linked case and correlation. |
| P11 Notification detail | Resolve a message delivery issue | Open L11 row | C, A | Event, template version, masked recipient, provider status, attempts, timestamps, sanitized failure, allowed retry. |
| P12 User / role detail | Review access and changes | Open L14/L15 row | A | Identity or role, site scope, grants, state, sessions where supported, change history and controls. |
| P13 Site / zone / kiosk detail | Manage operational configuration | Open L16 row | A | Site and timezone, device/site binding, health, policies, zones, connectivity, last check-in and audit. |
| P14 Incident detail | Coordinate outage and recovery | Open L17 row | C, A and assigned responders | Impact, start/end, affected queues, owner, timeline, workarounds authorized by policy, recovery and reconciliation checklist. |
| P15 Report detail | Analyze and export a report | Open report catalog | C, H, S, R, A as granted | Definition, scope, time zone, date filters, dimensions, data freshness, chart/table, exclusions, export and drill-down. |
| P16 Access grant / operation detail | Distinguish requested and confirmed access | Open visit access section | R, C, A scoped | Intended site/zone/window, authorization evidence, card, operation ID, provider acknowledgment, effective state, revocation and reconciliation. |

---

## 5. Visitor, public, mobile and kiosk surfaces

### 5.1 Public and mobile screens

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| V01 Invitation message / landing | Begin a named visit securely | Open delivered invitation | V | Rack Centre identification, limited visit/site/time information, expiring visit link, privacy statement, help and start/resume. |
| V02 Link validation / reauthentication | Prevent unauthorized link reuse | Open, resume or expired session | V | Link state, supported step-up verification, generic failure copy, contact/help and secure continuation. |
| V03 Identity verification | Collect provider-approved evidence | Wizard step 1 | V | Supported method selector, minimum necessary fields, consent/notice, provider status, retry and assisted alternative. NIN input is masked and never included in QR or logs. |
| V04 Visitor details | Confirm person and contact details | Wizard step 2 | V | Pre-filled source fields with provenance, allowed editable fields, contact validation and discrepancy escalation. |
| V05 Photo capture / upload | Obtain usable identification photo if required | Wizard step 3 | V | Accessible camera/upload control, preview, quality guidance, privacy notice, retake/remove and alternate assistance. |
| V06 Device declaration | Record items carried into site | Wizard step 4 | V | Explicit no-device option, add/remove items, type, description, required identifiers, review and discrepancy notice. |
| V07 Policy and consent | Record applicable acknowledgments and lawful processing choices | Wizard step 5 | V | Versioned terms, readable content, mandatory acknowledgments separated from optional consent, timestamp and withdrawal/help where applicable. |
| V08 HSE induction | Complete site-specific safety learning | Wizard step 6 | V | Accessible material/captions, progress, assessment if required, result, retry/assistance and validity notice. |
| V09 Review and submit | Validate complete submission | Wizard step 7 | V | Visit and profile summary, identity/HSE status, devices, policy versions, edit links, submission and errors. |
| V10 Submission receipt | Communicate next steps without implying access | Successful submission | V | Confirmation/reference, outstanding provider results, appointment instructions, QR state, contact and accessible download where permitted. |
| V11 Visit pass / QR | Present a visit-bound arrival token | Eligible visit / issuance | V | Short-lived signed or opaque QR, site/time, expiry, non-sensitive reference, refresh/reissue and help; never carry NIN or biometrics. |
| V12 Visit changed / canceled | Explain change and next step | Odoo change or cancellation | V | Limited update, effective time, status of current QR, contact, replacement invitation if authorized. |
| V13 Assisted completion / help | Route visitor to a person | Help, accessibility request, blocked step | V | Non-sensitive reason, contact, operating hours, location, privacy-safe reference and call-to-action. |
| V14 Checkout acknowledgment | Confirm a recorded departure | Checkout completion or notification | V | Visit reference, recorded time, card/device reconciliation outcome, unresolved-issue instructions and help. |
| V15 Recovery / unavailable link | Handle invalid, expired or unavailable sessions | Invalid token/network/provider failure | V | Generic explanation, retry if safe, reissue request without account enumeration, staff assistance. |

### 5.2 Kiosk screens

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| K01 Welcome / language / accessibility | Orient and launch a private kiosk session | Attract screen / tap | V, S assisting | Large scan/search controls, language if supported, accessibility and staff help, privacy notice, timeout. |
| K02 QR scan | Retrieve the intended visit securely | Scan selected | V, S | Scanner status, visual/audio feedback, timeout, rescan, manual assistance; token validity and replay check. |
| K03 Search with verification | Recover when QR is unavailable | Search selected | V, S | Minimal search criteria, rate limits, identity challenge/assistance, masked matches; never expose full directory or unrestricted results. |
| K04 Visit confirmation | Verify correct visit before processing | Valid token/match | V, S | Minimum masked name, site, date/window, confirm/not me, support. Clear data after session. |
| K05 Eligibility / blockers | Explain readiness without leaking information | Visit selected | V, S | Window, identity, HSE, devices, request status; only necessary next actions, staff escalation. |
| K06 Missing pre-check-in assistance | Offer accessible path for incomplete steps | K05 detects missing data | V, S | Resume mobile link where safe, assisted form, privacy partition, HSE path, wait/hold; no claim of completed checks. |
| K07 Device declaration / review | Record or confirm declared equipment | Missing/changed declaration | V, S | Item form, none option, confirmation, staff inspection and discrepancy handoff. |
| K08 Fingerprint preparation and notice | Obtain appropriate permission and explain enrollment | Eligible processing step | V, S | Purpose, lawful basis/notice, capture instructions, hygiene, accessibility alternative and help; never store raw print in kiosk UI. |
| K09 Fingerprint capture / progress | Guide provider-supported enrollment | Start capture | V, S | Device health, hand positioning, bounded attempts, progress, cancel, non-sensitive status. |
| K10 Fingerprint outcome | Show success or recovery | Provider returns result / timeout | V, S | Confirmed/pending/failed states, retry if allowed, assisted fallback; an uncertain outcome remains pending. |
| K11 Reception handoff | Direct visitor to staffed processing | Arrival and prerequisites complete | V, S | Queue/reference, where to go, remaining steps, accessibility assistance and session reset. |
| K12 Check-in complete | Confirm recorded check-in only | Backend confirms check-in | V | Recorded status, next steps, card or escort instructions, privacy-safe reference, auto-clear; distinguish access pending. |
| K13 Checkout method | Start departure workflow | Checkout selected | V, S | QR scan; fingerprint only if supported and approved; assisted lookup; accessible help. |
| K14 Checkout review / reconciliation | Verify visit and unresolved items | Checkout match | V, S, R | Masked visitor, check-in time, declared devices, return-card instructions, pending discrepancy and staff handoff. |
| K15 Checkout result | Show recorded/pending departure | Checkout processed | V, S | Confirmed timestamp or pending state, unresolved card/access revoke, receipt/help, auto-reset. |
| K16 Privacy reset / timeout | Protect shared-terminal data | Inactivity, cancel or completion | V | Warning, continue/end, secure session termination, cached-media clearing, return to welcome. |
| K17 Kiosk unavailable / maintenance | Safely route around faults | Connectivity, scanner, provider or device failure | V, S, A | Non-sensitive fault message, help, site status and staff-managed maintenance indication; no administrative secrets. |

### 5.3 Staff authentication and session surfaces

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| AU01 Staff sign-in | Authenticate staff | Open protected workspace | S, R, H, C, A | Approved Entra federation and/or password entry per policy, help, privacy, generic errors. |
| AU02 MFA challenge / enrollment | Verify staff according to policy | Sign-in or privileged action | S, R, H, C, A | Approved factor, accessible fallback, recovery/support, timeout. |
| AU03 Account recovery | Recover access without account enumeration | Forgot password or federation recovery | S, R, H, C, A | Approved recovery channel, generic confirmation, rate limit and support. |
| AU04 Session expiry / step-up | Protect shared and privileged operations | Session idle/expiry or sensitive action | S, R, H, C, A | Reauthentication, unsaved-work notice, safe return, sign-out. |
| AU05 Access denied | Prevent unauthorized data access | Policy denies route/action | S, R, H, C, A | Generic explanation, relevant site context only, request-access/help and audit reference. |

---

## 6. Forms and wizard flows

### 6.1 Forms and operational interactions

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| F01 Visitor search | Find a legitimate scheduled visit | Security/reception search | S, R | Site, date, name/reference; masked results, selection and access checks. |
| F02 Request amendment | Propose corrections to an approved request | Request detail | C, authorized staff | Source reference, allowed changes, reason, authority, Odoo synchronization/approval status; no silent local approval. |
| F03 Batch additional visitors | Request additional people under an approved group | P01 / exception | S, R, C authorized | Existing request, original/current counts, named visitor details, window, reason, evidence, authorization decision and notification preference. |
| F04 Visitor profile correction / duplicate review | Correct data without merging identities unsafely | Profile or verification discrepancy | S, R, C authorized | Source/new values, provenance, evidence, review/approval, link to related visits, audit. |
| F05 Identity manual-review request | Route unresolved identity | Provider failure or discrepancy | S | Verification reference, non-sensitive failure category, evidence pointer, reason, assigned reviewer; no raw ID copy by default. |
| F06 Device declaration / inspection | Document carried items | Pre-check-in or arrival | V, S | Item type, description, serial if required, none option, inspection status, discrepancy reason and timestamps. |
| F07 HSE attestation / remediation | Record authorized training evidence | Training record | H | Course/version, evidence reference, date/expiry, attestor, reason; server checks validity and authorization. |
| F08 Fingerprint enrollment initiation | Start supported provider capture | Eligibility completed | S, V assisted | Notice, device/site, provider enrollment reference, operator, purpose, accessible alternate pathway. |
| F09 Reception card assignment | Bind a card to an eligible visit | Reception queue | R | Available card, visitor and site, authorized zones/window, dependencies, provisioning acknowledgement and pass-print option. |
| F10 Access exception request | Request review, not bypass | Blocked visit / incident | S, R, C | Type, reason, risk, scope, evidence, duration, owner, proposed controls, assigned approver. |
| F11 Exception decision | Approve/deny within delegated policy | Pending case | C, designated approver | Evidence, non-waivable controls, decision, reason, conditions, time limit, independent approval and audit. |
| F12 Checkout / reconciliation | Complete departure and recover assets | Kiosk or staff checkout | S, R | Visit, departure time, card return, device comparison, outstanding issues, revoke operation and recorded/pending outcome. |
| F13 Manual occupancy reconciliation | Resolve uncertain onsite state | Overdue, outage or discrepancy | C, S, R authorized | Evidence source, observed time, prior status, reason, reviewer, follow-up and non-destructive audit. |
| F14 Invitation reissue | Send new scoped invitation | Failed/expired invitation | C, R authorized | Confirm masked destination, valid visit, revoke or invalidate earlier token per policy, message and delivery status. |
| F15 Report filters / export request | Produce authorized analysis | Report detail | S, R, H, C, A as permitted | Date/timezone, site, fields, format, purpose if required, sensitivity, async export and expiry. |
| F16 Integration configuration | Set up approved external connection | Connector settings | A | Endpoint/environment, mapping, credential reference stored in approved secret store, health thresholds, permissioned test and audit. |
| F17 Staff account / role assignment | Provision or remove staff access | User detail | A | Identity, role, scoped sites, validity, MFA/federation status, independent review where needed. |
| F18 Policy / template configuration | Manage versioned rules and communications | Administration | A; H for approved HSE content | Version, effective date, audience/site, draft/review/publish, preview, previous version and audit. |
| F19 Incident / provider failure | Escalate degraded operations | Alert or staff report | C, A | Scope, severity, affected service, owner, chronology, approved fallback, reconciliation plan and closure. |
| F20 Lost card / discrepancy | Record unresolved physical asset | Checkout or inventory | R, S | Credential/item, incident, visit, observed time, revoke/disable request, owner, follow-up, audit. |

### 6.2 Wizards

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| W01 Remote pre-check-in | Complete required preparation | Invitation | V | V03→V04→V05→V06→V07→V08→V09→V10; accessible progress, autosave server-side when permitted, resume, validation, help. |
| W02 Onsite assisted check-in | Complete missing preparation and arrive safely | K05 blocker / no pre-check-in | V, S | Match → confirm identity → missing fields/devices → HSE → biometric if required → handoff; explicit pending/failure states. |
| W03 Batch visitor exception | Process extra visitors with authorization | Additional arrival | S, R, C | Select valid request → verify person → enter reason → obtain approval → create visit → issue invitation/QR → normal checks. |
| W04 Card issuance / access | Issue only authorized, confirmed access | Reception handoff | R | Validate prerequisites/window → choose available card → request controller operation → await confirmed acknowledgement → handover/print. |
| W05 Checkout | Record departure and reconcile items | K13 or staff | V, S, R | Match visit → return/verify card and devices → submit departure → request revocation → show confirmed/pending and follow-up. |
| W06 Provider recovery / reconciliation | Resolve uncertainty after outage | Integration restored / failure queue | C, A | Identify affected operations → query authoritative state → compare → safe retry or human decision → resolve and audit. |
| W07 Returning visitor | Reuse only valid evidence | Identified prior profile | V, S, R | Match and verify → confirm profile → check current request/window → evaluate HSE/biometric validity → update devices → normal check-in. |
| W08 Administrative setup | Configure site and services safely | New site / deployment | A | Site/timezone → roles → source mappings → HSE/identity policies → credential and kiosk setup → connection tests → review/publish. |

---

## 7. Modal, drawer, confirmation and feedback inventory

### 7.1 Modals and drawers

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| M01 Visitor quick view drawer | Inspect minimum visit details without losing queue | Select row quick view | S, R, H, C | Masked identity, status, blockers, scoped actions, detail link. |
| M02 Request quick view drawer | Review source request and visitor count | Request row | S, R, C | Odoo reference/status, window, site, counts, detail link. |
| M03 Scanner / camera permission dialog | Request device permission and help | Start scan/photo | V, S | Purpose, browser permission instructions, supported fallback; no coercive wording. |
| M04 Identity discrepancy dialog | Prevent incorrect matching | Identity mismatch | S, R | Masked comparison, source provenance, hold, manual-review request; no override of a failed provider result. |
| M05 Provider status drawer | Explain pending or failed external operation | Status badge | S, R, C, A scoped | Status, freshness, sanitized error, correlation, responsible team, next safe step. |
| M06 Device item editor | Add or revise declaration | Add/edit item | V, S | Type, description, identifier, save/cancel, validation, change reason if required. |
| M07 HSE content / assessment viewer | Provide training and status | Start/review training | V, H | Accessible content, version, progress, assessment, evidence, close/resume. |
| M08 Fingerprint help dialog | Guide capture or alternate process | Enrollment help/failure | V, S | Instructions, retry limit, device state, accessibility support and policy-approved alternative. |
| M09 Card selection dialog | Select eligible physical credential | Assign card | R | Available cards by site, masked identifier, conflicts, confirmation and controller status. |
| M10 Exception request / review drawer | Capture and review deviation | Blocker / exception queue | S, R, H, C | Reason, scope, evidence, expiry, approver, history, approve/deny only if authorized. |
| M11 Audit event drawer | Inspect contextual event | Activity row | C, A, authorized auditor | Actor, action, outcome, reason, time, target, correlation, full detail link. |
| M12 Notification preview | Review message without exposing secrets | Template / delivery detail | A, C authorized | Rendered sanitized preview, template version, recipient masking, accessibility and channel. |
| M13 Report export dialog | Confirm permitted export scope | Export | Authorized report user | Selected filters, fields, format, sensitivity, expiry, create job/cancel. |
| M14 Session-timeout dialog | Protect active sessions | Idle threshold | V, S, R, H, C, A | Countdown, continue securely, end session, safe unsaved-state handling. |
| M15 Filter and column drawer | Focus large datasets | List/report filter control | Staff with page access | Accessible filters, columns, clear/apply, saved view if allowed; no unapproved field exposure. |
| M16 Conflict / reconciliation drawer | Compare local intent to provider state | Recovery queue | C, A | Side-by-side source timestamps, authoritative status, operation ID, evidence, safe resolution options. |
| M17 Pass print preview | Confirm non-sensitive pass contents | Print pass | R | Visitor/visit scope, site, permitted validity, print state, reprint audit. |
| M18 Help / escalation drawer | Route user to correct staff | Any help action | V, S, R, H, C, A | Context, reference, channel, privacy guidance and accessible contact. |

### 7.2 Confirmation dialogs

Each includes the affected target and site, consequences, explicit action/cancel, reason where required, processing state and audit outcome. Disable duplicate submissions while an operation is pending; do not claim success until confirmed.

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| C01 Submit pre-check-in | Confirm data and acknowledgments | W01 review | V | Visit summary, declaration, submit/cancel, pending provider warning. |
| C02 Add extra visitor | Prevent unapproved additions | W03 submission | S, R, C | Request, visitor, reason, required approval, submit request; no grant. |
| C03 Approve / deny exception | Ensure accountable decision | F11 decision | Authorized approver | Scope, limits, evidence, reason, non-waivable checks, independent review. |
| C04 Issue / replace invitation or QR | Avoid conflicting valid tokens | F14 | R, C | Visit, masked recipient, token invalidation policy, confirm. |
| C05 Assign / replace card | Prevent wrong-card issue | W04 | R | Person, card, site, window, authorization and provisioning pending state. |
| C06 Grant / revoke access | Confirm a sensitive controller operation | Explicit action | R, C, A authorized | Scope, reason, operation/reference, provider confirmation and retry-safe state. |
| C07 Complete checkout | Record departure and outstanding items | W05 | V, S, R | Visit, departure time, card/device status, unresolved issues, confirm. |
| C08 Cancel / amend request | Surface source-of-truth and consequences | P01 action | C authorized | Odoo synchronization, affected visits, invitations, access revocation and required approval. |
| C09 Mark HSE complete / invalidate | Guard manual attestation | F07 | H authorized | Evidence, course version, validity, reason, authorized attestor. |
| C10 Retry or reconcile integration operation | Avoid unintended duplicates | P09 | C, A authorized | Prior attempts, known/unknown provider outcome, safe retry / query, idempotency, confirm. |
| C11 Disable user / change role | Prevent inadvertent access loss or privilege escalation | F17 | A | Affected user, roles/sites, sessions, approval and reason. |
| C12 Publish / roll back policy or template | Prevent unreviewed changes | F18 | A, H authorized | Version, effective scope, consequences, approval and audit. |
| C13 Close incident / reconcile occupancy | Preserve operational evidence | F13/F19 | C authorized | Evidence, unresolved tasks, timestamp, reason, reviewer. |
| C14 End kiosk session / discard changes | Protect privacy without silent data loss | Timeout / cancel | V | What is discarded, end/continue, automatic secure reset. |
| C15 Export / revoke export | Control sensitive downloads | F15/L18 | Authorized user, A | Filters, fields, expiry, reason, destination/access and confirmation. |
| C16 Mark card lost / disable | Stop further use and create follow-up | F20 | R, A authorized | Card, visit, controller disable request, unresolved status, incident. |

---

## 8. States, notifications and feedback

### 8.1 Error and blocked states

All errors need accessible text, clear recovery, a reference for staff and no sensitive values. Use inline field errors for correctable validation; page or banner states for global problems; distinguish pending from failed. Prevent disclosure of whether a person exists via public search or recovery.

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| E01 Invalid / expired / used token | Protect visitor session | Token invalid or expired | V | Generic message, reissue/help, no visitor data. |
| E02 Incomplete or invalid form | Enable correction | Validation fails | V, S, R, H, C, A | Field labels, focusable error summary, preserved input, correction hints. |
| E03 Request unapproved / canceled | Prevent unauthorized entry | Source state not approved | V, S, R, C | Hold, source status/freshness, notify responsible staff, no grant. |
| E04 Expired / premature window | Prevent out-of-window access | Server-time validation | V, S, R, C | Site-local window, current time, hold and approval/rebooking path; no silent extension. |
| E05 Identity failed / mismatch | Prevent false verification | Provider failure or mismatch | V, S | Neutral message, bounded retry, support/manual-review request, no verified label. |
| E06 Identity provider unavailable / pending | Preserve uncertainty | Timeout, outage or asynchronous result | V, S, C | Pending/unavailable label, correlation, retry guidance and hold. |
| E07 HSE incomplete / expired / failed | Prevent unqualified access | Eligibility validation | V, H, S, R | Missing requirement, complete/retrain, authorized review or hold. |
| E08 Fingerprint unavailable / failed | Route to safe alternative | Capture/device/provider failure | V, S, R | Retry within policy, device help, accessible alternative request, hold where required. |
| E09 Device mismatch / undeclared item | Resolve equipment discrepancy | Entry/exit inspection | V, S, C | Matched item detail, discrepancy case, hold/escalation, audit. |
| E10 Odoo offline / stale approval | Prevent reliance on unknown source state | Sync failure / freshness threshold | S, R, C, A | Last verified time, affected requests, incident, controlled policy fallback or hold; never silently treat stale as current. |
| E11 Card conflict / unavailable | Prevent duplicate assignment | Inventory conflict | R | Card and site, alternative eligible card, refresh, escalation. |
| E12 Provisioning failure / unknown outcome | Prevent mistaken access claims and duplicate grants | Controller error / timeout | R, C, A | Failed versus unknown state, correlation, query/reconcile first, no handover claiming access active. |
| E13 Checkout / revocation pending | Surface unresolved departure/access | Controller down or asset missing | V, R, S, C | Recorded departure separately from access revoke status, owner, next action, incident link. |
| E14 Duplicate visitor / wrong match | Avoid identity or record corruption | Search/match conflict | S, R | Masked comparison, hold, supervisor review; no automatic merge. |
| E15 Delivery failed | Recover failed invitation | Provider rejects / bounces | R, C, A | Masked recipient, safe failure category, authorized correction/reissue, audit. |
| E16 Permission denied / session expired | Protect sensitive resources | Invalid permission/session | Staff | Safe redirect, reauthenticate/request access, no resource details. |
| E17 Kiosk scanner / network unavailable | Redirect safely | Device fault | V, S | Assistance, approved search, no cached sensitive content, device status. |
| E18 Data conflict / stale version | Avoid overwriting concurrent changes | Source changed or write conflict | S, R, C, A | Compare authorized fields, latest revision, reload, reconcile with evidence. |
| E19 Export unavailable / denied | Avoid unauthorized release | No permission, generation error or expired link | Authorized staff | Reason safe to show, new request if allowed, support/reference. |
| E20 General outage / unexpected error | Degrade safely | Server, network or unknown fault | All | Non-sensitive explanation, preserve only safe draft, incident/reference, retry only when safe. |

### 8.2 Empty states

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| EM01 No scheduled visits | Explain empty queue | No results in site/date scope | S, R, C | Scope, refresh/as-of, change filters, authorized search. |
| EM02 No matches after filters | Support discovery without implying missing records | Filtered list empty | Authorized staff | Active filters, clear filters, accessible guidance. |
| EM03 No approved request found | Prevent unsupported walk-in creation | Search has no eligible result | S, R, C | Generic hold, contact host/request owner, approved exception route only. |
| EM04 No declared devices | Capture intentional none versus missing | Device form | V, S | Explicit none selection, confirmation and edit option. |
| EM05 No prior history | Explain a new profile | New visitor | S, R, H, C | Profile state, current visit, no inference of verification. |
| EM06 No pending exceptions / incidents | Show queue is clear | Queue empty | C, S, R, A | Scope, last refreshed time, incident creation if authorized. |
| EM07 No HSE records | Route to required induction | Empty training history | V, H, S | Requirement, start/assign training, no assumed compliance. |
| EM08 No available cards | Identify inventory shortage | Card selection empty | R | Site scope, stock status, supervisor escalation; no arbitrary alternative. |
| EM09 No report data / exports | Explain scope and freshness | Report query returns none | Authorized staff | Time range, filters, data freshness, change scope if permitted. |
| EM10 No integration events | Clarify quiet period | Event queue empty | C, A | Time range, connector health and last sync, not proof of successful operation. |

### 8.3 Success and intermediate states

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| SU01 Invitation queued / delivered | Distinguish sent intent from actual delivery | Invitation operation / provider receipt | R, C | Queued/sent/delivered status, masked destination, reference. |
| SU02 Identity verified | Show confirmed provider outcome | Verified callback / query | V, S | Verified status, timestamp, minimal reference, next step; no raw identifier. |
| SU03 HSE completed | Confirm recorded valid course result | Course/attestation accepted | V, H | Course/version, completion, expiry if known, next step. |
| SU04 Pre-check-in submitted | Confirm submission without promising access | Server accepts W01 | V | Reference, pending checks, arrival instructions, QR status. |
| SU05 QR ready | Enable arrival | Eligible token issued | V | Token, validity, refresh/help and limited visit context. |
| SU06 Arrival recorded | Confirm operational arrival only | Arrival save | V, S | Timestamp, queue handoff and remaining checks. |
| SU07 Enrollment confirmed | Confirm provider actually enrolled | Provider acknowledgment | V, S | Status, timestamp and next step; no biometric data. |
| SU08 Check-in recorded | Confirm operational check-in | Backend confirms | V, S, R | Time, site, remaining access/card state. |
| SU09 Access active | Confirm external system grant | Controller confirms intended grant | R, C | Site/zones/window, card reference, acknowledged time; no inferred grant on request submission. |
| SU10 Checkout recorded | Confirm departure but expose remaining revocation | Departure accepted | V, S, R | Departure time, card/device status, access revoked or pending. |
| SU11 Exception decision recorded | Confirm approved/denied decision | F11 completed | Requester, approver | Decision, scope/expiry, remaining mandatory checks, reference. |
| SU12 Integration recovered / reconciled | Close incident after authoritative comparison | W06 complete | C, A | Evidence, resolved/remaining count, last successful sync and owner. |
| SU13 Export ready | Offer controlled report download | Export job complete | Authorized requester | Expiring scoped link, filter summary, sensitivity and audit. |

### 8.4 Notification types

Every notification has a trigger, role and components. Channels are proposed, subject to configured provider, consent, verified destination and policy. Delivery is an independent state: queued, sent, delivered if provider supports it, failed, suppressed or unknown. Do not place NIN, biometrics or detailed sensitive reasons in notifications.

| ID / name | Purpose | Trigger | Recipient / role | Key components |
|---|---|---|---|---|
| N01 Visit invitation | Begin pre-check-in | Approved named visit created | V; email/SMS if approved | Site/time, secure expiring link, help, privacy notice. |
| N02 Invitation reminder | Encourage completion | Configured pre-visit threshold | V | Minimal reminder, valid link/reissue path, suppression after cancellation. |
| N03 Invitation delivery failure | Prompt recovery | Delivery failure/bounce | R, C | Masked destination, visit reference, failure category and action. |
| N04 Request changed / canceled | Prevent use of obsolete authorization | Confirmed source change | V, S, R, C as relevant | Changed site/window/status, safe action, token/access implications. |
| N05 Pre-check-in submitted | Confirm receipt | Submission recorded | V; optionally R | Reference, pending checks, instructions; no access promise. |
| N06 Identity action required | Enable remediation | Failed/pending verification | V, S | Generic status, secure link/help, no raw NIN. |
| N07 HSE action / expiry | Prompt training | Missing or approaching expiry | V, H | Course, due/expiry, secure action, site scope. |
| N08 Arrival / reception handoff | Coordinate processing | Arrival recorded | R, optionally host | Limited visitor/site/reference and queue link. |
| N09 Extra visitor approval requested | Route exception | F03 submitted | Authorized approver | Request reference, reason category, scope and secure case link. |
| N10 Exception approved / denied / expired | Close approval loop | Decision or expiration | Requester, assigned S/R/C | Outcome, conditions/expiry, case link, remaining controls. |
| N11 Enrollment / access failure | Prompt operational recovery | Provider error/unknown outcome | S, R, C | Non-sensitive status, site, correlation, assigned next step. |
| N12 Access grant / revocation result | Track controller acknowledgment | Confirmed or failed operation | R, C | Visit reference, effective state/window, correlation and follow-up. |
| N13 Overdue checkout / occupancy discrepancy | Resolve safety risk | Threshold or discrepancy | S, R, C | Visit reference, elapsed time, last reliable event, escalation. |
| N14 Card or device discrepancy | Initiate asset follow-up | Lost/unreturned/mismatched item | S, R, C | Masked item, visit reference, owner, incident link. |
| N15 Integration degradation / recovery | Coordinate incidents | Health threshold, restoration | C, A | Connector, site, severity, first/last observed, incident and reconciliation link. |
| N16 Administrative/security event | Surface privilege or policy changes | Sensitive change or suspicious event | A, security owner | Actor, action, affected scope, time, audit link. |
| N17 Export ready / expired | Manage report delivery | Job completes / link expires | Authorized requester | Scoped link or expiry notice, report name and retention. |
| N18 Checkout receipt | Communicate departure | Recorded checkout | V | Time, unresolved items or assistance instructions; no sensitive access details. |

---

## 9. Reporting, analytics and definitions

Reports use scoped authorization, explicit site/timezone, date range, source freshness, inclusion/exclusion rules, drill-down and controlled export. Counts must distinguish unique people, visits and requests. Avoid treating provider request submission as confirmed success.

| ID / report | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| R01 Visits by date | Measure scheduled, arrived, checked-in and departed visits | Report catalog | C, S, R | Time series, site/date filters, status breakdown, table, export. |
| R02 Visitors by company | Understand organization demand | Report catalog | C | Company, unique visitors, visits, site/date, authorized drill-down. |
| R03 Visits by host | Understand host activity | Report catalog | C | Host, visits/statuses, site/date, privacy-scoped drill-down. |
| R04 Site / LGS1 / LGS2 activity | Compare site activity | Report catalog | C | Site, visit counts, arrival/departure, time window, filter. |
| R05 Onsite occupancy | Support safety and reconciliation | Dashboard / report | C, S | As-of roster/count, uncertain records, expected exit, data freshness; not a substitute for a certified muster system unless approved. |
| R06 HSE compliance | Identify missing or expired training | HSE / reports | H, C | Required course/version, valid/expired/pending counts, validity reference date, exclusions. |
| R07 Device register | Reconcile declared equipment | Security / reports | S, C | Visit, item type, masked identifier, entry/exit inspections, discrepancies. |
| R08 Pre-check-in funnel | Identify friction | Reports | C | Invited, opened if measured, started, submitted, verified, drop-offs, cohort/time and denominator. |
| R09 Check-in processing time | Improve operational handoff | Reports | C, R | Defined arrival→recorded check-in duration, median/percentiles, site/time, exclusions and pending cohort. |
| R10 Overdue checkout | Escalate unconfirmed departures | Operations | C, S, R | Expected exit, elapsed time, actual state/uncertainty, owner and case. |
| R11 Exceptions and approvals | Review risk and workload | Reports | C, A, designated risk reviewer | Type, decision, duration, actor, reason category, site, policy/version. |
| R12 Identity / enrollment outcomes | Monitor process without exposing identifiers | Reports | C, A, security owner | Aggregated verified/pending/failed, provider, failure category, retries; no raw NIN/biometric. |
| R13 Card lifecycle | Track physical credentials | Reception / reports | R, C, A | Issued, returned, lost, disabled, stale assignments and controller reconciliation. |
| R14 Integration reliability | Track service operations | Integrations / reports | C, A | Sync freshness, failures, queue age, retry and reconciliation rates, source-specific timestamps. |
| R15 Invitation delivery | Improve communication | Reports | C, A | Queued, sent, delivered where known, bounced, failed, channel and cohort. |
| R16 Audit / privileged actions | Support governance | Audit / reports | A, designated auditor | Actor, action, site, result, reason, timestamps, immutable references and export controls. |
| R17 Data access / retention | Support privacy operations | Administration | A, privacy officer if granted | Access events, retention policy, deletion/hold jobs, status and exceptions. |
| R18 Access provisioning reconciliation | Detect phantom / stale grants | Operations / reports | C, A | Intended vs provider-confirmed grants/revokes, unknown outcomes, discrepancies and owner. |

**Metric definitions:** Visitors today = distinct people with scheduled visits in the selected site-local calendar day, with visit counts separately shown. Onsite = qualifying recorded arrivals/check-ins not yet confirmed departed, plus a separate uncertain count. Pending checkout = visits whose expected departure has elapsed without a confirmed checkout, with timezone and threshold displayed. Pre-check-in completion rate = submitted eligible visits / invited eligible visits for an explicitly selected cohort; show pending and excluded records. Average check-in time = elapsed time from recorded arrival to recorded check-in for completed visits in scope, excluding unresolved visits and clearly reporting exclusions; use median and percentiles alongside the mean. Definitions and thresholds require owner approval.

---

## 10. Settings and integration inventory

### 10.1 Administration and configuration

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| S01 Staff accounts | Manage identities and lifecycle | Administration | A | Invite/federate, role/site scope, disable, session policy, audit. |
| S02 Roles and permissions | Enforce least privilege | Administration | A | Capability matrix, site scope, sensitive-action approval, review history. |
| S03 Sites, zones and operating hours | Define physical scope | Administration | A | Site/timezone, zones, hours, approved access windows, HSE requirements. |
| S04 Kiosks and peripheral devices | Manage shared device estate | Administration | A | Site binding, scanner/reader health, kiosk lock, timeout, remote disable and audit. |
| S05 Identity verification policy | Set approved methods and escalation | Administration | A, security owner | Provider, fields, retry/timeout, permitted fallback, masking, retention and audit. |
| S06 Biometric policy | Manage enrollment conditions | Administration | A, security/privacy owners | Provider, notice, authorized use, fallback, retention/deletion evidence and reuse rules; no raw template viewer. |
| S07 HSE content and validity | Maintain current induction | Administration / HSE | A, H authorized | Versioned course, accessibility, assessment, pass/expiry policy, review/publish. |
| S08 Notification templates | Govern outgoing communications | Administration | A | Channel, template versions, allowed variables, localization, preview, approval and suppression rules. |
| S09 Visitor data and retention | Govern sensitive information | Administration | A, privacy owner | Field access, masking, retention by record type, deletion holds, consent records, export controls. |
| S10 Access and exception policy | Configure eligibility and approvals | Administration | A, security owner | Non-waivable checks, approver roles, site/zone/window restrictions, exception expiry, separation of duties. |
| S11 Session / security settings | Protect staff and public sessions | Administration | A | Authentication methods, MFA, timeout, recovery, kiosk controls, session revocation. |
| S12 Reporting and export policy | Control metrics and release | Administration | A | Report access, definitions, thresholds, formats, download expiry and audit. |
| S13 Audit / alert policy | Ensure operational visibility | Administration | A | Event categories, alert thresholds, retention, read/export permissions and monitoring. |
| S14 Integration configuration | Manage provider connections | Administration | A | Environment, secret references, mappings, webhooks, health threshold, safe test and version history. |
| S15 Accessibility / language settings | Support usable channels | Administration | A | Supported languages, kiosk assist settings, content alternatives and contact channels. |

### 10.2 Connector pages and contracts

| ID / name | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| I01 Odoo SH requests | Ingest authoritative approved requests and updates | Connector detail / sync | C, A | Source status/version, mapping, last successful sync, cancellation/amendment events, backlog and conflict queue. |
| I02 Identity verification provider | Track identity verification | Pre-check-in / connector detail | S, C, A scoped | Transaction reference, pending/verified/failed, bounded retry, callback verification, privacy controls. |
| I03 BioStar 2 | Track enrollment and supported biometric operations | Enrollment / connector detail | S, R, C, A scoped | Device health, operation reference, enrollment status, capability and failure; no raw templates. |
| I04 HID Manager | Track identity/credential operations where supported | Credential flow / connector detail | R, C, A | Supported operations, subject mapping, state, acknowledgments, failures and reconciliation. |
| I05 Kantech | Track controller access operations where supported | Access flow / connector detail | R, C, A | Site/zone mapping, desired and confirmed state, provider acknowledgment, event and revoke status. |
| I06 Notification delivery provider | Track outbound messaging | Invitation / notification queue | C, A | Channel, template, attempt, delivery receipt where available, suppression and retry. |
| I07 Staff identity provider | Manage federation and session health | Staff sign-in / admin | A | Entra connection if approved, claims/role mapping, health, sign-in errors and recovery. |
| I08 Connector event and retry console | Resolve asynchronous operations safely | Failure/backlog | C, A | Authenticated events, validated payloads, correlation, dedupe, idempotency, attempts, backoff, dead-letter and audit. |

**Integration invariants:** Authenticate and verify callbacks; validate and deduplicate provider events; bind each operation to the correct visit, site and source version. Persist intent and idempotency keys before external effects. On timeout or ambiguous outcomes, query the provider and reconcile before retrying. Revalidate current authorization, approval, window and visit state at execution time, including queued retries. Revocations/cancellations must be prioritized and visibly unresolved until acknowledged. Never put credentials, raw NIN, biometric samples or full identity payloads in operational logs.

---

## 11. Complete user journeys

Each transition below is a proposed contract: actual connector behavior, approvals and policy must be validated before development.

### 11.1 Primary: approved visit to checkout

| Step | Actor / surface | Trigger and action | Guard and outcome / next owner |
|---|---|---|---|
| 1. Odoo approval | Odoo → I01, P01 | Approved request is ingested with source ID, revision, site/window, host and named visitors. | Validate authenticity, mapping, approval and freshness; record per-visitor visits and sync evidence. Invalid/stale data goes to reconciliation, not access. |
| 2. Invitation | System → V01, N01 | Create visit-scoped invitation and dispatch via approved channel. | Persist issuance and delivery separately. Token is scoped, expiring and revocable; failure goes to N03/F14. |
| 3. Pre-check-in | V → W01 | Complete identity, details, photo, devices, policy and HSE, review and submit. | Track each check independently. Provider pending/failed is not verified. A submitted form is not authorization. |
| 4. QR ready | System → V11 | Issue an eligible, short-lived, opaque or signed arrival token under policy. | QR references the visit only; it contains no NIN, biometric or unrestricted personal details. Expiry/revocation checked on use. |
| 5. Arrival | V/S → K01–K05 | Present QR or use approved assisted search; confirm correct visit and record arrival. | Recheck source approval, window, site, identity, HSE and applicable rules. Any blocker routes to queue/exception; no auto-grant. |
| 6. Device review | V/S → K07, F06 | Confirm declared items and perform required inspection. | Record discrepancies and hand off for resolution. |
| 7. Fingerprint enrollment | V/S → K08–K10 | Provide notice and perform supported enrollment where required. | Verify provider acknowledgment and authorized enrollment status; retries/fallback follow policy. No raw sample stored by UI. |
| 8. Reception | R → D03, W04 | Inspect eligibility and assign an available card/pass. | Validate current visit/site/window and role; verify card availability and all mandatory prerequisites. |
| 9. Access granted | Controller → P16 | Send authorized grant and await controller response. | Active only on verified acknowledgment of correct site, zone and window. Timeout is unknown, not success; reconcile before retry. |
| 10. Onsite | C/S/R → D07, P02 | Monitor visitor, incidents and expected exit. | Show freshness and uncertain presence; source cancellation or expiry triggers authorized revoke workflow. |
| 11. Checkout | V/S/R → W05 | Match visit, reconcile card and devices, record departure and request revocation. | Departure and controller revocation are separate statuses. Pending revoke or missing assets remain assigned to an owner until resolved. |
| 12. Close and audit | System/C → P02, P10, R18 | Record outcomes, notify appropriate parties and reconcile external state. | Append actor/source/time/reason/correlation; apply approved retention and privacy policy. |

### 11.2 Additional visitor arrives
1. S or R locates the existing approved request and confirms current source revision, location, window and original/current count (P01, W03).
2. Capture the additional person's minimum details, reason and supporting evidence. Place them in **approval pending**, not in an approved or active state.
3. Route to the authorized approver and, if required, Odoo. A local exception cannot fabricate an Odoo approval. A denied or timed-out request remains on hold.
4. After the required approval is confirmed, create a uniquely linked visit, issue a scoped invitation/QR, and process identity, device, HSE and biometric requirements normally.
5. Record the original count, updated count, requester, approver, source reference, timestamps and decision. Any duplicate or changed request opens a conflict case.

### 11.3 Visitor skips pre-check-in
1. S searches by minimum criteria or scans the invitation; validate the request and person using the approved method.
2. Show missing requirements, not a generic success. Offer accessible mobile continuation or private staffed assistance.
3. Complete identity verification, visitor details/photo if required, device declaration, policies and HSE onsite. Capture fingerprint only after permitted prerequisites.
4. If a dependency is unavailable or the visitor cannot complete a non-waivable control, hold and route to the approved exception/alternative process; never mark a failed check as passed.
5. Continue to reception and controller-confirmed access only after applicable requirements are met.

### 11.4 Odoo offline or stale
1. I01 and D08 display service degradation, last successful source sync, affected sites and an incident. Existing data is labeled with freshness.
2. Do not invent approvals or assume a cached approval remains valid. Default to holding new access and escalating unless an approved, time-bounded, documented offline procedure explicitly allows a specific action.
3. Capture only authorized intents; mark them pending and do not generate a confirmed access outcome. Source changes, revocations and expiration remain material risks.
4. On recovery, compare each request and pending operation against current Odoo state, resolve conflicts, revalidate policy/window and only then perform permitted actions. Record affected visits, decisions and reconciliation evidence.

### 11.5 NIN verification failure
1. V receives a neutral, non-enumerating failure or pending message; S sees the permitted failure category, not raw NIN.
2. Allow bounded retry for correctable inputs and offer staff assistance. Distinguish mismatch, provider outage, timeout and definitive failure.
3. Route to authorized manual review or another approved identity method only if policy permits; record evidence, reviewer and result separately from provider verification.
4. Keep identity unverified and access on hold until an approved method succeeds. Do not copy full identifiers into notes, QR, messages or audit logs.

### 11.6 Fingerprint enrollment failure
1. Distinguish device unavailable, capture quality, provider rejection and unknown outcome; show K10 and record correlation and limited attempts.
2. Offer accessible, policy-approved alternative or staff help. Do not force repeated attempts or assume a disability exception is automatically approved.
3. An authorized reviewer determines the alternative, conditions and expiry; if none is approved, hold entry. Never assert enrollment success without provider acknowledgment.
4. If the result is unknown after timeout, query the provider before retrying to avoid duplicate enrollment; record reconciliation.

### 11.7 Expired or premature access window
1. Validate against trusted server time, request revision, site timezone and allowed window at scan, check-in and actual grant.
2. Show the window and safe next step to staff; hold entry and prevent granting under the old window.
3. Request a new Odoo approval/amendment or another explicitly authorized exception according to policy. Approval must state site, zones and new expiry and cannot override non-waivable checks.
4. Once the authoritative change is confirmed, invalidate/reissue tokens as needed, rerun eligibility and process reception normally. Audit the prior window and decision.

### 11.8 Returning visitor
1. Match and reverify identity using an approved method; resolve ambiguous matches manually rather than auto-merging.
2. Confirm current contact details and request; prior profile, HSE record or fingerprint status does not itself confer access.
3. Reuse only evidence still valid for the current site, purpose and policy; refresh photo, devices, HSE or biometric enrollment where required.
4. Perform current approval/window and controller checks; maintain distinct visit history.

### 11.9 Checkout with missing card or controller outage
1. Record the departure event if authorized, separately flag card not returned or controller revocation pending.
2. Create a discrepancy/incident, request card disable/revoke and assign owner and escalation. Do not label access revoked until acknowledged.
3. Reconcile with the controller after recovery; close only when the outcome and physical asset follow-up are recorded. Visitor receipt communicates only appropriate information.

---

## 12. Lifecycle states and transition guards

States are independent dimensions, not one overloaded status. Transitions must be atomic where local, auditable, and revalidated before external effects.

| Entity | Proposed states | Transition guard / owner |
|---|---|---|
| Source request | received, pending approval, approved, amended, canceled, expired, sync unknown | Odoo is authoritative for approval; source version and freshness required; local amendments are proposals until accepted. |
| Visit | scheduled, preparation pending, ready for arrival, arrived, processing, checked in, departed, canceled, no-show, on hold | Each transition requires a current request, appropriate actor and event evidence; on-hold can coexist with processing substatus. |
| Invitation / QR | not issued, queued, active, expired, revoked, superseded, delivery failed | Bound to one visit and validity; verify server-side, limit replay and invalidate on policy-relevant changes. |
| Identity | not started, pending, verified, failed, manual review, alternative verified, expired | Only a verified provider or approved alternate process may set the corresponding result; audit source and validity. |
| HSE | required, in progress, completed, failed, expired, waived/alternative pending or approved where policy permits | Course/version/site and validity checked; attestation must be authorized and evidenced. |
| Device declaration | not started, none declared, declared, inspected, discrepancy, reconciled | Entry and exit evidence separate; edits and discrepancy outcomes attributed. |
| Biometric enrollment | not required, pending, in progress, enrolled, failed, unknown, alternative pending/approved | Provider acknowledgment is authoritative for enrolled; unknown requires reconciliation; no raw template in UI. |
| Card | available, reserved, assigned, returned, lost, disabled, unknown | Site-scoped uniqueness; assignment and access grant are distinct; loss triggers disable and reconciliation. |
| Controller access | not requested, pending, active, revoke pending, revoked, failed, unknown | Only confirmed provider outcome is active/revoked; query unknown outcomes before retry, revalidate current authorization. |
| Checkout | not started, departure recorded, reconciliation pending, complete | Complete requires policy-defined resolution; departure timestamp and revoke/asset outcomes remain distinct. |
| Exception | draft, submitted, awaiting approval, approved, denied, expired, withdrawn, closed | Named owner, scope, evidence, authorized approver, condition/expiry; approval does not waive non-waivable controls. |
| Integration job | queued, processing, succeeded, retryable failure, terminal failure, outcome unknown, reconciled | Authenticated event, unique operation ID, bounded retry/backoff, authoritative reconciliation, audit. |
| Notification | queued, sent, delivered if supported, failed, suppressed, unknown | Provider evidence and consent/channel policy; delivery != visit readiness. |

**Cross-cutting guard:** Source cancellation, revoked approval, site/window change, lost card, expired authorization or a disabled actor can invalidate pending actions. Recheck current state at scan, approval, issue, provider execution, retry and checkout. Record when an event was observed versus when it occurred.

---

## 13. Recommended component library

Components should be framework-agnostic, accessible and aligned to the approved Rack Centre / Microsoft Fluent-inspired visual system. Each component below has a use, trigger, role and contents. Responsive mobile visitor and large-touch kiosk variants are mandatory; enterprise tables must retain keyboard and screen-reader access.

| ID / component | Purpose | Trigger | Role | Key components |
|---|---|---|---|---|
| CL01 KPI / summary card | Show actionable scoped measures | Dashboard load | S, R, H, C, A | Label, value, scope, as-of, definition, drill-down; never color alone. |
| CL02 Queue / data table | Process large records efficiently | Open list | Staff | Search, filter, sort, pagination, row actions, selectable columns, accessible headers and loading states. |
| CL03 Status badge / state chip | Convey independent state dimensions | Status rendered | All | Text, icon/pattern, semantic tone, timestamp or help; never color-only. |
| CL04 Visit timeline | Show lifecycle and uncertainty | Open visit | S, R, H, C | Chronological event, actor/source, time, outcome, correlation, details. |
| CL05 Activity feed | Surface recent operational events | Dashboard/detail | Staff | Event summary, site, time, severity, links, scoped filtering. |
| CL06 Approval / decision panel | Support accountable exception decisions | Open pending case | Authorized requester/approver | Request, evidence, policy, reviewer, decision, reason, conditions and expiry. |
| CL07 Identity verification panel | Explain evidence state safely | Identity step/detail | V, S | Masked subject, provider status, timestamp, retry/help, approved alternate and minimal reference. |
| CL08 Audit event viewer | Support traceability | Audit row / timeline | C, A, auditor | Actor, action, target, outcome, timestamp, before/after metadata, reason, correlation. |
| CL09 Wizard / stepper | Guide multi-stage tasks | Start W01–W08 | All relevant | Progress, step labels, validation, back/next, safe resume, errors and accessibility. |
| CL10 Secure token / QR viewer | Present a visit-bound token | V11/K02 | V, S | Accessible alternative reference/help, expiry, refresh, non-sensitive payload and scan feedback. |
| CL11 Integration health card | Communicate service health and freshness | D08 | C, A | Provider, state, last success, queue age, incident link, accessible indicator. |
| CL12 Filter / date-time range | Scope operational data | List/report | Staff | Site, local timezone, date range, saved filters where permitted, apply/clear. |
| CL13 Form fields and repeater | Gather validated data | Any form | All | Labels, help, required/optional, errors, item add/remove, keyboard and screen-reader support. |
| CL14 Device declaration / reconciliation | Compare items across visit | F06/F12 | V, S, R | Item rows, masked serial, none selection, inspection and discrepancy status. |
| CL15 HSE course / assessment viewer | Deliver and evidence training | V08/P04 | V, H | Version, accessible content, captions, assessment, result, validity and resume. |
| CL16 Biometric capture controller | Orchestrate external enrollment without owning raw data | K09 | V, S | Device state, notice, instructions, progress, attempt count, provider result, alternate help. |
| CL17 Card / credential picker | Prevent inventory conflicts | F09 | R | Site-scoped availability, masked ID, conflict state, confirm and pending acknowledgment. |
| CL18 Modal / drawer / confirmation | Present contextual or consequential actions | Row/action | All | Focus management, explicit target, cancel, safe default, reason, processing/result. |
| CL19 Alert / banner / toast | Communicate system or action state | Error, incident, completion | All | Severity, plain-language message, next action, persistence based on urgency, live-region semantics. |
| CL20 Empty / loading / error pattern | Preserve understanding and recovery | No data / slow/failure | All | Scope, accessible progress, safe retry, help and no misleading success. |
| CL21 File / photo input | Obtain permitted evidence | V05 / evidence | V, authorized staff | Accessible upload/camera, format/size validation, preview, remove, privacy guidance and malware controls. |
| CL22 Notification center | Track role-relevant alerts | Open notification icon | Staff | Unread state, severity, source, timestamp, secure target and acknowledgment. |
| CL23 Site / scope selector | Prevent accidental cross-site operation | Staff navigation | Staff | Authorized sites, selected scope, timezone, persistent context and permission check. |
| CL24 Reconciliation comparison | Resolve conflicting system states | M16/W06 | C, A | Source vs local state, timestamps, provenance, correlation, decision, audit. |
| CL25 Responsive kiosk shell | Protect shared-device flow | Kiosk session | V, S | Large targets, high contrast, no browser escape, assistance, timeout, data cleanup. |
| CL26 Accessible charts | Explain trends without hiding raw data | Report | Authorized staff | Text summary, table equivalent, legends, date/site scope and non-color distinctions. |

**Accessibility and usability baseline:** Target WCAG 2.2 AA; visible focus, logical keyboard order, accessible labels and errors, sufficient contrast, scalable text, captions/transcripts, non-color status indicators, screen-reader announcements, touch targets, time-extension and alternatives to camera or biometric use. Public screens avoid sensitive data on shared displays; kiosk sessions automatically clear. Test actual hardware, assistive technology, mobile bandwidth and supported languages with users.

---

## 14. Data, privacy, security and operational controls

### 14.1 Minimum conceptual entities
- **Request:** source ID/version, source approval, site/zones, scheduled window, organization/host, visitor-count history, sync timestamps.
- **Visitor profile:** internal identifier, authorized contact and photo references, verification metadata, retention and matching provenance; no implicit access rights.
- **Visit:** request/profile linkage, site, window, lifecycle timestamps, eligibility, responsible staff and exception references.
- **Identity check:** provider reference, result, evidence type, timestamps, valid-until and reviewer/alternate method; restrict raw identity attributes.
- **HSE record:** course/version/site, result, completion, expiry, attestation/evidence and actor.
- **Device declaration:** visit, item category/identifiers as required, entry/exit inspection, discrepancies.
- **Biometric enrollment:** provider subject/reference, status, timestamps and approved retention metadata; templates remain with the authorized provider unless specifically approved otherwise.
- **Credential and access operation:** card/site, intended and confirmed grant/revoke, provider references, operation and idempotency identifiers, validity, reconciliation.
- **Exception / incident:** category, target, request, evidence, owner, approval, conditions, expiry, resolution and audit trail.
- **Notification / integration event / export job:** reference, status, attempts, sanitized errors, timestamps and scope.
- **Audit event:** immutable actor or service identity, action, resource/site, timestamp and timezone, result, reason, correlation and permissible change metadata.

### 14.2 Non-functional requirements
- **Security:** TLS; encryption at rest; managed secrets; least-privilege scoped access; server-side authorization; signed/verified provider messages; rate limits; robust input validation; CSRF/session controls; explicit revocation; vulnerability and dependency management.
- **Privacy:** data minimization, masked views and logs, purpose limitation, lawful basis, disclosure, retention and deletion rules, subject-rights workflow, vendor agreements and access auditing. Do not assume consent is the lawful basis for every mandatory security control.
- **Biometrics:** perform legal and security review before launch; obtain required notice/permission, prohibit raw biometric display/logging, protect provider-held templates and define retention, deletion and accessible alternatives.
- **Availability and continuity:** define RTO/RPO and freshness thresholds with operations. Monitor queue age, failed jobs, device health and dependencies; use incident ownership and documented offline decisions. No unapproved fail-open behavior.
- **Audit:** append-only/tamper-evident storage, protected export and retention; record denied and privileged actions, provider outcomes and changes, without copying sensitive raw payloads. Ensure clocks are synchronized and record timezone.
- **Scalability / performance:** define expected peak arrivals, concurrent kiosks and report volumes; test queue throughput, scanner latency and provider timeouts. Do not claim specific SLAs without validation.
- **Reliability:** idempotent operations, deduplication, durable retries with backoff and dead-letter review, authoritative reconciliation before retrying uncertain external effects.
- **Observability:** structured sanitized logs, metrics and traces linked by correlation ID, alert routing, site impact, freshness and operational runbooks.
- **Time:** use trusted server timestamps, store a consistent instant and display site-local timezone; explicitly test daylight-saving and boundary conditions where applicable.
- **Accessibility:** validate visitor mobile, kiosk hardware and staff flows against WCAG 2.2 AA and real assistive technology; provide staffed alternatives.

---

## 15. Implementation readiness and acceptance criteria

### 15.1 Baseline acceptance scenarios
1. An approved named visitor can receive an invitation, complete every required preparation step, arrive, enroll where required, receive a card and proceed only after controller-confirmed access; checkout records both departure and revoke state.
2. A canceled, unapproved, wrong-site, early or expired visit cannot receive a controller grant; source changes invalidate or re-evaluate pending actions.
3. A pre-check-in submission with identity or HSE pending remains visibly pending and cannot be mislabeled ready/verified.
4. Extra visitors cannot inherit approval by association; required approval and audit are present before normal checks begin.
5. Odoo outage or stale approval never silently produces a grant; restored state is reconciled against the authoritative source.
6. NIN and fingerprint failures or unknown outcomes remain blocked or enter an authorized alternative; raw sensitive values do not appear in QR, logs, reports or notifications.
7. A provider timeout does not trigger duplicate grants; reconcile provider state and use a stable operation key before safe retry.
8. Checkout with a lost card or offline controller displays departure separately from unresolved revocation, assigns a responsible owner and creates a follow-up.
9. A visitor cannot access another visitor's record by changing a reference; staff cannot access records outside permitted roles/sites. Test denied and intended authorized paths, including callbacks, background retries and exports.
10. Kiosk timeout clears personal data; camera/biometric failure has an accessible assisted route. A keyboard/screen-reader user can finish or obtain equivalent assistance.
11. Audit records identify actor, action, resource, site, time, outcome and reason for privileged decisions without revealing raw NIN or biometric data.
12. Dashboard/report totals use documented denominators and timezones, show data freshness, and distinguish individual visitors, visits, provider acknowledgments and unknown records.

### 15.2 Delivery workstreams and dependencies
1. **Policy and process sign-off:** source ownership, exception authorities, privacy/legal basis, retention, alternative identity and offline safety.
2. **Domain and security foundation:** scoped identity, roles, audit, visit state model, API contracts and event/idempotency design.
3. **Odoo and invitation:** approved request ingestion, changes/cancellations, invitation and delivery monitoring.
4. **Visitor readiness:** mobile wizard, identity provider, HSE, devices, secure QR and accessibility.
5. **Onsite operations:** kiosk, security queue, biometric integration, reception, credentials and verified provisioning.
6. **Departure and reconciliation:** checkout, asset return, controller revocation, discrepancy handling and incident recovery.
7. **Governance and rollout:** dashboards, reports, integration monitoring, admin, security and privacy testing, training, hardware/site acceptance and controlled launch.

**Release gate:** The product owner, site operations, security, HSE, privacy/legal and integration owners approve unresolved policy decisions, connector capability tests, accessibility, security and end-to-end acceptance before production. This document is the proposed implementation baseline; approved decisions and versioned changes must be incorporated before it becomes the authoritative source of truth.
