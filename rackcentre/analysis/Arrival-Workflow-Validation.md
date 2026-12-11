# Arrival Workflow Validation

Simulated on 10 December 2026 for **REQ0000057996** (Rack Centre Ltd), visitor **Alawiye lateef**, host Super Admin, branch Lagos. The access window shown on the request is Nov 20, 2026, 3:50 PM – Dec 11, 2026, 3:00 PM, so the arrival was inside the window.

No approved Rack Centre visit had a visit QR before this run. Pre-check-in was completed for this visitor first, which is what issues the visit QR. The arrival steps below start from that QR.

## Result

| Step | Result |
| --- | --- |
| 1. Visit exists | Pass. Projected visit is approved and linked to the request. |
| 2. Visit QR exists | Pass, after pre-check-in. The success screen rendered the QR image. The visit then had a QR expiring Dec 11, 2026, 6:00 PM. |
| 3. Kiosk resolves the QR | Pass at the kiosk resolve endpoint. The scan screen was open. This browser has no camera, so the scanner did not decode the image itself. The same resolve call the scanner uses returned the visit, status Approved, QR valid. |
| 4. Kiosk applies access-window validation | Pass on the allow path. Check-in was not denied as too early or expired. |
| 5. Kiosk allows check-in | Pass, after the required photo and document were supplied. The first attempt was rejected because the photo was missing. |
| 6. Reception can see the visitor | Pass. Reception showed 1 checked in, Alawiye lateef, 9:46 AM, Lagos. |
| 7. Reception workflow | Pass. Check-out, force check-out, badge, visitor 360, and visit actions were available. Check-out completed. |
| 8. Visit becomes checked in | Pass. Kiosk issued badge LAG-001 and showed Checked in, Dec 10, 2026, 9:46 AM. |
| 9. Command Centre metrics update | Pass. Pending pre-check-in moved from 100 to 99 after completion. After check-out, visitors onsite is 0, pending check-outs is 0, and the activity panel says nobody is checked in. Reception showed the onsite count move from 1 to 0. Early and expired attempt counts stayed 0, which matches an allowed arrival. |
| 10. Visit can be checked out | Pass. Reception check-out returned successfully. The on-site list became “No visitors currently on-site.” Recent activity shows Last Dec 10, 2026, 9:47 AM. |

## Successes

- The projected visit was found by kiosk booking search as one approved booking for REQ0000057996, scheduled Nov 20, 2026, 3:50 PM, branch Lagos.
- Identity confirmation, capture, check-in, badge, reception, and check-out all ran on the existing Entriss visit.
- The access window allowed the arrival. The denial messages were not shown.
- Completing pre-check-in reduced the operational pending count by one.
- Dates on the kiosk home, booking result, badge detail, reception recent activity, and Command Centre windows include the day, month, year, and time.

## Failures

- No in-window visit already had a visit QR. QR generation still depends on finishing pre-check-in. Imported visitors cannot arrive on a QR until that step is done.
- The kiosk camera could not scan. Resolution was proven through the kiosk resolve endpoint while the Scan QR screen was open, then check-in continued through Find Booking.
- Kiosk check-in is blocked until a photo and a supporting document are captured. The first check-in returned “A visitor photo is required before check-in.” This environment has no camera, so those captures were supplied on the capture step and the second check-in succeeded.
- Access request detail still labels check-in from the imported Odoo snapshot. Before this arrival it already said Checked out for this visitor, while the Entriss visit was Approved and had not arrived. The screen is not reading the projected visit.

## Screens used

- Access request detail for REQ0000057996
- Remote pre-check-in (registration, visitor details, identity, safety, review, QR success)
- Kiosk home, Scan QR, Find Booking, identity confirmation, photo and documents, badge
- Reception command center
- Command Centre overview

## Remaining blockers

- A visitor cannot be checked in from the kiosk QR scanner on a device with no working camera. Find Booking is the working fallback and does enforce the access window.
- Organization settings require a visitor photo and a document. A kiosk without a camera stops before check-in and tells the visitor to see reception.
- Access request detail check-in status can disagree with the Entriss visit because it still displays the Odoo snapshot.
- The kiosk badge preview has one line, “CHECKED IN Dec 10, 9:46 AM,” that omits the year. The line under it includes the year.
- Reception recent visitors show the same last time, Dec 10, 2026, 9:06 AM, for many people who were not part of this arrival. The arrival visitor’s own last time updated correctly to 9:47 AM.
- The Next.js hydration overlay on the Rack Centre top bar sat over the reception Check out button. The button’s action still completed.
