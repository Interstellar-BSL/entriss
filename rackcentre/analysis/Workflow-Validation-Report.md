# Rack Centre workflow validation

Reviewed on 10 December 2026 against Entriss Demo with Rack Centre mode on. The signed-in user was the organization owner. Counts below were read from the application and from the same database the app uses.

Import was not started again. Two manual sync runs are still marked running, and another full import would not make those records finish.

## Verdict

| Step | Result |
| --- | --- |
| 1. Access request import | Data is present. The sync record does not match it. |
| 2. Access request detail | Opens and shows the visitor, window, and sync row. |
| 3. Visitor linking | Request visitors are linked to visitor records. None are linked to a visit. |
| 4. Secure invitation | A UUID link was issued. An invalid token is rejected. |
| 5. Draft recovery | The saved step and email came back after a reload. |
| 6. Pre-check-in completion | Submitted on a request that is still inside its window. |
| 7. QR generation | A PNG was returned. It is not a visit QR, and no visit exists to scan. |
| 8. Time window validation | The detail page applies the rule. Check-in cannot, because there is no visit. |
| 9. Dashboard metrics | The numbers match their queries. Two of those queries do not describe the work on screen. |

The review invitation on REQ0000057661 was completed to prove the QR, then revoked. The public link now returns “This pre-check-in link has been revoked.” The visitor row returned to **Not started**.

## 1. Access request import

The list shows **1,880** requests. That matches the stored access requests. Every stored request has a start and an end. Every request visitor has those bounds copied onto the link.

The latest sync row does not describe that import:

- Status **Running**, started 10 December 2026 at 6:47 AM Lagos, `finishedAt` empty, requests seen 0.
- An older manual run from 9 December 2026 is also still **Running** with requests seen 0.
- The only finished run is **Failed**, and its finish time is earlier than its start time.
- The Command Centre integration card repeats the stuck run: “Started 6:47 AM” and “Running”.
- REQ0000057661’s sync panel says the same: status **Running**, last sync 10 December 2026 at 6:47 AM.

A run that is killed before its `finally` block never records seen, created, or failed counts. Nothing stops a second manual run while one is still **Running**. The `visitsCreated` column on the sync row is never written. Import does not create visits.

**Run Sync** is on the access request list for a user who can sync. It was not clicked.

## 2. Access request detail

REQ0000057661 opens from search. The page shows the company, host, purpose, one visitor, the access window, arrival **Within window**, pre-check-in state, QR state, and the sync panel.

Gaps on that page:

- Location is always “—”.
- The tested visitor has no email and no phone on the row.
- No access card was stored.
- The visit date and the access-window column omit the year. The list page includes the year. On the Command Centre, a 2022 window is shown as “Nov 28, 2:14 PM – Dec 3, 2:14 PM”, which reads as a current visit.
- Check-in status is taken from the Odoo snapshot. This visitor is **Checked out** even though Entriss has no visit for the request.

The back link to **All requests** works.

## 3. Visitor linking

| Record | Count |
| --- | --- |
| Request visitors | 3,538 |
| Visitors with an Odoo partner id | 2,227 |
| Visitors attached to more than one request | 590 |
| Request visitors with a visit id | 0 |
| Visits with an access request id | 0 |

Linking the Odoo partner to a visitor record works, including reuse of the same person across requests. Linking that person to an Entriss visit does not happen. The visits API total is 0, which matches the visits list under Rack Centre isolation.

Without a visit, reception and the kiosk have no Rack Centre arrival to check in, and completion cannot issue a visit QR.

## 4. Secure invitation generation

On REQ0000057661, **Create link** returned a UUID invitation and changed the row to **In progress**. The raw token was shown once in the page notice. Only the hash is stored.

`GET /api/v1/pre-check-in/` with a well-formed but unknown UUID returns **404** and “This pre-check-in link is not valid.”

