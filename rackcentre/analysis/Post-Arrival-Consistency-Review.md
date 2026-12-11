# Post-Arrival Consistency Review

Reviewed after the 10 December 2026 arrival of Alawiye lateef on REQ0000057996. The projected Entriss visit is the operational record. The Odoo snapshot is source information from the last import.

## Fixes

### Access request detail

The visitor status on the request is the linked Entriss visit: Approved, Checked in, Checked out, Pending, Rejected, Cancelled, or No visit.

The imported check-in value stays on the same cell as source text, for example “Odoo: Checked out”. It no longer replaces the visit status. A visitor can be Approved in Entriss while the snapshot still says Checked out.

The request badge at the top of the page is still the Odoo request state (`approved`). That describes the request, not whether the visitor has arrived.

### Reception recent visitors

When Rack Centre data isolation is on, the “Last” time is the latest activity on a projected visit:

- the later of check-out and check-in, when the visitor has arrived
- otherwise the visit’s scheduled time
- the visit row’s `updatedAt` is not used

Projection writes `updatedAt` for many visits in one pass, which is why unrelated visitors shared one timestamp. Host, branch, visit count, and the on-site visit are limited to projected visits in the same mode. With the flag off, reception still ranks visitors from the existing visit timestamps, including `updatedAt`.

### Badge time

Inside the Rack Centre workspace, the thermal badge “Checked in” line uses the shared date formatter, so the year is included. Outside that workspace the previous badge layout is unchanged. The details beside the badge already used that formatter.

## Workflow screens

| Screen | What it shows for arrival | Authoritative? |
| --- | --- | --- |
| Access request detail, visitor status | Entriss visit status. Odoo check-in is the source line under it. | Yes, after this fix |
| Access request detail, request badge | Odoo request state, usually Approved | Source data for the request, not arrival |
| Access request detail, access cards | Card number and card status imported with the request | Source data for the card, not whether the visitor is on site |
| Access request list | Odoo request state and the access window | Source data for the request. No visitor check-in column |
| Command Centre request list | Same request state, plus the access window | Source data for the request |
| Command Centre on-site activity | Visitors currently checked in on an Entriss visit | Yes |
| Command Centre counts | Visit and pre-check-in counts, not the snapshot | Yes |
| Reception command center | On-site, expected, overdue, and approval rows from Entriss visits | Yes |
| Reception recent visitors | Latest projected visit activity | Yes, after this fix |
| Kiosk resolve, booking, identity, and check-in | The Entriss visit, including its status and access window | Yes |
| Kiosk and reception badge | Checked-in time from the Entriss visit, with the year in the Rack Centre workspace | Yes, after this fix |
| Visit detail | Entriss visit status, check-in, and check-out | Yes |
| Visitor profile | Entriss visitor, pre-check-in, and visits | Yes |
| Visitors directory, last visit | Entriss visit check-in, or the scheduled time when there is no check-in | Yes. It does not read the Odoo check-in field |
| Pre-check-in | Invitation progress. The visit QR is issued from the Entriss visit after completion | Yes |
| Settings and reports | No visitor check-in state | Not an arrival screen |

No other Rack Centre workflow screen still presents the Odoo check-in value as the live arrival state. Import, mapping, and the stored snapshot still keep that value so the source line and later imports can show what Odoo last sent.
