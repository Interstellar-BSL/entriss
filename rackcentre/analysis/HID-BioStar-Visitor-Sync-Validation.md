# HID Fingerprint Capture + BioStar Visitor Synchronization

**Date:** 13 Dec 2026  
**Lab:** Windows kiosk + BioStar 2 v2.9.12 @ `https://127.0.0.1`  
**Entriss org:** Rack Centre (`rack-centre`)  
**Mode:** `BIOSTAR_MODE=live`  

**Raw evidence:** `rackcentre/analysis/_hid-biostar-visitor-sync-raw.json`

---

## Verdict

**Proven (server + BioStar lab):** After a consented HID capture outcome (sample discarded; no biometric upload), Entriss synchronizes the visitor into BioStar via `ensureBioStarUserCore`, confirms read-back, stores an opaque capture event + BioStar user reference, and does **not** mark fingerprint enrollment.

**Physical glass capture** remains an operator step in the Rack Centre kiosk UI on this Windows host (Integrations lab path reused). This validation exercises the post-capture orchestration against live BioStar for Dev Leumas.

This is **not** BioStar fingerprint enrollment. `fingerprint_template_count` stayed **0**.

---

## First-time visitor workflow

1. Resolve approved visit (QR / Find Visit).  
2. Confirm visitor identity on confirm screen.  
3. Validate access window, identity, HSE (existing gates).  
4. **Continue to fingerprint** → consent checkbox.  
5. Capture via HID WebSDK (`SampleFormat.Intermediate`); sample discarded in browser.  
6. `POST /api/v1/integrations/biostar/capture-sync` (no biometric body).  
7. `ensureBioStarUserCore` create/update + GET confirm.  
8. Store capture event + BioStar link; show success copy only when both succeed.  
9. **Confirm & check in** continues existing check-in.

---

## Returning visitor workflow

1. Same confirm → capture → sync path.  
2. Reuses Entriss visitor + `biostarLinks` mapping.  
3. Second sync updates validity; **same** BioStar user id (`910465027`); `created: false`.  
4. Enrollment status remains **Enrollment unavailable**.  
5. No biometric recognition/matching claimed.

---

## Physical capture result

| Item | Result |
|------|--------|
| Capture stack | Unchanged HID WebSDK + ADC 5.2.0 client |
| Sample upload | **Never** |
| Enrollment record | **Not created** |
| Kiosk UI statuses | Capture / BioStar sync / Enrollment shown separately |
| Lab script | Uses discarded-sample metadata only to drive sync after a simulated successful capture |

Operator confirmation of live finger-on-glass should be done once on the kiosk **Fingerprint** step on this PC.

---

## BioStar synchronization result

Controlled visitor: Dev Leumas / visit `8ce26a7b-…` / BioStar `910465027`.

| Check | Result |
|-------|--------|
| Consent missing | Fail — capture Failed |
| Capture failure | Fail — Reader unavailable; sync not attempted as success |
| First sync after capture | **Synchronized** — user updated, validity remapped |
| Read-back | name Dev Leumas; window `2026-11-23` → `2026-12-18`; templates **0** |
| Second sync | Same user id; `created: false`, `updated: true` |
| Duplicate prevention | **Yes** |

Success message (both ops):

> Fingerprint captured successfully. Visitor record synchronized with BioStar 2. Biometric enrollment is not yet available.

---

## Data stored

| Store | Contents |
|-------|----------|
| `fingerprintCaptureEvents[visitorId]` | outcome, consent/capture timestamps, discarded length, opaque sampleRef, biostar sync status — **no samples** |
| `biostarLinks[visitorId]` | `biostarUserId`, `loginId`, visit window sync metadata |
| `biometricEnrollments` | **Unchanged / absent** for this visitor |

---

## Audit evidence

| Action | Observed |
|--------|----------|
| `FINGERPRINT_CAPTURE_FAILED` | Consent missing; reader disconnected |
| `FINGERPRINT_CAPTURE_COMPLETED` | Yes (`enrollment: false`) |
| `BIOSTAR_USER_UPSERTED` | Yes (core ensure) |
| `BIOSTAR_VISITOR_SYNCHRONIZED` | Yes (`enrollment: false`) |

No NIN, samples, templates, or session secrets in metadata.

---

## Reception

Visitor cards now show distinct badges:

- FP capture  
- BioStar sync  
- FP enrollment (Enrollment unavailable unless a real BioStar enroll exists)  
- BioStar user id when known  
- Existing BioStar access lifecycle label when present  

---

## Remaining fingerprint enrollment limitations

1. No Suprema fingerprint device on this BioStar lab.  
2. HID Intermediate ≠ BioStar 384-byte template.  
3. No licensed HID→BioStar template conversion.  
4. Capture success must never display **Enrolled**.

---

## Deployment requirements

BioStar is local (`https://127.0.0.1`). **Vercel cannot call the laptop BioStar.**

For production Rack Centre:

1. Run Entriss (or a narrow site agent) **on-prem** with network reach to BioStar, **or**  
2. Provide a secure tunnel/VPN from the site agent to BioStar with TLS verification (no `BIOSTAR_TLS_INSECURE` in production).  
3. Keep browser HID capture on the Windows kiosk; only opaque capture outcomes + visitor/visit ids go to the server.  
4. Do not point the public cloud app at `localhost`.

---

## Tests

| Check | Result |
|-------|--------|
| `scripts/hid-biostar-visitor-sync-validate.ts` | Passed |
| BioStar / reception unit tests + typecheck | Passed in validation run |

---

## Goal check

**Approved Visit → HID capture (discard) → BioStar visitor create/update → confirmation → Entriss check-in** is implemented without claiming BioStar fingerprint enrollment.
