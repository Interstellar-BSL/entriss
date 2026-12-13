# Biometric Enrollment Strategy — Rack Centre POC (P8)

**Date:** 13 Dec 2026  
**Organization:** `rack-centre`  
**Scope:** Architecture only — no enrollment implementation, no capture rewrite, no sample storage, no simulated enroll/match success, no BioStar interoperability claims without evidence.

**Hardware confirmed on kiosk host:** Windows 11 · HID DigitalPersona 4500 · HID Non-WBF driver · HID Authentication Device Client 5.2.0 · HID WebSDK initialized · physical reader discovered · real fingerprint sample captured with `SampleFormat.Intermediate` · sample discarded immediately.

---

## 1. Current implementation status

### What exists and works

| Layer | Status | Evidence |
|-------|--------|----------|
| HID WebSDK + Fingerprint browser scripts | Working | `public/vendor/hid/*`, `HidFingerprintBrowserClient` |
| Reader discovery via ADC (DpHost/DPAgent) | Working | Lab UI + Windows probe |
| Consent-gated capture | Working | Lab checkbox + `consentConfirmed` |
| Capture with `SampleFormat.Intermediate` | Working | Live sample acquired; payload length only retained |
| Immediate sample discard | Working | Sample never returned, never POSTed |
| Adapter honest refusals | Working | `DigitalPersonaFingerprintAdapter.enroll` / `verify` refuse |
| Opaque enrollment store shape | Ready (unused for success) | `biometric-store.ts` → `Organization.settings.biometricEnrollments` |
| Visitor / kiosk fingerprint UX | Status only | Profile / kiosk show Not available / Not enrolled / Enrolled labels |
| Checkout fingerprint path (product intent) | UI concept only | Figma/Make shows verify-fingerprint checkout; live kiosk uses QR/search |

### What is missing

| Capability | Status |
|------------|--------|
| Multi-sample enrollment fusion → reusable template | Not implemented |
| Matching engine / Auth Server session | Not configured |
| Persist confirmed `enrollmentRef` after real match | Blocked (adapter refuses) |
| Fingerprint verify for checkout | Blocked |
| BioStar 2 connector | `IMPLEMENTED_ACCESS_CONTROL.biostar = false` |
| HID Manager connector | `IMPLEMENTED_ACCESS_CONTROL.hid = false` |
| Kantech connector | `IMPLEMENTED_ACCESS_CONTROL.kantech = false` |
| Template transfer to access control | Not implemented |
| Fingerprint deletion / revocation workflow with vendor confirm | Not implemented |

### Code map (do not rewrite capture)

| Piece | Path |
|-------|------|
| Browser capture client | `lib/devices/fingerprint/browser/hid-fingerprint-client.ts` |
| Lab UI | `components/rack-centre/integrations/hid-fingerprint-lab.tsx` |
| Adapter | `lib/devices/fingerprint/adapters/digitalpersona.adapter.ts` |
| Enroll/verify service | `lib/devices/fingerprint.service.ts` |
| Opaque store | `lib/devices/biometric-store.ts` |
| Capture analysis | `rackcentre/analysis/HID-Fingerprint-SDK-Integration.md` |
| Access-control flags | `lib/rack-centre/reception-queue.ts` (`IMPLEMENTED_ACCESS_CONTROL`) |

**Invariant:** Capture success ≠ enrollment. The stack already enforces this.

---

## 2. HID capture format findings

### What `SampleFormat.Intermediate` is

HID Fingerprint WebAPI exposes:

| Enum | Value | Role |
|------|-------|------|
| `Raw` | 1 | Raw image-oriented sample |
| `Intermediate` | 2 | Intermediate / feature-oriented sample (current POC) |
| `Compressed` | 3 | Compressed sample |
| `PngImage` | 5 | PNG image sample |

Entriss deliberately uses **Intermediate** to avoid storing PNG/raw images.

### Sample vs reusable template

| Question | Finding |
|----------|---------|
| Is Intermediate a fingerprint **sample**? | **Yes** — a one-shot acquisition payload from `onSamplesAcquired`. |
| Is it a reusable **enrollment template**? | **No** — not by itself. Enrollment requires fusing multiple captures into a registration template (DigitalPersona proprietary registration features / FMD family), then storing that under a credential identity. |
| Can Entriss reuse the discarded Intermediate string later? | **No** — and must not; samples are discarded by design. |
| Does current WebSDK capture API enroll or match? | **No** — capture only. Matching/enrollment requires DigitalPersona Access Management services (Auth Server) and client libraries (`@digitalpersona/enrollment`, `@digitalpersona/authentication`), or another approved matching engine. |
| Are DigitalPersona templates portable to BioStar by default? | **Not evidenced.** Adapter sets `templatesPortable = false`. Third-party notes distinguish proprietary DP registration templates from ISO/ANSI FMDs; BioStar’s import path has its own size/format rules. |

