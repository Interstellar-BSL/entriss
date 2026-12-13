# Photo Capture & Biometric Journey

Rack Centre POC — mobile camera capture for pre-check-in and truthful fingerprint journey labels.

Date: 13 Dec 2026

## Goal

Visitors capture a valid photograph during pre-check-in, security officers see that photograph during arrival, and returning visitors reuse valid identity, HSE, photo, and (when available) biometric enrollment without unnecessary repetition.

## Task 1 — Mobile photo capture

### Implemented

| Requirement | Status |
| --- | --- |
| Prominent **Take Photo** action | Implemented (`PreCheckInPhotoCapture`) |
| Front-facing camera (`facingMode: user`) | Implemented |
| Live preview where supported | Implemented |
| Capture → retake → confirm | Implemented |
| Upload fallback | Implemented |
| Format / size validation (JPEG/PNG/WebP, ~1 MB) | Implemented + unit tested |
| Persist actual photograph (`photoDataUrl`) | Existing persist path + validation hardened |
| Link to visitor (`Visitor.photoUrl` + `check_in.capture`) | Existing `persistPreCheckInMedia` |
| Kiosk retrieval / confirm display | Existing fast check-in photo display |
| Reject filenames as proof | Enforced client + server (`storedImageUrl` / `isAcceptedPhotoDataUrl`) |
| Returning visitors reuse valid photo | Pre-check-in present() prefills profile photo; UI notes reuse |
| Rack Centre visual design | Portal `btn` / field-hint / capture stage styles |
| Standard Entriss photo handling unchanged | Kiosk generic capture untouched |

### Flow

1. Visitor opens details step.
2. Primary CTA: **Take Photo** → live front camera preview.
3. **Capture** produces a downscaled JPEG data URL (max edge 960, quality 0.85).
4. Visitor **Uses this photo** or **Retakes**.
5. Fallback: **Upload photo** (same validation).
6. Completion still requires `storedImageUrl` — filenames never complete.

### Validation notes

- Historical filename-only drafts remain invalid until a real photo is captured/uploaded.
- Camera permission denial surfaces a clear message and keeps upload available.
- Unit tests cover accept/reject rules and mime/size checks.

## Task 2 — Fingerprint journey (P6 / P8 / P9 alignment)

### Capability truth table

| Capability | Current state |
| --- | --- |
| Fingerprint **capture** (HID DP4500) | Available — sample discarded |
| BioStar **visitor sync** | Available — user record, not biometric template |
| Fingerprint **enrollment** | Unavailable — no Suprema / HID→BioStar template path |
| Fingerprint **verification / matching** | Unavailable |

### Implemented labelling

`presentBiometricJourneyStatus()` drives kiosk confirm + fingerprint step:

- Capture: Not started / Captured
- Enrollment: Enrollment unavailable (Enrolled only if externally confirmed)
- Verification: Verification unavailable (Verified only if matching succeeds)
- Explicit limitation copy: capture ≠ enrollment ≠ verification

First-time path today: Confirm identity → Consent → Capture → BioStar sync (if required) → Check-in.  
Returning path today: Reuse visitor profile + photo + BioStar mapping when valid; **do not** claim enrollment reuse or matching until those services exist.

### Preserved demonstration

HID capture → discard → BioStar visitor synchronization remains the operational demo. No biometric verification badge is set from capture alone.

## Task 3 — Validation

| Scenario | Result |
| --- | --- |
| Mobile camera capture UI | Implemented (browser/device verification still physical) |
| Photo retake / confirm | Implemented |
| Upload fallback | Implemented + unit tested |
| Photo persistence rules | Unit tested |
| Kiosk photo retrieval | Covered by prior fast check-in work |
| Returning visitor photo reuse | Prefill + UI note |
| Missing camera permissions | Error + upload fallback |
| Fingerprint enrollment status handling | Unit tested (`presentBiometricJourneyStatus`) |
| TypeScript | `tsc --noEmit` clean (run with this change set) |
| Unit tests | `precheckin-photo-capture.test.ts` + prior photo/policy tests |

## Remaining physical checks

- Take Photo on a real phone (front camera + permission grant/deny).
- Confirm captured photo appears on kiosk identity confirmation.
- Confirm capture still never flips enrollment/verification to success.

## Distinction

| Label | Meaning |
| --- | --- |
| Implemented | Code shipped |
| Unit tested | Automated assertions passed |
| Physically verified | Requires live mobile + kiosk hardware run |
