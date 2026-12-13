# Fast Check-In Validation

Rack Centre POC — photo recognition, streamlined kiosk journey, intelligent BioStar synchronization.

Date: 13 Dec 2026

## 1. Photo issue root cause

**Implemented · Unit tested · Data inspected on Neon**

Root cause for `Photo required: A visitor photo is required before check-in`:

1. Historical completed pre-check-ins often stored only `photoName` (filename) with **no** `photoDataUrl`.
   Examples observed: `placeholder.jpg`, `Profile on file`, `visitor.jpg`, product image filenames.
2. `storedImageUrl()` correctly rejects filenames — a name alone is not a photograph.
3. `persistPreCheckInMedia()` therefore never wrote `Visitor.photoUrl` or a `check_in.capture` event for those rows.
4. Rack Centre check-in now **always** requires a real visitor photograph for officer confirmation. Filename-only rows correctly fail the gate.
5. When a real data URL **was** persisted (e.g. Dev Leumas), extract + policy accept it and check-in succeeds.

Secondary UX gaps (fixed):

- Confirm screen showed initials only — officers could not compare the stored photo.
- Kiosk check-in did not pass `photoUrl` even when the profile already had one.
- Pre-check-in review could show a filename as if a photo existed.

## 2. Photo persistence fix

**Implemented · Unit tested**

| Change | Status |
| --- | --- |
| Recover valid `photoDataUrl` from completed pre-check-in draft onto visitor + visit event before policy | Implemented (`recoverPreCheckInPhotoForVisit`) |
| Rack Centre Odoo-linked check-in forces `requireVisitorPhoto: true` | Implemented |
| Pass stored photo into `runKioskCheckIn` | Implemented |
| Profile API returns `storedImageUrl`-filtered photo only | Implemented |
| Pre-check-in review shows “Not uploaded” unless a real image URL exists | Implemented |
| Filename-only drafts still rejected by `preCheckDraftProblems` | Preserved · unit tested |

Recovery never invents a photo from a filename. Missing/corrupt photos remain blocked with a clear outstanding-requirements panel.

## 3. Screens consolidated or removed

**Implemented**

| Before | After |
| --- | --- |
| Scan / Find → Confirm → Validate → Compliance → Fingerprint → Check-In (6) | Scan / Find → Confirm → Fingerprint → Check-In (4) |
| Separate Validate / Compliance progress steps | Folded into Confirm (blockers map onto Confirm) |
| Manual Continue after successful capture + BioStar sync | Auto-advance to check-in after success |
| Success “Finish” | “Process next visitor” + session clear |

## 4. Final kiosk workflow

**Implemented**

1. **Scan QR / Find Visit** — resolve visit; warm HID WebSDK; no BioStar writes.
2. **Confirm identity** — photograph, name, company, request, window, identity, HSE, devices, photo status, outstanding items; officer confirms match.
3. **Fingerprint capture** — explicit consent → HID capture → discard sample → BioStar sync only if required → auto check-in.
4. **Check-in** — existing Entriss services; success screen; next visitor.

Incomplete visitors see **Additional information required** with only outstanding items (photo / identity / HSE). Device declaration is advisory and does not hard-block fingerprint when other gates pass.

## 5. HID performance improvements

**Implemented · Browser warm-up wired · Physical capture not re-verified in this pass**

- SDK scripts load when QR scan / confirm mounts (not only at fingerprint step).
- Script tags remain singleton-loaded (`ensureHidFingerprintSdkLoaded`).
- Capture client cancels on unmount; samples still discarded immediately.
- Timing marks: `fingerprint_start_to_capture`, `capture_to_biostar`.

## 6. BioStar synchronization optimization

**Implemented · Unit tested (skip policy) · Live skip not re-measured in this pass**

- `canSkipBioStarUserWrite` skips create/update when:
  - BioStar user reference exists
  - no `lastError`
  - access not revoked / revocation_pending
  - `lastSyncedAt` within 6 hours
  - same `lastVisitId`
  - same synced access window
  - name unchanged (when previously recorded)
- Skip still performs a light `getUser` existence check before trusting the mapping.
- Link now stores `lastSyncedWindowStart`, `lastSyncedWindowEnd`, `lastSyncedName`.
- UI statuses: Not required / Pending / Synchronizing / Synchronized / Failed / Not connected.
- Capture success ≠ enrollment (enrollment remains “Enrollment unavailable”).

## 7. Conditions for skipping BioStar updates

Skip only when all of the above hold. Otherwise create/update proceeds through the existing idempotent `ensureBioStarUserCore` path.

BioStar unavailable still fails closed for the capture-sync success path (`bothSucceeded` false). Check-in gate behaviour for BioStar failure is unchanged: fingerprint/sync step must succeed before auto check-in; no new fail-open rule.

## 8. New visitor test results

| Scenario | Result | Evidence |
| --- | --- | --- |
| Filename-only pre-check-in | Blocked as photo missing | Neon draft inspection + unit tests |
| Valid data URL photo | Accepted by policy | Unit test + Dev Leumas historical CHECKED_IN |
| Policy PHOTO_REQUIRED without photo | Throws | Unit test |
| Policy with data URL | Passes | Unit test |

## 9. Returning visitor test results

| Scenario | Result | Evidence |
| --- | --- | --- |
| Unchanged mapping + window | Skip allowed | Unit test (`canSkipBioStarUserWrite`) |
| Changed window | Sync required | Unit test |
| Stale mapping (>6h) | Sync required | Unit test |
| Different visit id | Sync required | Unit test |

## 10. Performance measurements

**Instrumentation implemented · Live averages not fabricated**

Client marks (`[KIOSK_TIMING]`):

1. QR → confirm  
2. Confirm → fingerprint start  
3. Fingerprint start → capture success  
4. Capture → BioStar confirmation  
5. BioStar → check-in completion  
6. QR → check-in total  

Unit test verified duration recording (450 ms synthetic).  
**Physical averages / medians / slowest stages: not measured in this pass — require live kiosk + HID + BioStar run.**

## 11. Security gates preserved

- Approved Odoo request / visit status  
- Access window  
- Prembly identity (when required)  
- HSE validity (when required)  
- Real visitor photo (Rack Centre)  
- Explicit fingerprint consent  
- Org scoping / server authorization / audit  
- Idempotent check-in  
- No biometric storage / no BioStar fingerprint templates  
- Capture ≠ enrollment  
- No claim of physical access grant from BioStar user sync alone  

## 12. Remaining blockers

- Historical visitors with filename-only pre-check-in still need a real photo capture before check-in (by design).
- Device declaration remains advisory on the kiosk (not a hard gate in existing policy).
- Deployed Vercel hosts still cannot reach laptop localhost BioStar / HID agent.

## 13. Physical tests still required

| Item | Status |
| --- | --- |
| HID DP4500 capture after warm-up | Physically required |
| Auto-advance check-in after capture+sync | Physically required |
| Returning visitor BioStar skip latency | Physically required |
| Officer photo comparison on confirm | Browser / physical |
| Queue of multiple arrivals | Physical |

## Distinction legend

| Label | Meaning |
| --- | --- |
| Implemented | Code shipped in this change set |
| Unit tested | Automated tests passed locally |
| Browser tested | Not fully re-run in this pass |
| Physically verified | Not claimed without live HID/BioStar |
| Externally blocked | Vercel ≠ localhost BioStar / reader |