### Practical implication

Working DP4500 capture is a **necessary input channel**, not an enrollment system. The next hard dependency is a **matching / enrollment service**, not more capture UI.

---

## 3. Enrollment requirements

To reach reusable biometric identity for a visitor:

1. **Consent** — explicit, per capture/enroll session; retain consent timestamp only (already modelled as `consentAt`).
2. **Capture channel** — keep existing browser client + ADC 5.2.0 + DP4500 (do not replace).
3. **Enrollment engine** — fuse ≥2 captures of the same finger into one registration credential (vendor Auth Server / enrollment API).
4. **Identity binding** — map HID/DigitalPersona subject or credential id → Entriss `visitorId`.
5. **Persist only opaque reference** — `BiometricEnrollmentRecord.enrollmentRef` + provider + status; never sample bytes.
6. **Verification path** — capture probe → Auth Server / matching API → match against stored credential → Entriss updates visit/checkout only on confirmed match.
7. **Revocation / deletion** — delete credential in vendor store; mark Entriss record `revoked`; confirm via vendor API read-back or delete acknowledgment.
8. **Kiosk boundary** — capture stays on Windows kiosk browser; cloud Node cannot open USB.

Until steps 3–4 exist, APIs must continue to refuse enrollment success (current behaviour).

---

## 4. BioStar compatibility findings

### What BioStar 2 can do (vendor-documented)

| Capability | Supported (evidence) | Notes |
|------------|----------------------|-------|
| Create / update user records | Yes | BioStar 2 Local / New Local API (`POST /api/users`, `PUT /api/users/{id}`) |
| Enroll fingerprints via device scan | Yes | `POST /api/devices/:dev_id/scan_fingerprint` on a Suprema-managed device |
| Associate templates with user | Yes | User update with `fingerprint_templates` (`template0` / `template1`) |
| Server-side identify / duplicate check | Yes | e.g. `POST /api/server_matching/identify_finger` |
| Compare two scans | Yes | Device `verify_fingerprint` |
| Import external templates | Conditional | Templates must be **Base64**, **exactly 384 bytes**, format **Suprema / ISO 19794-2 Normal / ANSI 378** as configured **before** first registration; formats are not mixed after enrollment |
| Delete biometric / user credentials | Expected via user/credential APIs | Exact delete endpoints and audit behaviour need Rack Centre’s BioStar version + license confirmation |

### DigitalPersona → BioStar conversion

| Claim | Verdict |
|-------|---------|
| Intermediate sample can be POSTed to BioStar as a template | **Not supported by evidence** |
| DP proprietary registration template is BioStar-native | **Not evidenced** |
| ISO/ANSI FMD from DP tools is automatically BioStar-accept | **Unproven** — BioStar still requires **384-byte** templates and pre-set server format; Suprema may require consultation for ISO/ANSI |
| Shortest proven BioStar enroll path | Scan on a **Suprema / BioStar-managed device** via BioStar API |

**Conclusion:** Do **not** claim DigitalPersona ↔ BioStar template interoperability for this POC without a vendor-validated conversion proof on Rack Centre’s exact BioStar build and license.

---

## 5. HID Manager integration requirements

**Current Entriss state:** reception integration key `hid` → HID Manager; `IMPLEMENTED_ACCESS_CONTROL.hid = false` (always pending / not connected).

### Required before any “Connected” claim

1. Rack Centre documents which product is meant by “HID Manager” (e.g. HID Authentication Management / Origo / site-specific credential manager) and provides API base URL, auth method, and environments.
2. Mapping: Entriss visitor ↔ HID identity / credential container.
3. Supported operations for POC: create/update identity stub, attach credential reference (if any), revoke at visit end.
4. Acknowledgment model: store provider operation id + last sync time; never invent Connected from config alone.
5. Biometrics: if HID Manager is **not** the DigitalPersona Auth Server, keep fingerprint matching on Auth Server (Option A) and treat HID Manager as **credential/access orchestration**, not the fingerprint engine.

**Open:** Confirm whether Rack Centre’s “HID Manager” is the same stack as DigitalPersona Access Management / Auth Server or a separate physical-access product.

---

## 6. Kantech integration requirements

**Current Entriss state:** `IMPLEMENTED_ACCESS_CONTROL.kantech = false`.

### Required for visitor/card transfer