After revoke, the same invitation returns **410** and “This pre-check-in link has been revoked.”

The expired invitation already on REQ0000032466 is different. Its stored status is still **IN_PROGRESS**, while `expiresAt` is 3 December 2022, the same instant as the request window. Issuing a link after the window has ended creates an invitation that is already expired. The detail page can show **Expired** for that row while the database status stays **In progress**.

## 5. Pre-check-in draft recovery

On the new invitation:

- The reference was filled from the request.
- A test email was entered and **Continue** moved the form to Visitor Details.
- A full reload opened Visitor Details again, not Registration.
- **Back** showed the same reference and the same email.

The test address was kept in the draft. It was not written onto the visitor, because that visitor has no stored email and completion does not update the visitor record.

## 6. Pre-check-in completion

The same invitation was submitted through the public form: phone, a photo filename, both identity acknowledgements, and the safety acknowledgement. The success heading was “Pre-check-in submitted”. The page states that no facility access was granted and no identity provider was contacted.

The access-request row then showed **Completed** and QR **Ready**.

Identity verification and safety are acknowledgements only. No identity number is collected.

## 7. QR generation

The success page loaded `/api/v1/pre-check-in/{token}/qr`. The response was **200** `image/png`, and the file starts with a PNG signature.

The stored token is a pre-check-in pass (`entriss.precheck.v1`), not a visit QR. The request visitor’s `visitId` is null, so completion cannot call the visit QR issuer. The kiosk resolver only accepts a visit token. Scanning this code cannot check the visitor in.

Before completion the row said QR **Not available**. After revoke it says **Not available** again, and the revoked URL no longer returns the image.

## 8. Time window validation

The rule on the detail page matches the service:

- REQ0000057661 runs through 11 December 2026 at 10:00 AM Lagos. During this review the arrival cell said **Within window**.
- REQ0000032466 ended in 2022. Its arrival cell said “Access window expired at 2:14 PM.” The year is not in that sentence.

Organization settings show early grace **0** and late grace **0**.

Check-in and force check-in both call the same arrival check, and a denial would write `access_window.early_arrival` or `access_window.expired`. Both audit actions are still **0**, and the dashboard shows **0** and **0**. That is consistent with the audit table. It is not evidence that a kiosk or reception denial has been exercised. There is no Rack Centre visit to arrive against, so the denial path cannot run for imported visitors.

The kiosk itself opens, but it is the Entriss kiosk: the page has no Rack Centre product marker. **Find booking** does not apply the Rack Centre visit filter, so it can still return an ordinary Entriss visit. Those visits are hidden from the visits list while this flag is on.

## 9. Dashboard metrics

| Metric | Shown | Compared with |
| --- | --- | --- |
| Active access requests | 50 | Requests whose window end is null or still in the future. Match. |
| Visitors onsite | 0 | No Rack Centre visit is checked in. Match. |
| Pending pre-check-in | 3,538, then 3,537 after the review completion | All 3,538 request visitors minus active completed pre-check-ins. The arithmetic matches. The label does not. |
| Pending check-outs | 0 | Reception overdue count. Match. |
| Early arrival attempts | 0 | Audit rows for today. Match. |
| Expired access attempts | 0 | Audit rows for today. Match. |

Pending pre-check-in counts every imported visitor back to 2022, including people whose window has already ended and who were never sent a link. It is not the count of the 50 active requests. After the review completion it dropped by one, then the revoke removed the completed row and the count returns to the full historical set. Revoked invitations are not subtracted or shown.

The five requests under the active count are the five most recently stored requests, not the five active ones. They are historical, and their dates omit the year.

There is no weekday trend from visits. The chart stays empty because no visit is linked.

## Broken links

Visible destinations that were opened all resolved: Overview, Access requests, an access-request detail, the public invitation, the kiosk, and reception.

These links go somewhere else than their label:

