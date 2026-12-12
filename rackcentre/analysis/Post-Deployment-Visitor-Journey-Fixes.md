# Post-Deployment Visitor Journey Fixes

**Date:** 12 December 2026  
**Branch:** `rackcentre-poc`  
**Scope:** Rack Centre organization only — no Entriss generic redesign, no deployment architecture changes.

---

## 1. Post-pre-check-in QR email

### Root cause

`completePreCheckIn` issued the visit QR and showed it on the public success screen, but never called the mailer. Only the earlier invitation email (`PRECHECKIN_INVITATION`) existed.

### Fix

- Added `lib/rack-centre/arrival-qr-email.ts` + `arrival-qr-message.ts`.
- On successful completion + QR attach, sends `PRECHECKIN_ARRIVAL_QR` via Graph/SMTP with visitor name, request reference, site, access window, arrival instructions, and the **actual visit QR** image.
- Idempotent for the same QR payload (`arrival-qr:{preCheckInId}:{hash}`).
- Staff resend: `POST /api/v1/access-requests/{id}/pre-check-in` with `intent: "resend-arrival-qr"`.
- Initial invitation email path unchanged.

### Verification

- Unit: arrival email content (no NIN).
- Live mailbox send: **not claimed in this session** (requires deployed Graph/SMTP + controlled mailbox).

---

## 2. Visitor identity matching (batch registration)

### Root cause

`findVisitor` matched by email **or** phone alone, then silently reused that profile. Invitation used the **stored** first/last name. Entering “Bello Yahaya” with Samuel Adebanji’s email therefore saved and emailed as Samuel Adebanji.

### Fix

- New `lib/rack-centre/visitor-identity-match.ts` — name comparison is required for safe reuse.
- `decideBatchDuplicate` now returns `identity-conflict` when contact matches but names differ.
- API returns `BATCH_IDENTITY_CONFLICT` (409) with existing vs entered names.
- Batch UI requires authorized resolution:
  - **Same person — reuse profile** (keeps original name; no silent rename)
  - **Different person — create separate profile** (original untouched)
- Invitation always uses the profile that was linked, never a mismatched typed name.

### Existing records needing manual correction

Any visitor already linked under the wrong profile (e.g. Bello registered onto Samuel’s visitor id) must be corrected operationally:

1. Do **not** delete historical visits blindly.
2. Prefer: create the correct visitor profile, move/re-issue the request link and invitation for the correct person, revoke the incorrect invitation.
3. Leave Samuel’s historical profile intact.

### Verification

- Unit: same email same person; same email different name; same phone different person; reuse/create resolutions; returning-visitor skip logic unchanged.

---

## 3. QR scanner input (CECON keyboard wedge)

### Root cause

1. Inter-character idle was too aggressive for slower wedges; buffer could reset mid-scan.
2. Scanners that omit Enter/Tab never auto-submitted.
3. URL-wrapped payloads were not stripped to the `entriss.v1…` token.
4. Capture used bubble-phase listeners only; UI feedback when nothing resolved was weak.

### Fix

- Wider inter-character window + **auto-submit after idle** when no terminator arrives.
- Capture-phase `keydown` listener; URL/token extraction; payload validation before resolve.
- Clearer kiosk copy that the USB scanner is listening; Find My Visit remains fallback.
- Resolve path also extracts embedded tokens.

### Physical hardware

**Not claimed passed.** CECON CEO01GT-OM must be re-tested on the kiosk workstation after deploy. This change is software readiness only.

---

## 4. Pre-check-in photo reuse

### Root cause

Pre-check-in stored **filename only** (`photoName`). Kiosk/policy require a real `photoUrl` / data URL (`storedImageUrl`). Filename failed the gate → “photo required” again.

### Fix

- Draft now stores `photoDataUrl` (and optional ID `documents`).
- UI reads the file via `FileReader` and persists it.
- On completion: writes `visitor.photoUrl` and a `check_in.capture` visit event (photo + documents).
- Returning visitors prefilled from existing `visitor.photoUrl`.
- Media extraction ignores filenames so they cannot fake compliance.
- Document requirement: optional upload at pre-check-in; if branch requires documents and none were stored, the kiosk still enforces `DOCUMENTS_REQUIRED` (no bypass).

### Verification

- Unit: filename-only rejected; data URL accepted; documents retained.
- Live kiosk check-in with a freshly completed pre-check-in photo: **needs operator re-test after deploy**.

---

## 5. Visitor status indicators

### Root cause

Find My Visit (and some detail surfaces) rendered status as plain text without semantic badges.

### Fix

- `lib/rack-centre/status-badge.ts` + `RackCentreStatusBadge` using existing `.status` / `.success` / `.warning` / `.danger` / `.info` design tokens.
- Applied to Find My Visit results and Visit Detail.
- Access Requests / Reception already used status tones; left intact.

---

## 6. Returning visitor behaviour (P6)

### Validation (no rebuild)

Existing `assessReturningVisitor` / step skip logic remains:

| Case | Behaviour |
| --- | --- |
| Verified identity | Skip Prembly when status is Verified |
| Valid HSE | Skip induction when Completed |
| Expired HSE | Re-require induction |
| Failed / manual review identity | Reverify |
| New approved visit | New invitation + new QR (unchanged) |
| Different person, same email | Now blocked by batch identity conflict (see §2) |

Unit tests for returning visitors still pass.

---

## 7. Tests run

| Check | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| Identity match / batch duplicate / photo draft / arrival email / status badges / QR wedge / returning visitor / device adapters / visit presentation | **58 passed** |

### Not verified in this session

- Live Graph/SMTP delivery of the new arrival QR email
- Physical CECON scan → visit resolve
- Full browser E2E with Prembly (billable) or live visitor mutation
- Fingerprint capture (out of scope; still blocked on HID agent/WebSDK)

---

## 8. Remaining blockers

1. Redeploy these fixes to the POC host.
2. Controlled mailbox proof of arrival QR email.
3. On-site CECON acceptance of a real invitation/arrival QR.
4. Manual correction of any already-mislinked visitor profiles (Samuel / Bello class of defect).
5. If branch settings require documents and none were uploaded at pre-check-in, kiosk will still ask for documents (by design).

---

## 9. Files touched (high level)

- Batch: `batch-registration.ts`, `batch-registration.service.ts`, batch UI, `visitor-identity-match.ts`
- Email: `arrival-qr-email.ts`, `arrival-qr-message.ts`, pre-check-in complete path, resend API intent
- Photo: `precheckin-draft.ts`, precheckin types/UI/service, `check-in-media.ts`, `stored-image.ts`
- QR: `qr-wedge.ts`, keyboard-wedge adapter, normalize, resolve-qr-with-retry, kiosk copy
- Status: `status-badge.ts`, Find My Visit, Visit Detail
- Errors/API: `ServiceError.details`, `BATCH_IDENTITY_CONFLICT` handling