1. Product/API confirmation (e.g. EntraPass / Multi-Site / REST or SDK) from Rack Centre IT.
2. Site / door / access level mapping for visitor zones used in the POC.
3. Card or credential issuance model: temporary card number vs mobile credential vs PIN — fingerprint does **not** automatically become a Kantech credential.
4. Lifecycle: provision on check-in (or reception clear) → revoke on checkout / POC end.
5. Reconciliation: provider ack + failure states surfaced in reception access-control strip.

**Fingerprint checkout** can exist **without** Kantech if matching stays in HID Auth Server and Entriss only records departure. Kantech is an **access-control side effect**, not the enrollment engine for DP4500.

---

## 7. Recommended architecture

### Options compared

| | Option A | Option B | Option C |
|---|----------|----------|----------|
| Path | DP4500 capture → HID matching / Auth Server enrollment → opaque ref in Entriss | DP4500 capture → convert/enroll into BioStar → BioStar user ref in Entriss | Suprema-compatible device enroll via BioStar → BioStar ref in Entriss |
| Uses existing DP4500 + working capture | **Yes** | Capture yes; BioStar enroll **unproven** without conversion | **No** for DP4500 enroll (separate device) |
| Fingerprint checkout on same reader | **Yes** (match via Auth Server) | Only if BioStar matching reachable from kiosk and templates exist there | Yes on Suprema readers; DP4500 checkout not native |
| BioStar door control | Separate connector later | Native if enroll succeeded | Native |
| Licensing | ADC (have) + Auth Server / Access Management | BioStar API license + possible Suprema device | BioStar + Suprema enrollment device |
| Effort for POC enroll+checkout | **Lowest with current hardware** | High / blocked on format proof | Medium–high; new hardware |
| Interop risk | Low within HID stack | **High** (format/size/license) | Low within Suprema stack |

### Recommendation: **Option A** for Rack Centre POC

**Shortest technically valid path** from working DigitalPersona capture to reusable enrollment and fingerprint-based checkout:

```
Visitor consent
    → Existing HidFingerprintBrowserClient capture (unchanged)
    → DigitalPersona Enrollment / Authentication APIs (Auth Server)
    → Store opaque enrollmentRef + provider in Entriss only
    → Checkout: capture probe → Auth Server verify → Entriss check-out
```

**Access-control systems (BioStar / Kantech / HID Manager)** remain **parallel connectors**:

- Do not block Option A enroll/verify on those connectors.
- Provision cards/doors after vendor API access exists.
- If BioStar fingerprint at doors is a hard POC gate, plan **Option C** (or proven B) as a **second enrollment** — do not assume one template serves both HID matching and BioStar doors.

### Why not B or C as primary for this POC

- **B** depends on unproven DP→BioStar template conversion and 384-byte/format constraints.
- **C** is the correct BioStar-native path but requires Suprema hardware and does not reuse the proven DP4500 capture path for enrollment.

---

## 8. Required APIs and SDKs

### Already in use (keep)

| Component | Role |
|-----------|------|
| HID Authentication Device Client 5.2.0 | Local USB ↔ browser channel |
| `@digitalpersona/websdk` | Web channel |
| `@digitalpersona/fingerprint` | Capture / device enumerate |
| Entriss `HidFingerprintBrowserClient` | Consent, capture, discard |

### Required next (enrollment / verify — not yet wired)

| Component | Role |
|-----------|------|
| DigitalPersona **Auth Server** / Access Management service | Credential store + match |
| `@digitalpersona/enrollment` (npm `0.2.9` published) | Browser enrollment against Access Management |
| `@digitalpersona/authentication` (npm `0.2.6` published) | Identify / authenticate with credentials |
| Entriss adapter extensions | Call enroll/verify only after Auth Server confirms; then `saveBiometricEnrollment` |

### BioStar / Kantech / HID Manager (later, independent)

| System | Need |
|--------|------|
| BioStar 2 New Local API (or site version) | Users, `scan_fingerprint`, matching, credential update/delete |
| Kantech API/SDK | Visitor/card provision + revoke |
| HID Manager API | Identity/credential ops as defined by Rack Centre |

### Explicit non-goals for next coding phase

- Do not POST Intermediate samples to Entriss or BioStar.
- Do not mark Enrolled without Auth Server (or approved engine) confirmation.
- Do not flip `IMPLEMENTED_ACCESS_CONTROL.*` without a live successful sync.

---

## 9. Licensing dependencies

| Dependency | POC relevance | Action |
|------------|---------------|--------|
| HID Authentication Device Client | Present on kiosk | Confirm production/POC license with HID |
| DigitalPersona Auth Server / Access Management | **Required for Option A** | Rack Centre must confirm license, host, and API credentials |
| `@digitalpersona/enrollment` + `authentication` clients | Free npm clients; server license separate | Bind only after Auth Server is available |
| BioStar 2 API / device licenses | Required only if BioStar enroll/doors in POC | Confirm version, fingerprint template format setting, device count |
| Suprema enrollment device | Required for Option C / proven BioStar FP | Procurement if doors need Suprema FP |
| Kantech / EntraPass API | Required for card transfer | Confirm module licensing |
| HID Manager product license | Required for that connector | Clarify product identity first |

