# Batch Registration Validation

Date: 10 December 2026

An unexpected visitor can be added to an approved Rack Centre request from Batch Registration. The addition stays inside Entriss. The Odoo source record is not updated and nothing is synchronized back.

## What was exercised

Request: REQ0000057996 (Rack Centre Ltd), still inside its access window through 11 December 2026, 3:00 PM.

The request had 1 visitor imported from Odoo, not 3. After the addition the count is 1 / 2:

- 1 = visitors imported from Odoo (`addedLocally` false)
- 2 = visitors actually on the request

Visitor added: Ngozi Batch, company Rack Centre, designation Escort. Reason: “Arrived with the approved party and was not on the imported request.”

Screens used:

- Batch Registration (`/access-requests/batch`), opened from the request with the request preselected
- Access request detail
- Command Centre

## Workflow

1. Reception or Command Centre opens Batch Registration, or uses Add visitor on the request.
2. The form records full name, company, email, phone, designation, and the reason for the addition.
3. A Rack Centre visitor link is created on the request with `addedLocally` true. A new profile receives an internal `local:` partner key so it stays inside the Rack Centre visitor list. An existing profile is reused when the duplicate rules allow it, and that profile’s existing partner key is left unchanged.
4. Visit projection creates an APPROVED Entriss visit on the same request, with the request window copied onto the link and the visit.
5. An invitation is issued. Pre-check-in starts at In progress. The visit QR stays unavailable until pre-check-in is complete, which is the same rule as an imported visitor.
6. From there the visitor continues through pre-check-in, the visit QR, kiosk, and reception on the existing path.

Recorded for this addition:

| Step | Result |
| --- | --- |
| Visitor profile | Created. No matching email or phone existed. |
| Request link | `addedLocally` true. Content hash and source update time are empty. |
| Visit | APPROVED and linked to REQ0000057996. QR not issued. |
| Invitation | Issued. Detail shows pre-check-in In progress · 20%. |
| Access window | Nov 20, 2026, 3:50 PM – Dec 11, 2026, 3:00 PM. Within window. |
| Detail status | Approved, with source text “Odoo: Not in snapshot”. |
| Command Centre | REQ0000057996 shows 1 / 2. |
| Odoo request row | `updatedAt` is earlier than the exception. The stored snapshot does not contain the new email. |

Empty-form validation shows: first and last name, email, phone, and reason are required.

## Duplicate handling

Matching is email first, then phone, among visitors that are not deleted.

| Situation | Result |
| --- | --- |
| No matching profile | A profile is created. Confirmed for Ngozi Batch. |
| Already on this request | Blocked. Message: “This visitor is already on REQ0000057996.” Confirmed in the form. |
| Already on another request whose window is still open, or has no end | Blocked. Message: “This visitor is already on another active request (REQ0000057996).” Confirmed by trying the same person on REQ0000057284. |
| Matching profile whose other requests are already closed | The existing profile is reused and a second profile is not created. Covered by the decision tests. Not repeated in the browser, because the live profile is on an open request. |

A reused profile keeps its current name, company, and phone. The form does not overwrite them. The reason and designation are stored on the exception.

## Visitor creation

New profiles are normal Entriss visitors with `odooPartnerId` set to `local:` plus a unique id. That key is not an Odoo partner id and is not sent to Odoo. The request link uses its own `local:` key. Imported rows stay `addedLocally` false, which is the original count.

`RegistrationException` stores the request, the visitor, the request-visitor link, the visit, the user, the time, the reason, the designation, and status `ADDED`.

## Visit projection

`projectRequestVisitor` runs for the new link only. If it cannot create a visit, the new link is removed and a profile created for this attempt is removed. A reused profile is not deleted. The visit is then included in analytics invalidation.

The live visit is APPROVED, linked to the access request, and has no QR yet.

## Audit events

Both records exist for this addition, with an actor and the reason:

- Audit log action `VISITOR_ADDED` on resource type `access_request`, for REQ0000057996.
- Visit timeline event `visitor.added`, labelled “Visitor added”.

The audit metadata includes the visitor, the request-visitor link, the visit, the reference, the reason, the designation, and whether an existing profile was reused. It does not include the invitation token.

## Remaining limitations

- The visit QR is issued only when pre-check-in is completed. This addition stopped at the issued invitation, which is the same point an imported visitor reaches before arrival. Kiosk check-in and reception were not repeated for this person; that path was already validated for an imported visitor on this request.
- If issuing the invitation fails, the visitor and visit remain. Staff can use Create link on the request.
- A later Odoo import does not delete local links, does not write them back, and does not refresh the window copied onto a local link at creation time.
- A request whose window has already ended is rejected.
- Batch Registration requires the existing Access Request read and Visitor create permissions. The permission catalog was not changed.
- The request dropdown loads the first 100 open requests, plus the request passed in from Add visitor when that request is still open.
- The original count is the number of imported visitors on the request. REQ0000057996 currently has 1 imported visitor, so the displayed ratio is 1 / 2.
