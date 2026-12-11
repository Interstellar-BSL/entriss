# Audit log validation

Date: 11 December 2026

The Audit Log is its own destination in the Rack Centre menu, between Reports & Analytics and Integrations. It reads the operational audit store and shows who acted, what happened, which visitor and request were affected, when it happened, and the outcome. Reports keeps a separate Audit Activity summary. Visitor journeys and the existing report calculations are unchanged.

Checked signed in as the Rack Centre owner.

## Events displayed

The register is newest first. These events are in this workspace:

| When | Event | Visitor | Request | Actor | Outcome |
|---|---|---|---|---|---|
| 11 Dec 2026, 3:02 PM | HSE completed | Omosemba Michael | REQ0000032581 | Visitor | Completed |
| 11 Dec 2026, 3:02 PM | HSE started | Omosemba Michael | REQ0000032581 | Visitor | In progress |
| 11 Dec 2026, 8:10 AM | Identity reused | Samuel Adebanji | REQ0000058014 | Visitor | Reused |
| 11 Dec 2026, 8:10 AM | HSE reused | Samuel Adebanji | REQ0000058014 | Visitor | Reused |
| 11 Dec 2026, 8:10 AM | Returning visitor recognised | Samuel Adebanji | REQ0000058014 | Visitor | Recognised |
| 11 Dec 2026, 6:57 AM | Invitation resent | Not recorded | REQ0000058014 | System | Sent |
| 11 Dec 2026, 6:21 AM | Visitor added | Not recorded | REQ0000058014 | System | Added |
| 10 Dec 2026, 10:30 AM | Visitor added | Not recorded | REQ0000057996 | System | Added |

Today’s counts on that unfiltered view: 7 audit events, 2 visitor events, 3 HSE events, 1 identity event.

The register also accepts these operational events when the store has them: invitation sent, pre-check-in completed, identity verified, identity reverification required, identity failed or pending or in review, check-in, check-out, forced check-in, forced check-out, arrival too early, access window expired, QR verified, QR check failed, approval granted, approval rejected, and Odoo outbound queued, succeeded, or failed. This workspace has no rows for those yet. A completed pre-check-in from now on writes `PRECHECKIN_COMPLETED`.

Staff password, membership, and organization rows stay out of this register.

## Filters tested

Filters combine, and they apply to the register, the export, and the today counts.

| Filter | Result |
|---|---|
| Search `Omosemba` | 2 events, both for Omosemba Michael |
| Event type Identity verified | Empty state: “No identity events were recorded during this period.” Today counts all drop to 0. |
| Event type Identity reused | 1 event |
| Event type HSE completed and status Completed | 1 event |
| Request `REQ0000032581` on the Excel export | File contains that request only |

## Exports tested

CSV and Excel both returned 200 for the current filter.

CSV columns: Date, Event, Visitor, Request, Actor, Status, Details. The Omosemba search export includes Omosemba Michael. The Excel export is a spreadsheet file.

## Detail panel

Opening HSE completed shows the event, 11 Dec 2026 3:02 PM, Omosemba Michael, REQ0000032581, actor Visitor, status Completed, and the induction detail with the expiry. Metadata lists the expiry, completion time, course version, and request reference. The visible panel does not show a database id.

Related records open as Visit, HSE completion, Access request, and Visitor profile. HSE completion lands on Safety inductions with the visitor field set to Omosemba Michael and that one completed row. There is no separate pre-check-in or identity screen, so those links appear when the visit or visitor profile can open them. Outbound Odoo links to Integrations when the event is an outbound event.

## Report

Reports & Analytics includes Audit Activity beside the existing Operational record. It does not repeat the register. For the last 30 days it shows 8 events, 7 event types, and HSE as the most active category with 3 events. The trend is 1 event on 10 Dec 2026 and 7 on 11 Dec 2026. Categories are HSE, Visitor, Identity, and Invitation.

## Presentation

The page title is 32px. The register title is 16px. The detail title is 20px. Status uses the shared chip. The register wraps, and the page does not scroll sideways. The route is available in the Rack Centre workspace to people who can read the audit log.

## Remaining gaps

Invitation resent and both visitor-added rows name the request and the outcome, and they do not name the visitor. Those rows store a visitor id that is not in this workspace, and each request has more than one visitor, so the register does not guess. Their actor is System because no staff member was stored on the row.

Check-in, check-out, approval, identity verification, and Odoo outbound are wired to the register. This workspace has not recorded those actions in the audit store, so they do not appear until they happen.