**Blocker for reusable enrollment:** Auth Server (or equivalent matching engine) licensing and reachability — not the DP4500 reader.

---

## 10. Implementation sequence

Ordered for shortest valid path; **stop after each gate** until evidence exists.

1. **Confirm Auth Server** — host, certificates, licenses, CORS/kiosk reachability, test user enroll via HID sample apps or `@digitalpersona/enrollment`.
2. **Extend adapter only** — keep capture client; add enroll/verify calls to Auth Server; continue discarding samples after fusion/upload to vendor service.
3. **Persist opaque refs** — on confirmed enroll, `saveBiometricEnrollment` with `provider: hid-digitalpersona`, `enrollmentRef`, `consentAt`.
4. **Visitor enrollment UI** — wire existing Rack Centre enrollment surfaces to real adapter results (still no fake success).
5. **Fingerprint checkout** — kiosk: consent → capture → verify against `enrollmentRef` → check out visit on match.
6. **Consent + deletion runbook** — revoke in Auth Server; mark Entriss `revoked`; document confirmation evidence.
7. **HID Manager connector** — after product/API clarification; map visitor ids; do not store biometrics.
8. **Kantech card transfer** — provision/revoke independently of fingerprint templates.
9. **BioStar** — only after Option A stable; if door FP required, add Option C (or vendor-proven B) as separate enrollment track.

No step above should rewrite the working Intermediate capture path.

---

## 11. Remaining questions for Rack Centre

1. Is **DigitalPersona Auth Server / Access Management** licensed and reachable from the reception kiosk network? What is the base URL and auth method?
2. What exact product is **“HID Manager”** in the reception strip, and does it overlap with Auth Server?
3. Must visitors open **BioStar-controlled doors with fingerprint** during this POC, or is fingerprint only for Entriss check-in/checkout identity?
4. If BioStar fingerprint-at-door is required, will Rack Centre provide a **Suprema enrollment/reader device**, and which BioStar template format is already locked on the server (Suprema vs ISO vs ANSI)?
5. Has anyone validated (with Suprema/HID) a **DP → 384-byte BioStar template** conversion on this site’s BioStar build? (Assume no until documented.)
6. Which **Kantech** product/API will receive visitor cards, and what is the revoke-on-checkout expectation?
7. POC **biometric retention**: delete at visit end, daily, or only at POC close? Who witnesses deletion?
8. Are audits allowed to store **quality scores / enrollmentRef**, and are sample lengths already considered too sensitive for logs?
9. Multi-finger policy: one finger or two; which finger index codes does security prefer?
10. Is fingerprint checkout **mandatory** for onsite visitors, or QR-or-fingerprint?

---

## Data protection (POC)

| Concern | Recommendation |
|---------|----------------|
| Where templates reside | **Vendor matching store only** (Auth Server for Option A; BioStar DB only for Suprema-enrolled Option C). Not PostgreSQL, not app logs. |
| What Entriss stores | `visitorId`, `provider`, opaque `enrollmentRef`, `status`, `consentAt`, `enrolledAt`, optional `visitId` / quality integer — **no sample/template bytes**. |
| Linkage | `Organization.settings.biometricEnrollments[visitorId]` (current POC store) or future dedicated table with same fields only. |
| Deletion confirmation | Call vendor delete/revoke → read-back empty credential **or** store vendor delete acknowledgment id → set Entriss `revoked` → audit “biometric.revoked” without payload. |
| Logs / audits | Log outcome codes, provider, visitor id, enrollmentRef at most; **never** Intermediate/Raw/PNG strings; avoid logging full capture JSON. |
| Consent | Checkbox + timestamp before capture/enroll; refuse without `consentConfirmed` (already enforced). |

---

## Goal check

| Goal | Shortest valid path |
|------|---------------------|
| Reusable visitor enrollment | Option A: existing DP4500 capture + DigitalPersona Auth Server enrollment |
| Fingerprint-based checkout | Same stack: probe capture + Auth Server verify + Entriss checkout |
| BioStar / Kantech / HID Manager | Separate connectors after vendor API access; BioStar FP needs Suprema path or proven conversion — **not assumed from Intermediate samples** |

**Status:** Capture proven. Enrollment and access-control transfer remain **externally blocked** until Auth Server (and, if required, BioStar/Kantech APIs) are available and evidenced.
