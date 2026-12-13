# BioStar 2 Fingerprint Enrollment Validation (P8)

**Date:** 13 Dec 2026  
**Lab:** BioStar 2 v2.9.12 @ `https://127.0.0.1`  
**Capture stack:** HID DigitalPersona 4500 · ADC 5.2.0 · WebSDK · `SampleFormat.Intermediate`  
**Entriss org:** Rack Centre (`rack-centre`)  

**Raw evidence:** `rackcentre/analysis/_biostar-fingerprint-enrollment-raw.json`

---

## Verdict

**Real BioStar fingerprint enrollment is not proven on this lab.**

HID capture remains working. Entriss does **not** mark enrollment successful. No biometric templates or images were stored in PostgreSQL. No invented HID→BioStar conversion was implemented.

---

## Enrollment method selected

| Candidate | Selected? | Reason |
|-----------|-----------|--------|
| POST HID Intermediate sample to BioStar `fingerprint_templates` | **No** | Intermediate is a capture sample, not a BioStar template |
| Load `dpfj.dll` and invent ANSI/ISO → 384-byte conversion | **No** | Forbidden: DLL presence ≠ licensed/documented BioStar path; no truncate/pad |
| HID Authentication Device Client `DPFPEngineDP.dll` as BioStar exporter | **No** | Not documented as a BioStar template export API |
| Suprema device `scan_fingerprint` → `identify_finger` → `verify_fingerprint` → `PUT /users/{id}` | **Yes (supported path)** | Suprema New Local API documented flow |
| Lab execution of Suprema path | **Blocked** | BioStar `GET /api/devices` returned **0 devices** |

**Selected implementation:** fail-closed BioStar fingerprint service that only enrolls via a Suprema-managed device, with read-back of `fingerprint_template_count` before persisting an opaque Entriss enrollment ref.

---

## HID SDK capabilities (this workstation)

| Capability | Status |
|------------|--------|
| DP4500 physical capture | Proven (prior lab) |
| Non-WBF driver + ADC 5.2.0 + WebSDK | Working |
| Browser Intermediate sample acquire + discard | Working |
| `@digitalpersona/fingerprint` / `websdk` | Present |
| Matching / Auth Server enrollment APIs in Entriss | Not configured |
| `templatesPortable` | `false` |
| `dpfj.dll` on disk | Present at `C:\Windows\System32\dpfj.dll` |
| U.are.U FingerJet **developer SDK** integrated into Entriss | **No** |
| Licensed FingerJet → BioStar 384-byte export proven | **No** |
| ADC `DPFPEngineDP.dll` | Present; HID-stack engine, not BioStar exporter |

**Rule applied:** Do not assume `dpfj.dll` may be called for BioStar enrollment merely because the file exists.

---

## BioStar template compatibility

| Requirement (Suprema docs) | Lab finding |
|----------------------------|-------------|
| Template Base64, decode length **exactly 384 bytes** | Confirmed policy; empty template PUT → code `65650` Invalid Template |
| Formats: Suprema / ISO 19794-2 Normal / ANSI 378 (server locked before first enroll; ISO/ANSI need Suprema consult) | Not configurable via inventing HID bytes |
| Two scans (`template0` + `template1`) + optional duplicate identify | Documented; needs device |
| Device scan `POST /api/devices/{id}/scan_fingerprint` | Cannot run — **0 devices** |
| Server matching `POST /api/server_matching/identify_finger` | Probe without template → `1209` / not defined |
| User field `fingerprint_template_count` | Dev Leumas (`910465027`) = **0** |

HID Intermediate samples are **not** interchangeable with BioStar 384-byte templates. FingerJet ANSI/ISO FMDs are variable-size enrollment records and are **not** proven to satisfy BioStar’s 384-byte import without vendor-supported conversion.

---

## Implementation changes

| Piece | Change |
|-------|--------|
| `biostar-client` | `listDevices`, `scanFingerprint`, `identifyFinger`, `verifyFingerprintPair`, `updateFingerprintTemplates`, `clearFingerprintTemplates`; parse `fingerprintTemplateCount` |
| `biostar-fingerprint.service` | Path assessment, fail-closed enroll, reconcile read-back; never accepts HID samples |
| APIs | `GET .../biostar/fingerprint/status`, `POST .../biostar/fingerprint/enroll` |
| Audits | `BIOSTAR_FINGERPRINT_ENROLLED`, `BIOSTAR_FINGERPRINT_ENROLL_FAILED` (no biometric payloads) |
| DigitalPersona adapter | Clearer enroll refusal citing BioStar/HID blockers |
| HID capture client | **Unchanged** |

Opaque Entriss store remains `Organization.settings.biometricEnrollments` with `provider: "suprema-biostar"` and `enrollmentRef = biostarUserId` **only after** BioStar confirms `fingerprint_template_count > 0`.

---

## Actual enrollment result

Controlled visitor: Dev Leumas / BioStar `910465027`.

| Test | Result |
|------|--------|
| Consent missing | Fail `consent_required` + audit |
| Enroll with consent | Fail `NO_BIOSTAR_FINGERPRINT_DEVICE` + audit listing blockers |
| Entriss enrollment row | Still **absent** (Not enrolled) |
| BioStar `fingerprint_template_count` | **0** |
| Fabricated success | **No** |

---

## Tests performed

| Case | Result |
|------|--------|
| Successful enrollment | **Not available** — no Suprema FP device |
| Enrollment failure | Proven (device missing) |
| Consent missing | Proven |
| Status reconciliation | Proven — count 0, Entriss null |
| Duplicate enrollment | Not exercised (no templates) |
| Returning visitor skip | Implemented; not live-exercised |
| Reader disconnected (HID) | Prior capture stack; unchanged |
| BioStar unavailable | Covered by live-mode / API error paths in service |
| Unit tests (biostar + DP adapter) | Passed in validation run |

---

## Remaining dependencies (shortest supported alternative)

1. **Add a Suprema BioStar-managed fingerprint device** to the local BioStar 2.9.12 lab (connected in `GET /api/devices`).  
2. Run Entriss `enrollVisitorFingerprintIntoBioStar` with consent for one controlled visitor.  
3. Confirm `fingerprint_template_count > 0` via GET user, then opaque Entriss ref.  
4. Wire the Rack Centre fingerprint step to that BioStar enroll API (only after step 3 succeeds once).  
5. Optional later: licensed HID Auth Server matching **or** Suprema-consulted ISO/ANSI import — neither is available as a proven path today.  
6. Keep DP4500 Intermediate capture for diagnostics; do not treat capture as enrollment.

---

## Security / privacy check

| Rule | Status |
|------|--------|
| No raw images in Entriss | Held |
| No templates in PostgreSQL | Held |
| No biometric payloads in audits/API success bodies | Held |
| Enrollment success only after BioStar confirm | Held |
| HID capture implementation preserved | Held |

---

## Goal check

**Not achieved yet:** visitor fingerprint enrolled into BioStar and linked for reuse.

**Achieved:** exact blockers documented; fail-closed services; Suprema device enrollment path coded for when hardware exists; HID capture left intact; no fabricated enrollment success.
