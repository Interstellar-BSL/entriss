# UI quality review

Date: 11 December 2026

Reviewed the Rack Centre staff screens at a 1440px desktop width and a 390px phone width: Dashboard, Access Requests, Visitor detail, Visit detail, Reception, Reports, Settings, and HSE. Page scroll width matched the viewport on every screen. Cards in a row shared a top edge and a height. Tables stay inside their own scroll area.

The problems were repeated actions, empty panels, and copy left over from earlier sprints. Those were removed. The Command Centre, the Odoo controls on Access Requests, and the organization gate were left as they are.

## What changed

**Dashboard.** The eyebrow repeated the Command Centre breadcrumb, so the page now opens on the heading. The four figures, the seven-day trend, the two columns, and the four action cards stay. They line up in one row at desktop and stack on a phone.

**Access Requests.** Run Sync used an add icon. It now uses a sync icon. The request list, sync history, and outbound controls stay on this page. Simulated, Live, and Retry were not used during the review.

**Visitors.** Schedule visit and Add profile sat on a directory that is only for search. Both are gone. The top search still opens this directory. A profile shows phone, HSE, and identity once. The empty Current visit card, the repeated name and company fields, and the generic tabs (Identity, Timeline, Activity, Insights, Notes) are gone. The profile keeps Pre-check-in and HSE.

**Visits.** Schedule visit is gone from the list. Visits here come from access requests. The visit drawer no longer repeats the status badge or a Contact block under the photo. Email and phone stay beside the photo. Approval, check-in, QR, and badge sit in one row. Overview, Check-In Details, Activity, and Audit stay.

**Reception.** The heading no longer offers Schedule visit or Open kiosk. Self Check-In is already in the sidebar, and New walk-in stays in the desk bar. The second Scan QR / New walk-in / Search visitor row is gone. The workspace tab is Today on desktop and on a phone, so it does not read as a second Command Centre. A manual-override note appears only when there was an override today. Scan QR, New walk-in, Search, and Pending approvals stay.

**Reports.** The introduction now says what the page contains. New and returning visitors sit above the report library. Visit status, visitors by host, site activity, audit activity, and exports stay.

**Settings.** Notification templates and Odoo integration settings only opened a “not available” message. They are gone. The links to team invitations and organization users duplicated User management, so they are gone. Account, Organization, User management, Location management, Feature flags, HSE settings, and Identity verification remain.

**HSE.** The line that said training content and assessments are not connected is gone. The four counts sit in one row, and the filters sit in two columns. The induction register stays.

**Shell.** The workspace banner is one line. The help icon opened Settings, which is already in the sidebar, so the icon is gone.

## What stayed

The Command Centre action cards stay. They are the actions for the current picture, not a second copy of a button on the same screen. Sync history and outbound mode stay on Access Requests. The permanent workspace banner stays, in shorter form. The top visitor search stays, because it is the way to reach a profile from any page.

## Check

Signed in as the Rack Centre owner. At 1440px and at 390px, document scroll width did not exceed the viewport on Dashboard, Access Requests, Visitors, a visitor profile, Visits, a visit, Reception, Reports, Settings, and HSE. Opening a visit once returned a database error; a retry loaded the visit. No sync was started, and HSE and identity settings were not changed.
