# Rack Centre visit projection

Imported Odoo access requests already store the request, each request visitor, and the Entriss visitor. Projection adds the missing Entriss visit so reception, the kiosk, check-in, check-out, and the visit QR can use the normal visit path.

The link is:

`OdooAccessRequest` → `OdooRequestVisitor` → `Visitor` → `Visit`

`OdooRequestVisitor.visitId` points at the visit. `Visit.odooAccessRequestId` points back at the request. A request visitor has at most one visit.

## When a visit is created

Projection runs in two places:

- At the end of every manual Odoo sync, including requests whose payload did not change. A changed content hash is not required.
- When a visitor submits pre-check-in and that request visitor does not yet have a visit.

Existing imported visitors are covered by the same function. It selects every request visitor for the organization and creates a visit wherever `visitId` is empty. Running it again does not create a second visit.

The visit is created as `APPROVED`. The Odoo request is already approved, so projection does not open an Entriss approval and does not send an invitation email. The visit has no QR token until pre-check-in is completed.

## Mapping

Odoo does not send Entriss branch or member ids. Each request is resolved in this order.

Branch:

1. `OdooAccessRequest.branchId`, when that branch is active in the organization.
2. A unique match of `locationCode` against the branch code, slug, or name.
3. The organization fallback branch.
4. The only active branch, when the organization has one.

Host:

1. `OdooAccessRequest.hostMemberId`, when that member is active.
2. A unique match of `hostLabel` against the member's name. An exact name wins. Otherwise one name that contains the label, or a label that contains the name.
3. The organization fallback host.
4. The only active member, when the organization has one.

If several branches or hosts remain and none of the earlier steps match, that visitor is skipped and counted as blocked. The request and visitor stay imported.

`scheduledAt` is the access-window start. When the request has no start, it is the time the request was stored. `windowStart` and `windowEnd` are copied onto the visit. `purpose` is the company and request reference.

While the visit is still `PENDING` or `APPROVED`, a later projection refreshes the window, schedule, branch, and host. A visit that is already checked in, checked out, rejected, or cancelled is left as it was.

## Fallback behavior

Organization settings store two optional values, shown on the Rack Centre check-in card:

- Fallback branch
- Fallback host

"Automatic" leaves the value empty. Projection then uses a matched site or person, and otherwise the only active branch or member. Choosing a fallback does not rewrite visits that are already checked in.

An inactive visitor is not projected.

## QR, check-in, and check-out

Pre-check-in completion no longer stores a pre-check-in-only pass. It projects the visit if needed, then calls the existing visit QR issuer. The public QR image is that visit token. Staff QR generation still refuses a Rack Centre visit until pre-check-in is complete.

Check-in and check-out are the existing visit operations. The access window is enforced on check-in and force check-in. Kiosk booking search, while Rack Centre mode is on, only returns visits linked to an access request. Reception and the visits list already use that same limit.

The Command Centre weekday chart counts projected visits whose schedule falls in the current Lagos week.

## Future production improvements

- Map Odoo location codes to branches in a table, instead of one organization-wide fallback.
- Map host labels to members the same way, and keep a review queue for names that match more than one person.
- Create the visit inside the import transaction so a failed projection can be retried with the request, rather than after the sync returns.
- Decide whether a visit whose window is already over should stay `APPROVED` or be closed without appearing in search.
- Replace the automatic single-branch and single-host rule before a site has more than one of either.