- The top-bar **Help** icon opens organization settings.
- **Add visitor** on the Command Centre opens `/visits/new`, the Entriss visit form, not a Rack Centre visitor or access request.

No visible sidebar link 404’d. Batch registration, HSE, check-out, the audit log, and integrations are omitted rather than linked.

## Missing navigation

The sidebar shows Overview, Visitors, Visits, Access Requests, Self Check-In, Reception, Reports & Analytics, and Settings.

Not in the menu, and not reachable as a Rack Centre screen:

- Audit log. Early and expired arrival attempts have nowhere to be read except the two dashboard numbers.
- Integrations. Odoo sync is only the **Run Sync** button on access requests. The dashboard card says Odoo is running and that BioStar, HID, and Kantech are not connected.
- Check-out. The unimplemented item points at `/kiosk`, the same place as self check-in.
- Batch registration and HSE. Those were left out of this workflow on purpose.

Self check-in leaves the Rack Centre shell and opens the Entriss kiosk.

## Invalid counts

- Pending pre-check-in (3,538) is every request visitor who does not have an active completed pre-check-in. It is not limited to the 50 open windows.
- The Command Centre list is “latest stored”, while the number beside it is “still inside the window”.
- Sync counters on the running rows are 0 even though 1,880 requests and 3,538 visitor links were stored.
- Window text without a year makes old requests look current next to those counts.

Active requests, visitors onsite, pending check-outs, and the two attempt counts match the queries that produce them.

## Missing permissions

Invitation issue and revoke require `access_request:read`. That permission is also what shows the Access Requests item. Receptionist, Security, Host, and Viewer do not have it, so they cannot open a request or issue a link.

Receptionist and Security can check a visit in, but they cannot see the access request the visit would have come from.

`visibleRackCentreNav` treats its permission list as “any of these”. Self Check-In and Reception both include `visitor:read`, so a Viewer, who cannot check anyone in, still sees both items.

Settings is also shown to anyone with `visitor:read`.

Owner and Admin do have `access_request:read` and `integration:sync`. This review used the owner, and **Run Sync** was visible.

## Unhandled edge cases

- A sync process that stops before it finishes leaves a **Running** row forever. A later sync does not close it.
- Issuing an invitation after `windowEnd` stores **In progress** and an `expiresAt` already in the past. Draft save is rejected because the link is expired.
- Completion with no visit issues a pre-check-in pass that the kiosk cannot resolve.
- Kiosk booking search is not limited to Rack Centre visits, while the visits list is.
- The arrival check never runs for imported visitors until a visit exists. Force check-in has the same gap: there is nothing to force.
- Replacing or revoking an invitation clears a visit QR only when the visit token matches. With no visit, that branch does nothing.
- A visitor with no email can confirm any typed address. The address stays in the draft only.

## Inconsistent statuses

- REQ0000057661 at once said Odoo check-in **Checked out**, arrival **Within window**, pre-check-in **Not started**, and QR **Not available**. After submit it said **Completed** and **Ready** while check-in was still **Checked out**. After revoke, pre-check-in went back to **Not started** even though the notice said the link was revoked. The revoked row is inactive, so the badge does not say **Revoked**.
- REQ0000032466 is **IN_PROGRESS** in the database and expired on the detail page.
- A completed pre-check-in stays **Completed** in the status mapper even after `decideInvitationAccess` would call the link expired. Expiry is checked only when the stored status is not **Completed**.
- The access-request sync badge says **Running** for an import that has already written the request.
- The dashboard says Odoo is live and the sync is running. The sync row has no finished time and no processed count.

## What still blocks one arrival

An imported visitor can be reviewed, invited, and can finish pre-check-in. The chain stops before arrival:

1. Import never creates a visit.
2. The QR from completion is not a visit token.
3. The kiosk and reception therefore have no Rack Centre visit on which to apply the access window.
4. Early and expired attempt counts stay at 0 until that visit exists and someone arrives outside the window.
