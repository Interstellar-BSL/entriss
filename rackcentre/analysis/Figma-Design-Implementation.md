# Figma Design Implementation

The Rack Centre presentation layer now uses the approved Figma Make design in `rackcentre/designs/Figma Design`. The design source was not modified. The Entriss backend, authentication, and other organizations are unchanged. Rack Centre is still selected only when the organization slug is `rack-centre`.

## 1. Figma screens discovered

The Make export is one React application (`src/App.tsx`) plus `src/index.css`. It is not a multi-route Next.js app. It switches three experiences in memory:

| Experience | Screens |
| --- | --- |
| Staff workspace | Command Centre, Access Requests, Access Request detail, Batch Registration, Visitor Directory, Visitor Profile, Visits, Reception, Self Check-In (same reception layout in the prototype), HSE Management, Check-Out, Reports & Analytics, Audit Logs with event drawer, Integrations, Settings |
| Visitor portal | Registration, Visitor Details, Identity Verification, Safety & Compliance, Review & Submit, QR confirmation. Includes a returning-visitor state. |
| Kiosk | Welcome, QR scan, visitor confirm, check-in success, check-out identification |

Shared pieces in that file: logo, icon set, status badge, avatar, page header, metric, toolbar, data table, segmented control, tabs, form layout, context card, success state, drawer, settings nav, report nav, portal stepper, and kiosk tiles.

Visual system: DM Sans and Manrope, navy `#071b35`, blue `#1264d8`, teal `#0e9384`, page background `#f4f7fb`, 8px controls, and the responsive rules at 1100px, 760px, and 430px.

## 2. Screen-to-route mapping

| Figma screen | Rack Centre route | Existing service |
| --- | --- | --- |
| Command Centre | `/` | `getCommandCentreData` |
| Access Requests | `/access-requests` | `listAccessRequests` |
| Access Request detail | `/access-requests/[requestId]` | access-request service, invitations, visitors |
| Batch Registration | `/access-requests/batch` | `addAccessRequestVisitor` |
| Visitor Directory | `/visitors` | visitor service |
| Visitor Profile | visitor drawer on `/visitors` | visitor profile APIs |
| Visits | `/visits` | visit service |
| Visit detail | visit drawer on `/visits` | visit service |
| Check-Out | `/check-out` | visit list filtered to checked-in visitors, existing check-out actions |
| Reception | `/reception` | reception console |
| Self Check-In | `/kiosk` | kiosk QR, booking, and walk-in flows |
| HSE Management | `/hse` | HSE list API |
| Reports & Analytics | `/analytics` | existing analytics and HSE/audit reports |
| Audit Logs | `/audit` | audit log API and drawer |
| Integrations | `/integrations` | Odoo import and outbound event tracking |
| Settings | `/dashboard/settings` | organization, team, locations, identity, HSE, security |
| Remote pre-check-in | `/pre-check-in/[token]` | pre-check-in service, Prembly, HSE, QR |
| Login | `/login` | existing Entriss sign-in |

## 3. Components reused

The Figma stylesheet is scoped to `[data-product="rack-centre"]` and loaded only inside the Rack Centre shell, kiosk chrome, and pre-check-in shell.

Reused from the Make file, adapted only to real data and Next.js routing:

- Logo and icon set
- Staff shell, sidebar groups, and top bar
- Page header, metric cards, activity chart colours, request list, activity feed, and quick actions
- Segmented request filters and table treatment
- Batch registration form layout and navy context card
- Settings and report side navigation
- Portal header and five-step registration stepper
- Kiosk header and welcome tiles

Existing business components stay in place: access-request tables, visitor and visit registers, reception console, audit drawer, Odoo panels, settings forms, pre-check-in steps, and kiosk scan/booking/walk-in flows. A bridge stylesheet maps their older class names onto the Figma colours, type, buttons, badges, panels, and tables.

## 4. Missing screens and reused patterns

The Make file has no separate login screen. The shared Entriss sign-in page is unchanged so other organizations keep their login. After a Rack Centre user signs in, the Figma shell is used.

The Make file has no notifications page, hosts page, or approvals page. Those routes keep the Figma shell and the existing page content.

Visitor profile and visit detail already exist as drawers. They keep their working tabs and actions, restyled with the Figma tab, badge, and panel rules rather than a second invented layout.

Check-Out in the Make file is an empty-state prompt. The product already has check-out on visits, reception, and the kiosk. `/check-out` reuses the visits register, limited to visitors who are checked in.

Self Check-In in the Make staff nav opens the reception layout. The product keeps the real kiosk at `/kiosk`.

Settings in the Make file shows sample organization fields. The product keeps the real account, organization, users, locations, HSE, identity, and security panels inside that settings navigation.

## 5. UI replaced for Rack Centre

- Application shell, sidebar, and top bar
- Command Centre
- Access request list and detail header
- Batch registration layout
- Visitor directory and visits register headers
- HSE metric row
- Reports navigation
- Settings navigation
- Audit and integrations page headers
- Reception page header
- Pre-check-in chrome and stepper
- Kiosk chrome and welcome screen

## 6. Functionality preserved

No business service, Prisma model, or API route was rewritten. These still use the existing services:

- Organization isolation by slug `rack-centre`
- Odoo approved-request import and outbound event tracking
- Access requests, invitations, and batch registration with duplicate checks
- Visitor profiles and visit projection
- Pre-check-in, draft recovery, Prembly verification, HSE, and QR display
- Kiosk scan, find visit, walk-in, check-in, and check-out
- Reception processing
- Audit logging and reports
- Settings that can actually be saved

Controls that do not have a backend action are not reported as successful. Kiosk “Contact Security” is disabled when walk-in registration is off, and the welcome screen points staff to reception.

## 7. Visual validation

Compared in the running Entriss app at desktop width against the Make layout:

- Command Centre: navy sidebar, Rack Centre mark, grouped navigation, date eyebrow, four metric cards, trend panel, request list, activity list, and quick actions. Live counts were 45 active requests, 0 on site, 91 pending pre-check-in, and 0 pending check-out.
- Access Requests: eyebrow, title, segmented Active / Upcoming / Expired / All requests, and the request register. The register loaded 1,880 requests from the API.
- Settings: Administration eyebrow, settings title, and category navigation. Category hints were colliding with the labels and were moved to the button tooltip so the Figma category row stays one line.

The Figma Vite app was not left running beside Entriss for a pixel overlay. Spacing inside older shared forms (password fields, reception cards, audit filters) still comes from the previous component markup, now using the Figma type, colour, radius, and button styles.

Mobile rules from the Make file are in the stylesheet (sidebar off-canvas at 760px, stacked metrics and forms). A full pass of 360, 390, 430, 768, 1280, 1440, and 1920 was not completed in the browser.

## 8. Functional test results

- `npx tsc --noEmit` passed.
- `lib/rack-centre/tenant.test.ts` and `lib/rack-centre/batch-registration.test.ts`: 10 tests passed.
- The dev server rendered `/` and `/access-requests` for the signed-in Rack Centre session. Access-request data loaded from the API.
- No Prembly verification call, invitation email, or visitor mutation was made for this UI pass.

## 9. Remaining differences

- Login stays on the shared Entriss page. The Make file does not include one, and a Rack Centre-only login would require knowing the organization before sign-in.
- Visitor profile, visit detail, reception cards, audit rows, and settings forms still use their working layouts inside the new shell. They follow the Figma tokens and chrome. They are not a line-by-line copy of every Make mock.
- The Make prototype’s “Preview visitor portal” and “Kiosk preview” switches are not in the staff top bar. Those experiences are the real `/pre-check-in/[token]` and `/kiosk` routes.
- Kiosk steps after the welcome screen (scanner, confirm, fingerprint) still use the existing kiosk flow components inside the new kiosk header.
- Sidebar links wait for the session before they appear, so the first paint can show the logo before the menu.

## COMMAND CENTRE VISUAL FIDELITY

The Command Centre was compared against `CommandCentre`, `ActivityChart`, `Metric`, and `Activity` in `rackcentre/designs/Figma Design/src/App.tsx`, and against the matching rules in `src/index.css` (`.chart-panel`, `.select-btn`, `.chart-wrap`, `.request-row`, `.status`, `.activity`, `.live-dot`, `.quick-actions`, `.metrics-grid`, and the 1100 / 760 / 430 breakpoints).

### Differences corrected

- Visitor Activity Trend now uses the Figma header: title, subtitle, and the range control on the right. The legend, horizontal grid, area fill, and date labels sit inside `.chart-wrap`. The lines use the live series. The control is a working 7 / 30 / 90 day selector; see FINAL UI AND INTERACTION CORRECTIONS.
- Active Access Requests use the source row: company, then `reference · location`, then the Figma status pill and `original / current visitors`. Prototype row margins that pushed the content off the card padding were reset for this screen only.
- Recent Visitor Activity uses the source row: initials avatar, visitor name, event description, and relative time. The header keeps the green live-dot treatment and reads “Recent”, because the feed loads with the page rather than streaming.
- Quick actions are full-row links with the icon on the left, the label in the middle, and the arrow on the right, on a white card with a border and 10px radius.
- KPI cards keep the Figma metric markup and the live counts.

### Components reused

The screen still uses the scoped Figma stylesheet (`figma.css`) and `RackIcon`. Command-centre-only overrides live in `components/rack-centre/dashboard/command-centre.css` so other Rack Centre pages keep their existing row styles.

### Screenshots compared

The Figma Vite app was not started. Its folder has no installed dependencies, and `pnpm` is not available on this machine. Comparison used the source JSX and CSS against the running Rack Centre Command Centre.

Rendered checks:

- Desktop request card: company first, reference and “Location not specified” second, green Active pill, and counts such as `1 / 1 visitors` and `2 / 2 visitors`.
- Desktop activity card: initials, name, description, and times such as “2 hours ago”, “Yesterday”, and a short date.
- Chart: legend inside the plot, seven date labels from 6 Dec through 12 Dec, and the “Last 7 days” control at the right of the header.
- 390px request rows stay on one card with the same hierarchy.

### Responsive results

| Width | Result |
| --- | --- |
| 360 | No page overflow. Metrics in two columns of equal height. Requests and activity stack. Quick actions are one column and stay horizontal inside the card. |
| 390 | Same as 360. Chart height is 180px and the chart subtitle is hidden, matching the 430px source rule. |
| 430 | No page overflow. Quick actions are a single column. |
| 768 | No page overflow. Metrics are two equal columns. Requests and activity stay side by side, which is the source layout above 760px. |
| 1280 | No page overflow. Four equal KPI cards, two content columns, four quick actions. |
| 1440 | No page overflow. Same desktop grid. |

### Remaining differences

- KPI notes stay the live descriptions (“Inside the access window”, “Checked in now”, and so on). The sample sentences in the Make file are not used.
- The activity marker says “Recent” instead of “Live”.
- These access requests have no stored location, so the secondary line says “Location not specified”.
- Invitation and visitor-added events use the visitor name when the audit record has one. Older records that only stored a request reference show that reference.
- The chart has no hover tooltip. The Make SVG does not define one.
- Between 761px and the point where four action labels fit beside the sidebar, the action labels can wrap inside the card so the page does not scroll sideways. Above that, they stay on one line.

## FINAL UI AND INTERACTION CORRECTIONS

### Visitor Activity Trend range

The “Last 7 days” control is now a selector with Last 7 Days, Last 30 Days, and Last 90 Days. The first paint still uses the server-rendered last 7 Lagos days. Choosing another range loads that window from the existing trend query (`getCommandCentreTrend`), which only runs for the Rack Centre organization and only includes access requests when the signed-in role can read them.

Each point is one Africa/Lagos calendar day, from the start of the oldest day through the end of today. A 30- or 90-day series still plots every day. The axis shows seven real dates spaced across that window so the label row stays readable. The chart keeps the same grid, area, strokes, and legend. While a range is loading, the plot shows “Loading activity…”. If the trend cannot be loaded, the plot shows that note. A range with no events still draws the real zero series.

Checked in the signed-in Rack Centre workspace: the menu opens, Last 30 Days replaces the labels with 13 Nov through 12 Dec and a series that includes recorded access requests (for example 18 on 13 Nov), and Last 90 Days replaces them with 14 Sept through 12 Dec.

### Recent indicator

Recent Visitor Activity keeps the green dot and the Figma badge, and the label stays “Recent”. The feed is the recorded events loaded with the page. It is not a live stream, so it does not say “Live”.

### Sidebar and workspace

The prototype sidebar rule set the navy column to 236px, while the workspace is offset by 254px. That left an 18px strip of page background between them. The Rack Centre shell now sets that sidebar to 254px, so the navy edge sits on the workspace background. At 760px and below, the sidebar returns to the drawer width and the workspace goes full width, which keeps the mobile menu usable. The padding inside the main content area is unchanged.

The rule is limited to `[data-product="rack-centre"]`. That attribute is only rendered for the Rack Centre organization, so other Entriss organizations are unchanged. The same shell is used across the staff workspace: Command Centre and Reception both measured a 0px gap at desktop, with the content padding still in place.

### Validation

`npx tsc --noEmit` passed. `lib/rack-centre/activity-trend.test.ts` and `lib/rack-centre/tenant.test.ts` passed (7 tests), including the existing 7-day Lagos window and the 30- and 90-day extensions.

| Width | Result |
| --- | --- |
| 360 | No page overflow. Sidebar is off-canvas, workspace is full width, and the menu button is available. The 7-day chart still shows one label per day. |
| 390 | Same mobile shell. Opening the menu and choosing Reception navigates to `/reception` and closes the drawer. |
| 768 | No page overflow. Sidebar is 254px and flush with the workspace. Content padding remains. |
| 1280 | No page overflow on Command Centre and on Reception. Gap between sidebar and workspace is 0. Content padding remains. |
| 1440 | No page overflow. Sidebar right edge and workspace left edge both sit at 254px. |

## ACCESS REQUESTS VISUAL FIDELITY

The screen was compared with `AccessRequests`, `PageHeader`, `Toolbar`, and `Status` in `rackcentre/designs/Figma Design/src/App.tsx`, and with `.page-head`, `.btn.primary`, `.segmented`, `.toolbar`, `.search`, `.icon-btn`, `.table-scroll`, `table`/`th`/`td`, `.status`, and `.more` in `src/index.css`.

### Differences corrected

- The description “Approved visits for this site…” is removed. The header keeps the Visitor Operations eyebrow and the Access Requests title.
- The header action uses the Figma primary button (38px minimum height, blue background, 8px radius, white 12px label, icon on the left). The label is Refresh, with a refresh icon in place of the plus icon. It reloads the stored list through the existing list API and does not start an Odoo sync.
- The toolbar is the Figma search field, the Filters button, and the download icon button. Reference, company, location, window, and date fields are no longer laid out across the toolbar.
- Filters opens a panel for request status, location, and date range, with Apply, Clear, and Close. A blue dot appears on Filters while a status, location, or date filter is applied. Applying or clearing a filter returns to page 1. Search, status, location, and dates still go to the existing server query.
- The table uses the Figma columns: Request reference, Company, Location, Access window, Visitors, Status, and the row action. Header type is 9px uppercase on `#f8fafc`. Cells are 11px with 14px by 16px padding. Status uses the Figma badge. The reference is the blue link, and the row action is the `•••` control. Both open the existing detail page.
- Visitor counts are the stored original count and the current total, shown as `3 / 4 registered`. A missing location reads “Location not specified”. A missing window reads “Window not specified”.
- Download calls `GET /api/v1/access-requests/export`. The file uses the same organization, permission, search, and filter rules as the list. Columns are the register fields only. It does not include visitor email, phone, or identity.

### Status mapping

The badge is the access window, not a visitor’s check-in.

- Active: the window has started and has not ended. Green success badge.
- Upcoming: the window has not started. Blue info badge.
- Expired: the window has ended. Neutral badge.
- Cancelled or Archived: only when the stored source status is cancel/cancelled/canceled or archive/archived.

The same helper is used on the Access Requests table, the request detail header, and the Command Centre request rows. Visitor check-in badges on the detail page are unchanged.

### Responsive results

The Figma table scrolls inside `.table-scroll` (`min-width: 760px`). The page itself does not scroll sideways.

| Width | Result |
| --- | --- |
| 360 | No page overflow. Search, Filters, and Download stay inside the screen. The filter panel opens inside the viewport. The table scrolls inside its panel. The menu button is available. |
| 390 | No page overflow. The same toolbar and in-panel table scroll. |
| 430 | No page overflow. Menu button remains available. |
| 768 | No page overflow. Sidebar is flush with the workspace. The table scrolls inside the panel because the content column is narrower than 760px. |
| 1280 | No page overflow. The table fits without an inner scrollbar. |
| 1440 | No page overflow. Header, toolbar, and table use the desktop Figma metrics. |

Checked against the live register: 1,880 stored requests, page size 25. Expired narrows the list to 1,835 and every visible badge reads Expired. Clear restores all 1,880. Searching WIOCC returns 31 requests, all for that company. The expired export contains 1,835 data rows and no email or phone columns. Opening REQ0000057808 lands on its detail page with an Active badge. Refresh requests `GET /api/v1/access-requests` only.

### Remaining differences

- The segmented control is the one in the Figma screen. It opens on All requests so the full register stays visible. The Figma sample starts on Active.
- The search field matches the Figma control. Its placeholder is “Search request or company”. Location stays in Filters.
- The Figma screen has no pager. Previous, Next, the current page, and the total use the Figma button and sit under the table. The browser still receives one page of 25.
- Below 760px the source table scrolls sideways inside the panel. There is no separate mobile card layout in the Make file.

## ACCESS REQUESTS FILTER & PAGINATION REFINEMENT

The toolbar, table, search, and export are unchanged. The filter control is now a centered dialog, and the pager is compact on small screens. Styles stay under `[data-product="rack-centre"]`.

### Filter layout

The dialog uses the Figma field grid: two equal columns and a 14px gap. Request Status sits beside Location. Start Date sits beside End Date. Labels use the Figma 13px weight. Controls share a 40px minimum height, the Figma input border, and 9px radius. Clear Filters stays on the left. Cancel and Apply Filters stay on the right. Below 760px the fields and actions stack, and each action is the full width of the dialog.

### Date picker

The project has no date-picker component, so the dialog uses a small calendar built from the Figma button, icon, and colour tokens. No package was added. Opening a date field shows the month, with Monday as the first day. Choosing a day writes that civil date back into the field. Clear date removes it. Arrow keys move the highlighted day. Escape closes the calendar and leaves the dialog open.

Dates are Africa/Lagos calendar days. Applying 15 Dec 2026 through 20 Dec 2026 sent `dateFrom=2026-12-14T23:00:00.000Z` and `dateTo=2026-12-20T22:59:59.999Z`, which is midnight through 23:59:59.999 in Lagos. The server still filters with the existing `dateFrom` and `dateTo` query. If Start Date is after End Date, Apply shows “Start Date cannot be after End Date.” and leaves both dates as chosen. The list does not change.

### Modal behaviour

Filters opens a dialog titled Filter Access Requests, centered on the viewport, with the Figma scrim. Focus moves to Request Status. Escape, Cancel, and a click on the scrim close it without applying the draft. Focus returns to Filters. Apply sends the draft to the server and returns to page 1. Clear Filters removes the applied status, location, and dates, returns to page 1, and clears the blue dot. The dot still appears when a status, location, or date filter is applied.

### Mobile pagination

From 761px upward the pager stays “Page 2 of 76 · 26–50 of 1880” with the Figma Previous and Next buttons. At 760px and below it is a left chevron, “2 of 76”, and a right chevron. The chevron is the existing Figma icon. Both sizes keep the accessible names “Previous page” and “Next page”. Previous is disabled on page 1. Next is disabled on the last page. The page size and offset are unchanged.

### Validation

`npx tsc --noEmit` passed. `lib/rack-centre/lagos-calendar-day.test.ts` and `lib/rack-centre/request-window-status.test.ts` passed (11 tests).

| Width | Result |
| --- | --- |
| 360 | No page overflow. The dialog is a single column inside the screen. Actions are stacked. The pager is icon, text, icon. |
| 390 | No page overflow. Search, Filters, and Download stay inside the screen. Next moves from “1 of 76” to “2 of 76”. |
| 430 | No page overflow. Icon pager. The menu button remains available. |
| 768 | No page overflow. The dialog is centered with two equal columns. Previous and Next are text buttons. Sidebar gap is 0. |
| 1280 | No page overflow. Text pager. Sidebar gap is 0. |
| 1440 | No page overflow. The closed dialog center sat at the viewport center (720, 450) with two 232px columns. |

Checked in the browser: an invalid 15 Dec to 1 Dec range showed the validation message and kept both dates. A valid 15 Dec to 20 Dec range filtered on the server and lit the filter dot. Cancel after switching the draft status to Expired left the applied dates in place. Clear Filters restored page 1 of 1,880 and removed the dot. Escape closed the dialog and returned focus to Filters.

## ACCESS REQUEST DETAIL VISUAL FIDELITY

The detail route uses the Figma Make `RequestDetail` structure from `rackcentre/designs/Figma Design/src/App.tsx` and the classes in `src/index.css`, already scoped in `components/rack-centre/shell/figma.css`. Page-only rules live in `access-request-detail.css` under `[data-product="rack-centre"]`. Sample names, references, sites, and zones from the Make file are not rendered.

### Components inspected

`button.back-link`, `div.detail-title` (eyebrow, `h1`, subtitle, `button.btn` and `button.btn.primary`), `div.detail-summary`, `div.tabs`, `section.panel.table-panel` with `div.panel-head.pad`, the visitor `table` inside `.table-scroll`, `div.person` and `span.avatar.sm`, `.status` badges, `.info-grid` inside `.panel.profile-main`, and `.activity` rows.

### Layout

Back navigation is the Figma link “← Access Requests”. It returns to `/access-requests`. The list keeps its search, phase, location, dates, and page in session storage, restored before the list fetches, so Back opens the same filtered page.

The header shows the stored Odoo reference, the stored description, and `Location · approved window`. The window is formatted in Africa/Lagos and includes the year. A missing location reads “Location not specified”. Send invitation and Add visitor use the Figma buttons. Send invitation calls the existing pre-check-in issue path only for visitors who have an email, have not started pre-check-in, and are not already sent or pending. It does not resend an existing link. With no eligible recipient the button is disabled and the reason is shown. Add visitor opens `/access-requests/batch?request=` for the current request. Both actions stay behind the existing visitor-create permission.

Four summary cells sit in `.detail-summary`: request status from the shared window helper, `{original} approved / {current} registered`, the stored host label, and `areasAccessed` joined with ` · `. A missing zone reads “Access zone not specified”.

The tabs are Overview, Visitors, Access Cards, and Activity. Visitors is selected on open, matching the Make file’s initial state. Only the selected panel renders. Arrow keys, Home, and End move the selection.

### Visitor table

Columns are Visitor, Pre-check-in, Identity, HSE, Check-in, and Invitation. The visitor cell is the Figma person row: photo when one is stored, otherwise initials, then name and company. A row opens the visitor directory for that visitor id. The directory search matches one of first name, last name, email, or company, so a full name is narrowed to the last name and then the first name until that id is on the page. The profile drawer then opens. A Visit text link is shown when a visit id exists. Resend and Revoke stay as text links under the name only when a pre-check-in link is in progress or complete and the user can register visitors.

Status labels:

| Column | Labels |
| --- | --- |
| Pre-check-in | Not started, In progress, Complete, Expired, Revoked |
| Identity | Not started, Pending, Verified, Failed, Manual review |
| HSE | Not started, Pending, Valid, Expiring soon, Expired |
| Check-in | Expected, Onsite, Checked out, Blocked |
| Invitation | Not sent, Pending, Sent, Failed, Revoked |

HSE Valid is a completed induction that is not inside the existing 30-day expiring window. Pending is an induction still in progress. Invitation Sent covers both sent and delivered mail. Opened is not shown, because a Microsoft Graph acceptance is not an open. Revoked is shown only when the pre-check-in link is revoked.

### Other tabs

Overview uses the Figma info grid: reference, description, company, host, approved window, areas accessed, purpose, approval status, and original/current visitor count. Access Cards uses the Figma table for stored card number, status, and Lagos valid-from / valid-until. An empty request says “No access card is assigned to this request.” Activity uses the Figma timeline for audit events on this reference plus stored import runs. Each row shows the event, actor or source, Lagos time, and outcome. Free-text audit detail is not rendered.

### Validation

`npx tsc --noEmit` passed. `visitor-compliance.test.ts`, `request-window-status.test.ts`, and `access-request-snapshot.test.ts` passed (14 tests). No invitation email was sent. No Prembly call was made.

Checked on REQ0000057808. The header read REQ0000057808, “Access Request For WIOCC”, and “Location not specified · 12 November 2026, 15:25 – 12 December 2026, 23:10”. The cards read Active, “1 approved / 1 registered”, host Oto-obong Bassey Ndukpoh, and “Office Building · Data Centre (LGS1)” from the stored areas. The visitor row was Iwuchukwu Somtoochukwu, WIOCC, with Not started, Not started, Not started, Checked out, and Not sent. Send invitation was disabled with “No visitor on this request has an email address.” Add visitor opened Batch Registration with that request selected. The row opened the visitor profile. Visit opened the visit for REQ0000057808. Access Cards and Activity showed their empty states because this request has no stored card and no recorded events. Arrow Right moved from Visitors to Access Cards. Back restored a WIOCC list search.

| Width | Result |
| --- | --- |
| 360 | No page overflow. Title and actions stack. Summary is one column. The visitor table scrolls inside the panel. Buttons stay inside the screen and do not overlap. The top bar does not cover the back link. |
| 390 | Same as 360. Header, disabled invitation, and Add visitor stay on screen. |
| 430 | No page overflow. Summary is one column, which is the Make rule at 430px. |
| 768 | No page overflow. Summary stays four columns. The Make file switches to two columns at 760px, so 768 remains the desktop row. The table scrolls inside the panel. |
| 1280 | No page overflow. Four summary columns. Header actions sit on the right of the title. |
| 1440 | No page overflow. Four columns from 298px to 1396px. Send invitation and Add visitor end at 1397px. |

### Remaining differences

- The Make file keeps the visitor table on screen for every tab. This page renders only the selected tab, so Overview, Access Cards, and Activity can show their own content.
- The detail subtitle includes the year. The list window stays in the shorter list format.
- The visitor cell shows the avatar, name, and company. Invitation actions sit in the Figma `•••` menu at the end of the row. The visit stays available from the visitor profile. A resend of a valid invitation keeps the same pre-check-in record and asks before replacing the link, because the raw token is only stored as a hash.
- A disabled Send invitation explains why. The Make file always shows an enabled button.
- This request’s location code is empty, so the subtitle says “Location not specified”. The access zone still shows the stored areas.

## BATCH REGISTRATION VISUAL FIDELITY

### Original Figma component inspected

`BatchRegistration` in `rackcentre/designs/Figma Design/src/App.tsx`. The layout, step numbers, approved summary, field grid, checkbox, actions, and approval context come from `.form-layout`, `.form-step`, `.approved-box`, `.field-grid`, `.checkbox`, `.form-actions`, `.context-card`, `.context-note`, and `.success-view` in the Make stylesheet, already scoped in `components/rack-centre/shell/figma.css`.

### Layout

The page eyebrow is “Visitor Operations” and the title is “Batch Registration”. The form is the left card. Step 1 is “Select approved request” with “Add a visitor to an existing access approval.” Step 2 is “Additional visitor” with “Enter the visitor’s confirmed details.” The right card is “Approval context”. Its note is “This action does not create a new access request.” On a wide screen the columns are the Make grid: the form beside a 300px panel.

### Request selector

The control is a combobox with the Make select border, radius, and padding. Each option is the stored reference, company, and location code, for example `REQ0000057790 · WIOCC · Location not specified`. A missing location code says “Location not specified”. Search uses the existing list `q` parameter, which matches reference and company. The list asks for 100 eligible open requests at a time and shows “Show more requests” when `pagination.hasMore` is true. The current Rack Centre open set is 45, so one page covers it. The menu is `position: fixed` and is clamped to the viewport. A request opened with `?request=` is selected when its window is still open.

### Approval context

Before a selection, the panel asks the operator to select an approved request and does not keep sample company or approver text. After a selection it shows the stored company, the location code or the stored areas, the access window, and the approver. The window uses `formatApprovedWindow` in Africa/Lagos and includes the year. A request with no approver and `approvedAutomatically` says “Automatically approved”. Anything else with no approver says “Not recorded”. Changing the request clears the previous approver immediately. The approved count is the imported visitor count. The current count includes locally added visitors. The status badge is `Window` plus the shared `requestWindowStatus` label, so an open window reads “Window active”. That status is the request window, not a visitor check-in.

### Visitor form

The fields are First name, Last name, Email address, and Phone number in the Make two-column grid, then Reason for addition. Empty required fields, a short phone number, a short reason, and an invalid email stay on the form. The checkbox starts unchecked. The visitor is not submitted until it is checked. The confirmation is stored on the existing `VISITOR_ADDED` audit event as `operatorConfirmed`. It does not write an Odoo approver and does not change the Odoo record.

### Confirmation workflow

“Review & add visitor” opens a centered dialog in the same shape as the other Rack Centre dialogs. It shows the selected request, visitor name, request company, email, phone, reason, and access window. “Add Visitor” is the only action that calls `addAccessRequestVisitor`. Escape, the scrim, and Cancel close the dialog and leave the form in place. Cancel on the page returns to the access request when the page was opened with `?request=`, and otherwise returns to Access Requests. An incomplete form is not saved.

### Success and duplicate states

The success view uses `.success-view` and `.success-orbit`. The heading is “Visitor added successfully”, with the visitor name, request reference, registered count, and invitation status. “Invitation sent” is used only when the provider status is sent or delivered. A failed or missing invitation says “Visitor added successfully. Invitation delivery failed.” and offers “Retry invitation”, which reuses the existing issue or acknowledged resend path and does not add a second visitor. “View Access Request” and “Add another visitor” stay available. Duplicate and window errors from the existing service render in the Make warning box. The duplicate decision is unchanged: already on this request is blocked, an open request elsewhere is blocked, a profile with no open request is reused, and a new person gets a new profile.

### Responsive validation

No visitor was created and no invitation email was sent. `npx tsc --noEmit` passed. `batch-registration.test.ts` and `request-window-status.test.ts` passed (15 tests).

| Width | Result |
| --- | --- |
| 360 | No page overflow. Fields and actions stack. The request menu stays inside the viewport. |
| 390 | No page overflow. Fields and actions stack. |
| 430 | No page overflow. The context card is static and sits above the form, which is the Make order below 760px. |
| 768 | No page overflow. The columns stack. Two fields share a row at about 195px each, and the actions sit side by side without overlapping. |
| 1280 | No page overflow. The form is 614px and the context panel is the 300px sticky column. |
| 1440 | No page overflow. The columns are 764px and 300px. |

### Remaining differences

- The Make file uses a native select and sample references. This page uses a searchable combobox so reference and company search can reach every eligible request, including past the first 100.
- The Make checkbox starts checked. This one starts unchecked so the operator confirms the addition.
- The access window includes the year. The Make sample uses a short date without a year.
- The Make file goes straight to the success view. This page opens a review dialog first, and the visitor is created only from “Add Visitor”.
- The success heading is “Visitor added successfully”. The Make heading names the sample request.
- Below 1180px the form and context stack. At 768px the 254px sidebar plus the 300px panel would otherwise leave a form about 133px wide.
- The selector location is the stored location code. The context panel uses that code, then the stored areas, then “Location not specified”.
- There is no company field on the form. The visitor is filed under the selected request’s company.

## VISITOR DIRECTORY VISUAL FIDELITY

The Rack Centre `/visitors` page now follows `VisitorDirectory` in `rackcentre/designs/Figma Design/src/App.tsx` and the table, toolbar, avatar, and status rules in `src/index.css` (already generated into `components/rack-centre/shell/figma.css`). Other organizations still use the existing Visitors page. `GET /api/v1/visitors` and `listVisitors` are unchanged.

### Layout

The page eyebrow is “Visitor Operations” and the title is “Visitor Directory”. The description under the title is gone. The header action is the Make primary button, “Register visitor”, with the plus icon. It opens `/access-requests/batch` and does not create a visitor or an access request. It stays visible and is disabled unless the signed-in user has both `access_request:read` and `visitor:create`.

The toolbar is the Make search (“Search visitors by name, email or company”), the Filters button, and the Make download icon. Download exports the filtered directory. The button is the shared `icon-btn`: 36×36, white background, 8px radius, and the 1px line border.

### Table

The table uses the Make classes: `table-panel`, `toolbar`, `table-scroll`, `person`, `avatar sm`, and `status`. Columns are Visitor, Company, Identity status, HSE status, Last visit, and Visit count. The stylesheet uppercases the headers. The visitor cell is the avatar or initials and the full name. Company is its own column, or “Company not specified” when the record has none. A row opens `/visitors/[visitorId]`. `?visitor=` redirects to that page. `?q=` still fills the directory search.

Pagination is the Access Requests pager: desktop Previous / “Page n of N · from–to of total” / Next, and chevrons with “n of N” at 760px and below. The page size is 25. The browser receives one page.

### Identity status

The label comes from the stored `IdentityVerification` row for that visitor, through `identityStatusLabel`. There is one row per organization and visitor. No row, or `NOT_STARTED`, is “Not started”. `VERIFIED` is the only “Verified” outcome. An 11-digit NIN shape is not treated as verification. The response does not include the NIN, the Prembly payload, or a document number.

### HSE status

The label comes from the latest `HseCompletion` for that visitor, ordered by `createdAt` descending, through the existing `hseCompliance` rule. “Valid” requires `COMPLETED` and an unexpired `HseValidity.validUntil`. “Expiring soon” uses the existing 30-day threshold. `IN_PROGRESS` is “Pending”. `EXPIRED`, or a completed induction with no validity or a past `validUntil`, is “Expired”. Anything else is “Not started”. Completion is not invented.

### Last visit

Last visit is calculated from Rack Centre `Visit` rows (`odooAccessRequestId` is not null). A check-in or check-out uses the latest of those timestamps. Activity on the current Africa/Lagos day is “Today, 09:42”. An older activity includes the year, for example “10 Dec 2026”. A visit with no arrival is shown as “Scheduled …” only while its window is still open, or its start is still in the future when it has no end. A past window with no arrival is not activity. With no activity and no open schedule, the cell says “First visit”. `visitor.updatedAt` is not used.

### Visit count

The count is the number of those `Visit` rows for the visitor in the organization. Access requests, invitations, and extra request links are not counted. A visitor can have a count above zero and still read “First visit” when every visit ended without an arrival.

### Sorting

The server orders the organization before it slices the page. Visitors with check-in or check-out activity come first, most recent activity first. Visitors with an open schedule and no arrival come next, soonest start first. Everyone else follows, by last name, first name, and id. Profile `updatedAt` is not the sort key.

### Filters

Filters open the centered Access Requests dialog, titled “Filter Visitors”, and reuse `LagosDateField`. The fields are visitor name, company, identity status, HSE status, and a last-visit start and end in Africa/Lagos. Apply and Clear reset to page 1. Cancel, Escape, and the scrim drop the draft. An active dialog filter shows the blue dot on Filters. Name, company, and identity are applied in the visitor query. HSE and the date range are applied to the organization set before the page is sliced, so they are not limited to the current page. A date bound excludes a visitor with no visit instant. The date error is the existing “Start Date cannot be after End Date.”

### Responsive validation

No visitor was created and no Prembly call was made. `npx tsc --noEmit` passed. `visitor-directory.test.ts` passed (6 tests). The signed-in Rack Centre directory loaded 2,230 visitors. Identity “Verified” returned the two stored verified profiles. HSE “Valid” returned the three stored valid inductions. Opening a row now opens `/visitors/[visitorId]`. Register visitor opened Batch Registration on an empty form. Next page loaded “Page 2 of 90 · 26–50 of 2230”.

| Width | Result |
| --- | --- |
| 360 | No page overflow. Register visitor fits. The table scrolls inside its container (431px). The pager is chevrons. |
| 390 | No page overflow. The title and Register visitor do not overlap. Table scroll stays inside the container. |
| 430 | No page overflow. The filter dialog is 398px and the fields stack. |
| 768 | No page overflow. The 254px sidebar does not cover the page. The table scrolls inside the content area. The pager uses Previous and Next because this is above the shared 760px breakpoint. |
| 1280 | No page overflow. All six columns fit. The filter dialog is 520px with two equal columns. |
| 1440 | No page overflow. The table fits and the Register visitor button stays in the header. |

The unfiltered directory request took about 9–10 seconds for this organization because the server orders the full visitor set before returning 25 rows.

### Remaining differences

- The download icon is the Make `icon-btn`. The export is documented under Visitor Directory CSV export.
- The Make sample says “Expires soon”. The badge says “Expiring soon”, which is the existing HSE label.
- The Make search is kept beside Filters. The requested filters live in the dialog.
- A visitor whose visits all ended without an arrival can show “First visit” and a visit count above zero.
- Below 760px the pager uses chevrons. At 768px it uses Previous and Next, matching Access Requests.

## VISITOR DIRECTORY CSV EXPORT

The download control is the Make `Toolbar` icon in `rackcentre/designs/Figma Design/src/App.tsx`: search, then Filters, then `icon-btn` with the download icon. The measured button is 36×36, white, 8px radius, and a 1px `#dde5ef` border, which is the generated `.icon-btn` rule.

`GET /api/v1/visitors/directory/export` calls `exportVisitorDirectoryCsv`, which uses the same `loadDirectoryRows` path as the directory. Search, company, identity, HSE, and the Africa/Lagos last-visit range apply to the whole filtered set. Page limit and offset are ignored. The route requires `visitor:read` and the Rack Centre flag, and it stays inside the signed-in organization. `GET /api/v1/visitors` and `listVisitors` are unchanged.

The file is UTF-8 CSV with a BOM and `\r\n` lines. Columns are Visitor Name, Company, Identity Status, HSE Status, Last Visit, and Visit Count. Company falls back to “Company not specified”, matching the table. A value that starts with `=`, `+`, `-`, `@`, or a tab is prefixed with a quote. Cells that contain a comma, quote, or newline are quoted. The file does not include NIN, Prembly payloads, biometrics, documents, invitation tokens, or credentials.

`visitor-directory-csv.test.ts` covers the formula prefix and the column list. In the browser, `identity=Verified` returned two data rows (Samuel Adebanji and Ngozi Batch) and `identity=Failed` returned the header only. The download button requested `/api/v1/visitors/directory/export` with no page parameter and finished in about 7 seconds with no error. The browser does not load the visitor set in order to build the file.

## VISITOR PROFILE VISUAL FIDELITY

Rack Centre uses the Make `VisitorProfile` as a page at `/visitors/[visitorId]`. The source is `VisitorProfile` and `Compliance` in `rackcentre/designs/Figma Design/src/App.tsx`, with `back-link`, `profile-head`, `avatar lg`, `tabs`, `profile-grid`, `current-visit`, `info-grid`, `compliance-card`, `compliance-row`, and `check-circle` from `src/index.css`. The Make file only draws the Overview. Visits uses the Make table. Compliance and Devices use `info-grid` and `compliance-row`. Activity uses `event-line`. Sample names, emails, LGS1, and BioStar references are not hardcoded.

Other organizations that open `/visitors/[visitorId]` are redirected to `/visitors?visitor=` and keep the existing drawer. The shared drawer component is still in the app. Rack Centre directory rows, Access Request Detail visitor actions, Reception visitor open, and the Visit Detail name now go to `/visitors/[visitorId]`. The directory stores search, filters, and page in `sessionStorage` under `rack-centre.visitor-directory.list`. Back to Visitor Directory restores that list. A reload on page 2 returned “Page 2 of 90 · 26–50 of 2230”, starting at OLUWATOSIN OLUDARE.

### Header

The avatar is 68px. A photo is used when `photoUrl` is stored; otherwise the initials avatar is used. The eyebrow is “Verified visitor” only when the stored identity label is Verified. Otherwise it is Not verified, Pending verification, Manual review, or Verification failed. The subtitle is company and email, with “Company not specified” or “Email not specified” when a value is missing. Edit profile uses the Make `btn` and is hidden without `visitor:update`.

### Edit profile

The dialog reuses the filter dialog. A visitor whose partner id starts with `local:` can change name, company, email, and phone. An imported visitor cannot change name, company, or a contact value that is already stored. An empty imported email or phone can be filled. Identity status and HSE status are not fields. The update does not write the Odoo snapshot. Cancel and Escape close the dialog without a save. On Daniel Osaweke, name, company, and phone were locked and email was empty and editable; Cancel closed the dialog.

### Overview

Current visit prefers a checked-in visit with no check-out, then an open Approved or Pending window, then the next future visit. An ended visit is not shown as current. The request is the stored Odoo reference. The window uses `formatApprovedWindow` in Africa/Lagos and includes the year. Location is the branch name and the stored location code, joined with an em dash when both exist. Checked-in visits say “Onsite since” with the check-in time. Other visits use the visit status and do not say “Onsite since”. With no current or upcoming visit, the card says “No current or upcoming visit.”

Daniel Osaweke’s current visit was REQ0000057849, “14 November 2026, 21:20 – 14 December 2026, 19:53”, location Lagos, status Expected. A later request that had already ended was listed in Visits and was not treated as current. Samuel Adebanji had no current or upcoming visit.

Contact information is email, phone, company, and profile created. Profile created uses `visitor.createdAt` in the Lagos long date, not the import sync time. Daniel’s profile was created 09 December 2026. Samuel’s was 11 December 2026.

The compliance card is identity, HSE, fingerprint, and device declaration. Identity shows “Verified by {provider}” and the verification date only when the stored status is Verified. Samuel read “Verified by Prembly” and “11 Dec 2026”. Daniel read “Not started”. HSE uses `hseCompliance`. Samuel was Valid until 11 Dec 2027. Fingerprint is “Not available” / “Enrollment is not recorded” because no enrollment record exists. Devices come from pre-check-in `draftData.devices`. A missing key is “Not recorded”. An empty string is “No devices declared”. Samuel’s stored text was “3 devices” / “1 Laptop, 2 Smartphones, 1 Earpod”. Model and serial are “Not recorded” because the draft stores one string.

### Visits, compliance, devices, and activity

Visits lists Rack Centre visits for the visitor, newest activity first. Columns are request, location, approved window, visit status, check-in, and check-out. A row opens `/visits/[visitId]`. The visitor name still links back to the same profile.

The Compliance tab shows identity status, provider, the stored provider reference, and the verification date, plus each HSE completion with course, version, completion, and validity. It does not show NIN, provider payloads, or biometric samples. An empty HSE history says “No induction is recorded.”

The Devices tab lists declared items from the draft string. There is no separate model or serial store. An empty history uses the same missing-versus-empty distinction as the overview.

Activity lists events that have a timestamp: profile created, then audit rows whose resource is the visitor or whose metadata visitor id matches, mapped through `operationalEventCode`. Unmapped actions are omitted. QR issued is included only when a pre-check-in has both `completedAt` and `qrExpiresAt`, and the token is not returned. Times are Africa/Lagos. Daniel’s only event was “Profile created” from the Odoo import. Samuel’s timeline included QR issued, identity reused, HSE reused, returning visitor recognised, and profile created. Metadata reasons and payloads are not shown.

### Responsive validation

`npx tsc --noEmit` passed. `visitor-directory.test.ts`, `visitor-directory-csv.test.ts`, and `visitor-profile.test.ts` passed (12 tests). No email was sent, no Prembly call was made, and no profile was saved.

| Width | Directory | Profile |
| --- | --- | --- |
| 360 | No page overflow. Register visitor ends at 345px. The download button stays in the toolbar. | No page overflow. The header wraps. Tabs scroll. The profile grid is one column. |
| 390 | No page overflow. The download button ends at 356px. | No page overflow. The header wraps. Tabs scroll. The grid is one column. |
| 430 | No page overflow. The download button ends at 396px. | No page overflow. Tabs fit. The grid is one column. |
| 768 | No page overflow. The sidebar starts the content at 254px. | No page overflow. The Make grid stays two columns because this is above the Make collapse breakpoint. |
| 1280 | No page overflow. The download button ends at 1208px. Page 2 remained restored. | No page overflow. The grid is about 559px and 373px. |
| 1440 | No page overflow. The download button ends at 1363px. | No page overflow. The grid is about 650px and 433px, the 1.5fr / 1fr Make ratio. The avatar is 68px. |

### Remaining differences

- The Make Overview is the only fully drawn profile tab. The other tabs reuse the Make table, info grid, compliance row, and event line.
- Fingerprint is “Not available” because enrollment is not stored. No BioStar reference is shown.
- Device model and serial are “Not recorded”. The pre-check-in draft stores one device string.
- Imported name, company, and existing contact details cannot be edited as ordinary profile fields.
- The directory export uses the same full-organization ordering as the list, so a large unfiltered download takes several seconds.
- The Make HSE sample says “Expires soon”. The badge says “Expiring soon”.

## VISITOR PROFILE — COMPLIANCE VISUAL REFINEMENT

Two presentation changes on the Rack Centre profile at `/visitors/[visitorId]`. The tabs, copy, and compliance calculations are unchanged. Other organizations are unchanged.

### Section spacing

On the Compliance tab, the HSE induction heading follows the identity grid. It now uses the Make subsection spacing: 22px above the rule, a 1px `--line` divider, and 18px before the heading. The same rule applies to any later heading in that panel. The heading type size and colour stay on the existing `profile-main h2` rule. The Overview card is not restacked.

### Semantic icons

The Overview compliance rows keep the 25px round `check-circle`. The icon and background follow the stored status:

| Status | Icon | Background | Colour |
| --- | --- | --- | --- |
| Verified, HSE Valid, Fingerprint Enrolled | Check | `#e1f5ed` | `--green` `#07855b` |
| Identity Pending, HSE Pending | Clock | `--blue-soft` `#eaf2ff` | `--blue` `#1264d8` |
| Manual review, HSE Expiring soon | Alert | `#fff3df` | `--amber` `#b25e08` |
| Identity Failed, HSE Expired, Fingerprint Failed | Alert circle | `#ffebeb` | `--red` `#c93838` |
| Not started, Fingerprint Not available, no device declaration | Minus | `#edf1f5` | `#718096` |
| A submitted device declaration | Device | `--blue-soft` `#eaf2ff` | `--blue` `#1264d8` |

Identity and HSE use the stored status label. Fingerprint stays grey unless the stored value is Enrolled. A device row is blue when a pre-check-in declaration was submitted, including an explicit empty declaration, and grey when no declaration was submitted. The row text is unchanged. Directory badge colours are unchanged, so Pending remains an amber badge in the table and a blue clock on this card.

### Responsive validation

`npx tsc --noEmit` passed. `visitor-profile.test.ts` passed, including the status-to-icon cases. No visitor record was changed and no Prembly call was made.

Samuel Adebanji showed green checks for Verified and Valid HSE, a grey minus for Fingerprint Not available, and a blue device icon for the stored declaration. Daniel Osaweke showed grey icons for identity Not started, HSE Not started, fingerprint Not available, and a missing device declaration. The directory has no stored Failed, Pending, Manual review, Expired, or Expiring soon identity or HSE rows, so those icons were checked with the unit fixtures.

| Width | Result |
| --- | --- |
| 360 | No page overflow. The HSE heading sits 22px below the identity grid. The four overview icons are 25px and share one left edge. |
| 390 | No page overflow. The section gap stays 22px. |
| 430 | No page overflow. The section gap stays 22px. |
| 768 | No page overflow. The sidebar starts the content at 254px. The section gap stays 22px. |
| 1280 | No page overflow. The section gap stays 22px. |
| 1440 | No page overflow. The section gap stays 22px. The four overview icons align at the same left edge. |

### Remaining differences

- The Make compliance card paints every row with the green check. This card keeps that circle and swaps the icon and tint from the stored status.
- Failed, pending, manual review, expired, and expiring-soon icons are covered by fixtures. This organization has no stored visitor in those states.
- Fingerprint remains “Not available” because enrollment is not stored.

## VISITS REGISTER & VISIT DETAIL VISUAL FIDELITY

Rack Centre `/visits` is the Make Visits header and status navigation, with the Visitor Directory table underneath. The Make `Visits` screen in `rackcentre/designs/Figma Design/src/App.tsx` is a `PageHeader` (“Visitor Operations” / “Visits”), a `.segmented.wide` of five status buttons, and one `.journey-panel`. It does not draw a register table. The table, toolbar, filter dialog, and pager are the finalized Visitor Directory treatment. The journey panel is the Visit Detail page at `/visits/[visitId]`, not a second copy of the five status controls.

Other organizations keep `VisitsPage` and `VisitDetailsDrawer`. A non-Rack Centre request to `/visits/[visitId]` redirects to `/visits?visit=`. `/check-out` still renders the existing checkout queue, including its status dropdown and drawer. The register is mounted only when the organization is Rack Centre and the route is not the checkout queue.

### Status categories

Each visit is in one category. Precedence is onsite, then completed, then expired, then expected today, then upcoming. Cancelled and rejected visits with no arrival are in none of the five.

| Category | Rule |
| --- | --- |
| Currently Onsite | `checkedInAt` is set and the visit has not checked out. An ended access window does not move the visitor out of this category. |
| Completed | `checkedOutAt` is set, or the stored status is Checked out. |
| Expired | No arrival, and the approved window end is before now. If there is no end, the start day is before today in Africa/Lagos. |
| Expected Today | No arrival, and today in Africa/Lagos falls inside the window, from the start day through the end day. |
| Upcoming | No arrival, and the window starts after now without including today. |

Counts are calculated after search, company, location, visit status, and date overlap, and before the selected category slices the table. The selected category and the advanced filters apply together. On 12 December 2026 the unfiltered counts were Currently Onsite 0, Expected Today 91, Upcoming 0, Completed 1, and Expired 3449. Those are stored visits, not the Make samples 37 / 18 / 24.

### Register

Columns are Visitor, Request reference, Company, Access window, Location, Visit status, Check-in, and Check-out. The visitor cell is the initials or photo avatar plus the full name. The request is the linked Odoo reference. The window uses `formatApprovedWindow` in Africa/Lagos. Location is the branch, with the stored location code when both exist. Visit status is the projected Entriss status. Checked in is labelled Onsite. Check-in and check-out show the Entriss timestamps, or Pending when they are not recorded. The Odoo snapshot arrival is not used.

Search matches visitor name, request reference, and company. The centered dialog is titled Filter Visits and filters company, location, visit status, and a Lagos date range. A visit matches a date range when its window overlaps those Lagos bounds. Apply and Clear return to page 1. From page 2 of Expected Today, applying company Nokia returned “1 of 1” and Geoffrey Aklamanu. Clearing the filter restored Expected Today 91 and page 1 of 4. Page 2 then started at Yewande Aishat Bolaji. Page size is 25. The pager is Previous / page / Next on desktop and chevrons below 760px.

CSV is `GET /api/v1/visits/register/export`. It exports the selected category after the same search and filters, not the current page. Columns are Visitor, Request reference, Company, Access window, Location, Visit status, Check-in time, and Check-out time. The file is UTF-8 with a BOM, CRLF rows, and a leading quote on cells that start with `=`, `+`, `-`, `@`, or a tab. It does not include NIN, Prembly payloads, biometrics, tokens, or credentials. A Nokia expected-today export was one data row for Geoffrey Aklamanu, status Approved, check-in Pending, check-out Pending. `GET /api/v1/visits` and `listVisits` are unchanged.

A row opens `/visits/[visitId]`. The list stores category, search, filters, and page in `sessionStorage` under `rack-centre.visits.list`. Back to Visits restored Expected Today.

### Visit Detail

The page is the Make journey panel: back link “← Visits”, eyebrow Visitor Operations, title Visits, then avatar, name, reference · company, and the visit status. The six steps are Invitation, Pre-check-in, Identity, HSE, Check-in, and Check-out. A complete step uses the green check. Other steps keep the step number and a pending, warning, or danger tint. The four facts are Approved access window, Current location, Access card, and Fingerprint status.

Invitation uses the stored email delivery status. Sent is not labelled Delivered or Opened. Pre-check-in uses the stored completion state. Identity uses the stored Prembly label. HSE uses `hseCompliance`. Check-in and check-out use the Entriss timestamps. The access card is the card stored for this visitor and this request: number, status, and validity when present. No card is “Not assigned”. `badgeNumber` is not treated as a card. Fingerprint is “Not available” because enrollment is not stored. Location is the branch. “Reception cleared”, LGS1, and BioStar are not invented.

Extra facts appear only when a record exists: purpose, host, approved areas, and device declaration. The timeline is newest first and includes only events with a timestamp: visit recorded, invitation sent or delivered, pre-check-in completed, identity verified, HSE completed, QR issued when a completed pre-check-in has `qrExpiresAt`, visitor checked in, access card assigned, and visitor checked out. The QR token is not returned. Times are Africa/Lagos.

Geoffrey Aklamanu, REQ0000057790, company Nokia, status Approved, window “12 November 2026, 09:00 – 12 December 2026, 23:57”, location Lagos. Invitation Not sent, pre-check-in Not started, identity Not started, HSE Not started, check-in Pending, check-out Pending. Card Not assigned. Fingerprint Not available. Purpose and areas came from the stored request snapshot. The timeline event was Visit recorded from the Odoo import. Actions were View profile, View request, Check-in, and Reception. View QR was absent because no QR is stored. Check-out was absent because the visit is not checked in. Check-in was not used.

Alawiye lateef, REQ0000057996, company Outtabox, status Checked out. Pre-check-in Complete. Check-in 10 Dec 2026, 09:46. Check-out 10 Dec 2026, 09:47. The timeline was checkout, check-in, pre-check-in completed, and visit recorded. Check-in and Check-out buttons were both absent. No visitor was checked in or out, no email was sent, and Prembly was not called.

### Navigation

Visitor Profile visits rows open `/visits/[visitId]`. Access Request Detail shows a Visit button on a visitor row that has a visit, without changing the row click that opens the profile. Reception overview, audit, and activity open the visit page. Reception approval and check-in stay in the drawer so reception processing is unchanged. Visit Detail links to the visitor profile, the access request, and Reception when the user can check in or check out. Check-in is shown only for an Approved visit when the user has `visit:check_in`. Check-out is shown only for a Checked in visit when the user has `visit:check_out`. View QR opens the existing QR modal and was not clicked, because that modal issues a token.

### Responsive validation

`npx tsc --noEmit` passed. `visit-register.test.ts` and `visit-register-csv.test.ts` passed (6 tests).

| Width | Register | Visit Detail |
| --- | --- | --- |
| 360 | No page overflow. Status filters and the table scroll inside their containers. Search and Filters stay on the page. | No page overflow. The journey is one column. The four facts are one column. |
| 390 | No page overflow. The table scrolls inside its container. | No page overflow. The journey stays one column. |
| 430 | No page overflow. The table scrolls inside its container. | No page overflow. The journey stays one column. |
| 768 | No page overflow. The sidebar stays open. The table scrolls inside its container. | No page overflow. The journey and the four facts stack to one column because the content beside the sidebar is narrow. |
| 1280 | No page overflow. The table fits. | No page overflow. The journey is six columns. The four facts are four columns. |
| 1440 | No page overflow. The table fits. | No page overflow. The journey is six columns and does not scroll. |

### Remaining differences

- The Make Visits screen has no register table. The register reuses the Visitor Directory table.
- The five status controls are only on the register.
- Cancelled and rejected visits with no arrival are excluded from the five counts. The visit-status filter can still request them, and the intersection with a category is then empty.
- Fingerprint is “Not available”. No BioStar enrollment is shown.
- Current location does not say “Reception cleared”.
- Below 760px the Make CSS stacks the journey vertically. Between 761px and about 1100px the open sidebar would otherwise squeeze six steps into the content column, so the detail page stacks the journey and the facts from the panel width.
- View QR used the existing generator in that pass and was not opened. The refinement below shows an already issued code on the Access tab and does not generate one.
- The register loads the organization’s visits before it classifies them, so an unfiltered load takes several seconds. The export uses the same read.

## VISITS REGISTER & VISIT DETAIL — FINAL REFINEMENT

### Status categories

All five categories stay visible, including a count of zero. The control is the Make `.segmented.wide`: one row, no wrap, and horizontal scroll inside the control when the row is wider than the page. On 12 December 2026 a restored Nokia company filter showed Currently Onsite 0, Expected Today 1, Upcoming 0, Completed 0, and Expired 12. Those zeros stayed on the row. At 1280 and 1440 the five fit without scrolling. At 360, 390, 430, and 768 the row scrolls inside the control. Page overflow was 0 at each width.

### Purpose

Visit Detail no longer reads `Visit.purpose`. Projection stores that as the company name and request reference, which produced “Rack Centre Ltd · REQ0000058014”. The page now reads the stored Odoo request, in order: `purposeOfAccess` / `purpose_of_access`, then `reasonForVisit` / `reason_for_visit`, then `description`. If none is stored, the label is “Purpose not specified”. The Visit row and the Odoo snapshot are not rewritten. REQ0000058014 for Samuel Adebanji now shows “Access to the LGS2 office fit-out site”. Geoffrey Aklamanu, REQ0000057790, shows “Access for Nokia team to continue I&C”.

### Tabs

Visit Detail uses the Make `.tabs` control. The tabs are Overview, Access & Identification, and Timeline. Only the selected tab is rendered. Overview is the default. The five register categories are not on this page.

Overview keeps the journey panel: identity, status, the six steps, approved window, location, access card, and fingerprint. Purpose, host, and approved areas sit in the same panel. Host and areas are omitted when the record has none.

Access & Identification is three cards on a wide page and one column when the content is narrower than 900px. The visitor photo is the image captured on this visit. A stored filename, including the pre-check-in `photoName`, is not treated as an image. Geoffrey had no capture, so the card says “No visitor photo captured”. The QR uses the existing `VisitBadgeQr` renderer and only the token already stored on the visit or the completed pre-check-in. Opening the tab does not call QR generation. An active code shows the image, “Active”, and the expiry. Expired, revoked, and missing codes show “QR expired”, “QR revoked”, or “QR not issued” and do not render a new image. View QR appears only for an active code and switches to this tab. There is no barcode image renderer in the product; a stored `badgeNumber` is shown as the badge identifier, and otherwise the card says “Barcode not available”. Identification shows capture status only, not the document image. No document says “No identification document recorded”. Access credentials show the card number, status, validity when stored, and fingerprint “Not available”. No BioStar provider is invented.

Timeline is the existing event list, newest first, Africa/Lagos. Geoffrey’s only event was “Visit recorded” from the Odoo import.

Check-in stays available only for an Approved visit. Check-out stays available only after check-in. Neither action was used. No email was sent and Prembly was not called.

### Responsive validation

`npx tsc --noEmit` passed. `access-request-snapshot.test.ts`, `visit-detail-presentation.test.ts`, and `visit-register.test.ts` passed (13 tests).

| Width | Register | Visit Detail |
| --- | --- | --- |
| 360 | No page overflow. Five categories on one row. The row scrolls 276px inside the control. The table scrolls inside its container. | No page overflow. Tabs fit. The journey is one column. |
| 390 | No page overflow. One row, 246px of category scroll. | No page overflow. |
| 430 | No page overflow. One row, 206px of category scroll. | No page overflow. |
| 768 | No page overflow. One row, 138px of category scroll beside the open sidebar. | No page overflow. The journey stacks to one column. |
| 1280 | No page overflow. The five categories fit on one row. | No page overflow. The journey is six columns. |
| 1440 | No page overflow. The five categories fit on one row. | No page overflow. Access & Identification is three columns, about 294px, 331px, and 441px. |

### Remaining differences

- A visit with no stored purpose of access, reason, or description says “Purpose not specified”. The projected Visit purpose is left unchanged for other Entriss screens.
- No visit in this check had a captured photo, an issued QR, a badge number, or an identification document, so those cards showed the empty states. The image, QR, and document rules are covered by unit tests.
- The product badge is QR-only. A stored badge number is text, not a generated barcode.
- Fingerprint remains “Not available”.
- View QR no longer opens the generator. It opens the Access tab when a code is already active.

## RECEPTION VISUAL FIDELITY

Rack Centre `/reception` uses the Make `Reception` screen and `ProcessingCard` from `rackcentre/designs/Figma Design/src/App.tsx`, with `.metrics-grid`, `.processing-card`, `.status-trio`, `.card-actions`, and `.integration-strip` from `src/index.css`. The page eyebrow is Onsite Operations and the title is Reception. Other organizations still render the existing reception console. The Rack Centre branch returns before that console is mounted.

### KPI mapping

The four cards use Entriss `Visit` records for the current Africa/Lagos day. The imported Odoo check-in snapshot is not an arrival. On 12 December 2026 the live cards were Expected Visitors 95 (Today), Arrived Visitors 0 (0% of expected), Awaiting Processing 0 (At reception), and Visitors Onsite 0 (None onsite). Search and filters do not change these four numbers.

| Card | Rule |
| --- | --- |
| Expected Visitors | The approved window overlaps today. Cancelled and rejected visits are excluded. A visitor who has already arrived still counts. |
| Arrived Visitors | `checkedInAt` falls on today. The detail is the rounded share of expected visitors. When expected is 0 the detail is “No expected visitors today”. |
| Awaiting Processing | Checked in, not checked out, and reception still has a review or a required identity or HSE step. An expected visitor with no `checkedInAt` is not in this count. |
| Visitors Onsite | Checked in and not checked out. The detail is the location, “Across N locations”, or “None onsite”. |

The Visits register “Expected Today” count excludes visitors who have already arrived. This expected card includes them.

### Reception queue

The default segment is Awaiting Processing. Expected is the second segment. There is no Processed segment: check-in is the completion operation, and no stored status means “processed” separately from checked in. On 12 December 2026 Awaiting Processing was 0, with the message that 95 visitors are expected and have not arrived. Expected listed those 95, nine cards per page, page 2 of 11 starting at Nonso Caleb.

Awaiting order is review, then incomplete requirements, then ready, and the earliest `checkedInAt` inside each group. Expected order is the earliest window start. A visitor is labelled Arrived only when `checkedInAt` exists. Needs review is identity Failed or Manual review, HSE Expired, or an ended window while the visitor is still onsite. Everyone else who has not arrived is Expected.

### Visitor processing cards

Each card is the Make card: initials or photo, arrival label, name, company, three-dot menu, destination, access window, identity, HSE, fingerprint, View visitor, and Confirm processing. The name links to `/visitors/[visitorId]`. Tope Akinwande, company Fcmb, reference REQ0000057005, destination “Office Building · Data Centre (LGS1)” from the stored request areas, window “10 Oct · 22:50 – 31 Dec · 21:46”. Identity Not started, HSE Not started, fingerprint Not available. A missing company says “Company not specified”. A window that is not the same Lagos day includes the date. The same-day window shows the clocks only.

Confirm processing calls the existing reception check-in. It does not run when check-in is already recorded, the visit is not approved, identity is Failed or Manual review, required identity is not Verified, required HSE does not allow check-in, HSE is expired, or the access window is closed. The card states the outstanding requirement. Fingerprint and access-card assignment do not block check-in, because neither enrollment nor an assign operation exists. Clicking Confirm processing for Tope Akinwande showed “Identity verification is Not started. HSE induction is required before access can be granted.” and did not check anyone in.

The menu shows View Visitor, View Visit, and View Access Request when those records and permissions exist. Check-Out appears only for a visitor who is onsite and the user can check out. Assign Access Card is omitted. Escape returns focus to the trigger. A click outside closes the menu. At 360px and 1440px the menu stayed inside the viewport.

### Search and filters

The toolbar sits under the section heading. Search matches name, company, and access request reference across the loaded queue, not only the visible page. “Outtabox” reduced Expected from 95 to 28. REQ0000057005 returned Tope Akinwande. The centered Filter Reception dialog has arrival status, identity, HSE, fingerprint, location, and the Lagos arrival date, with Apply Filters, Clear Filters, and Cancel. An active filter shows the dot. Fingerprint Enrolled matched nobody and showed “No visitors match those filters.” The KPI cards stayed at 95. Clear Filters restored Expected 95.

### Access-control status

The panel title is Access control status and the subtitle is Live system availability. Kantech, HID Manager, and BioStar 2 each show the system name on the left. Last sync is on the right, and the connection status is directly under it. On 12 December 2026 every row was “Never synced” and “Pending configuration”. The section badge was “Access control integrations pending”. “Systems operational”, “Connected”, and “Last sync · just now” are shown only after a real successful sync. No connector is implemented, so a stored Connected value, including BioStar, stays Pending configuration. Disconnected is Not connected. Degraded is Error.

### Responsive validation

`npx tsc --noEmit` passed. `reception-queue.test.ts` passed (9 tests). No visitor was checked in or out, no email was sent, and Prembly was not called. Page overflow was 0 at every width.

| Width | Layout |
| --- | --- |
| 360 | KPI cards are two columns. Visitor cards are one column. View visitor and Confirm processing sit on one row without overlapping. The action menu stays inside the viewport. Sync is above the connection status, under the system name. The navigation drawer opens and closes. |
| 390 | Same stacking as 360. No overflow. |
| 430 | Same stacking as 360. No overflow. |
| 768 | KPI cards and visitor cards are two columns. The access-control rows keep the status under last sync and to the right of the system name, with no overlap. |
| 1280 | Four KPI cards. Visitor cards are three columns. The three systems sit on one row. |
| 1440 | Four KPI cards, about 264px each. Visitor cards are three columns. No overflow. |

### Remaining differences

- The Make samples (Amara Okafor, Connected, “Last sync · just now”) are not used.
- There is no Processed segment. Checked-out visitors and onsite visitors with nothing left to resolve stay in the KPI cards and out of Awaiting Processing.
- Fingerprint is “Not available”. No BioStar enrollment is shown.
- The Make strip places the connection status beside last sync. This page places it underneath, as specified.
- Assign Access Card is not in the menu.
- The queue is request-linked visits, the same Rack Centre scope as the visit register.
- Expected Visitors includes arrivals whose window overlaps today. The Expected segment does not.

## RECEPTION FINAL REFINEMENT

### Reception tabs

The segmented control is Awaiting Processing, Expected, and Onsite. Awaiting Processing and Onsite overlap: a checked-in visitor who still needs reception action is in both counts. On 12 December 2026 the counts were Awaiting Processing 0, Expected 95, and Onsite 0.

| Tab | Rule |
| --- | --- |
| Awaiting Processing | Checked in, not checked out, and identity, HSE, or review work is still outstanding. |
| Expected | The window overlaps the selected Lagos day and `checkedInAt` is empty. |
| Onsite | Status is Checked in, `checkedInAt` is set, and `checkedOutAt` is empty. |

Onsite uses the same processing cards. Arrival time comes from `checkedInAt`. The Odoo snapshot is not the arrival. Confirm is hidden once check-in is recorded. Check-out is shown when the visitor is onsite and the user has `visit:check_out`. The existing check-out service is unchanged. Nobody was checked in or out.

### Destination truncation

The destination stays the stored areas, joined with “ · ”, or the location when no areas are stored. The card shows two lines with an ellipsis. Adekunle Totoyi’s destination is 229 characters and renders at 27px, two lines, while the full text is 122px tall. Full destination expands it in the card, including “Elektron IPP Site”. Show less collapses it. The control is a button, so it works without hover. Short destinations do not show the button. The stored value is not rewritten.

### Actions and compliance feedback

Visible labels are View and Confirm. The accessible names are “View visitor profile for {name}”, “Confirm visitor processing for {name}”, and “Check out visitor {name}”. Both buttons are 40px tall and sit on one row. At 360px they are 147px each and do not overlap.

The card no longer repeats the identity and HSE sentences under the badges. Confirm still calls reception check-in. When identity and HSE both block it, the alert is “Identity verification and HSE induction must be completed before check-in.” That alert is announced and appears only after the click. Access-window and visit-state failures still come back from the existing check-in rules.

### Responsive validation

`npx tsc --noEmit` passed. `reception-queue.test.ts` passed (11 tests). Page overflow was 0 at 360, 390, 430, 768, 1280, and 1440. The three tabs stay on one row and scroll inside the control when they are wider than the page.

## VISITS REGISTER ALL CATEGORY

All is the first register tab and the default when the list has no saved category. It lists every request-linked visit the user can read, after the current search and advanced filters. Cancelled and rejected visits stay out of the five categories and remain in All. This dataset has no cancelled or rejected visits, so All matched the sum of the five: 3541. The five counts were Currently Onsite 0, Expected Today 91, Upcoming 0, Completed 1, and Expired 3449.

All is ordered onsite, then expected today, then upcoming, then completed, then expired, then visits outside those five. Each group keeps that category’s existing sort.

Search, filters, pagination, and CSV use the same selected view. Nokia under All returned 13 visits. The CSV for that search started with Geoffrey Aklamanu, REQ0000057790, and Emmanuel Giles. Opening Geoffrey’s visit and choosing ← Visits restored All, the Nokia search, and All 13. Visit Detail still has Overview, Access & Identification, and Timeline. It does not show the six register categories.

At 360, 390, 430, and 768 the six tabs stay on one row and scroll inside the control (344px, 314px, 274px, and 206px). At 1280 and 1440 they fit without scrolling. Page overflow was 0 at each width. Zero counts stay visible. `visit-register.test.ts` and `visit-register-csv.test.ts` passed (7 tests).

## KIOSK WELCOME SCREEN REFINEMENT

The Rack Centre welcome screen reuses the Figma kiosk shell, header, logo, tile, and icon treatment from `kiosk-shell`, `kiosk-header`, `kiosk-welcome`, `kiosk-title`, `kiosk-actions`, and `RackIcon`. The welcome heading is centered above the actions. The Make layout that places the heading beside a two-by-two tile grid is not used here.

### Header

The left side is the Rack Centre mark and Visitor Operations. The right side is the configured branch and the current Africa/Lagos time. On 12 December 2026 the branch list resolved to Lagos — LAG. The clock’s timestamp advanced while the screen stayed open, from 13:21:41Z to 13:21:43Z, shown as 2:21 PM. There is no “Exit kiosk preview”. Back to workspace stays in the header and opens `/`. The kiosk page itself has no staff sidebar.

If the branch list is empty or cannot be loaded, the header says “Location not configured”. It does not invent a site code.

### Welcome and primary actions

The heading is “Welcome to Rack Centre” and the subtitle is “Choose an option to begin your secure visit.” Three equal tiles sit on one row at kiosk and desktop widths:

| Tile | Opens |
| --- | --- |
| Scan QR Code | The existing scanner, including its check-in and check-out handling. |
| Find My Visit | The Rack Centre search, selection, and confirmation journey. |
| Check-Out | The same lookup, then the existing identity confirmation and `checkOutVisit`. A visit that is not checked in is not checked in from this path. |

At 1920×1080 the tiles were 349×260, one row, with the icon, title, and description centered. The same single row held at 1440, 1280, and 1024. At 768, 430, 390, and 360 the tiles stack, stay equal, and remain centered. Page overflow was 0 at each width. Below 430px the Make stylesheet hides the location and time. This screen keeps both, wrapping them in the header.

### Walk-in removal

Walk-in registration and “Register at this location” are not on the Rack Centre welcome screen. The register screen cannot be opened for this organization, and the QR flow is not given a registration handoff. There is no `/kiosk/register` route. The generic Entriss kiosk still shows New Visitor when walk-ins are allowed.

### Contact Security

No kiosk action sends a security-desk, reception, or configured-contact notification. The assistance panel under the tiles says “Need help?”, “Contact Security”, and “Please speak to the security or reception officer at the desk for assistance.” It is not a button and it does not show a success state. The previous link into staff reception is gone.

### Remaining differences

- The Make scan tile spans the row and includes a trailing arrow. Here it keeps that tile’s gradient and stays the same width as the other two. The arrow is hidden so the icon, title, and description sit in the center. Contact Security is the panel under the row.
- The Make checkout screen offers a fingerprint. This kiosk uses the existing QR checkout and the existing visitor search.
- `npx tsc --noEmit` passed. `kiosk-site-label.test.ts` passed (4 tests). No visitor was checked in or out, no email was sent, and Prembly was not called.

## KIOSK ACTION CARD STYLING REFINEMENT

Scan QR Code uses the original primary tile background from the Figma kiosk stylesheet: `linear-gradient(135deg, #0f63d7, #187bdf)`, white title, icon well `rgba(255, 255, 255, 0.16)`, and description `#cde1ff`. It does not span two columns. Find My Visit and Check-Out stay white, with border `#d7e0eb`, radius 16px, and the same hover shadow and focus outline.

Desktop and landscape cards are 200px tall with 18px vertical padding. At 1920×1080 they measured 349×200. The same height held at 1440 (349px wide), 1280 (349px), and 1024 (303px), all on one row. At 768, 430, 390, and 360 they stack at about 170px, content centered, with no clipping and no page overflow. Contact Security stays below the cards. The three actions still open the scanner, Find My Visit, and check-out. Walk-in registration stays off this screen.

## KIOSK FIND MY VISIT VISUAL FIDELITY

Find My Visit reuses the Figma kiosk confirmation layout after the visitor searches and selects a visit. The Make prototype opens a sample confirmation immediately and marks Scan complete. This journey searches first. The first step is Find Visit, and later steps stay pending until they complete.

### Search

The heading is “Find My Visit” and the description is “Enter your details to locate your approved visit.” The fields are Full name, Email address, and Phone number, with keyboard types text, email, and tel. The actions are Find Visit and Back. An empty submit shows “Enter your full name, email address, or phone number.” While the search runs, Find Visit is disabled and the form says “Finding your visit…”.

The lookup keeps the existing rule: at least one of name, email, or phone. Email is lowercased and the phone uses the existing normalizer. The search stays inside the signed-in Rack Centre tenant and only request-linked visits. It does not create a visit or an access request, and it does not search other organizations.

Inputs are 56px tall. From 900px the three fields sit on one row. At 360px they were 273×56, and Back and Find Visit stacked at 56px. Page overflow was 0.

### Eligibility

A visit is listed only when it is linked to a Rack Centre access request and `kioskVisitEligibility` allows it. Unlinked, cancelled, rejected, and checked-out visits stay off the list. Listed labels are Ready to check in, Not yet open, Access window expired, Access window not recorded, Already checked in, and Awaiting approval. A future or expired visit can be selected so the visitor can see why it cannot be checked in. Confirm & check in does not check it in. The window uses `evaluateAccessWindow` and the organization’s early and late arrival grace.

A search with no eligible match says “No eligible visit found.” Try Again returns to the form. Contact Security is the same desk panel: “Please speak to the security or reception officer at the desk for assistance.” It does not claim a notification was sent. There is no walk-in option.

### Result selection

A surname search returned 8 request-linked visits. Each row shows the visitor name, company, request reference, approved window, location, and eligibility. The rows were distinguishable by reference and window. One was Ready to check in. The others were Access window expired. Nothing was checked in because a row matched. The visitor has to select the visit.

### Confirmation

The selected visit opens the Figma confirmation structure: the stepper, avatar initials, “Visitor found”, “Welcome back, {first name}”, “{company} · Request {reference}”, the four status tiles, the fingerprint callout, “This is not me”, and “Confirm & check in”.

The live row was Welcome back, Tope, Fcmb · Request REQ0000057005. The tiles were Access window “Valid until 9:46 PM”, Identity “Not started”, HSE induction “Not started”, and Devices “Not recorded”. Confirm & check in stayed disabled until the profile loaded. This is not me returned to the result list and cleared the selected visit. The visit record was not changed.

### Identity, compliance, and fingerprint

Confirm & check in runs `confirmProcessingDecision` with the stored identity status, HSE status, access window, and visit state. Knowing a name, email, or phone is not treated as proof of identity. The visitor must press Confirm & check in, and the existing identity and HSE rules still apply. Incomplete mandatory identity or HSE blocks check-in and shows the existing notice. The blocked step is Validate for the window or visit state, and Compliance for identity or HSE. NIN and Prembly payloads are not shown or requested. Prembly was not called.

Fingerprint stays “Fingerprint enrollment pending”, with “A reception officer will assist at the desk. Enrollment has not been recorded.” and status Pending. It is not a new check-in blocker. No biometric reference is created or stored.

When the decision allows check-in, the screen calls `runKioskCheckIn` with source `kiosk`, which uses the existing `checkInVisit`. A visit that is already checked in is blocked before that call, and the server still rejects a duplicate. No visitor was checked in during this pass, so the success screen was not opened against a live visit. Its copy is Check-In Successful, the visitor name, request reference, Lagos check-in time, location, and an instruction to see reception because fingerprint enrollment has not been recorded. Finish returns to the welcome screen. It does not say a badge, card, or access grant was issued.

### Session reset

The form, results, and selected visit live in component state. Finish, Back from the search form, and the 60-second inactivity timer call the existing home reset, which unmounts the flow. After the timer returned to welcome, the previous name was gone. Back from the result list returns to the form and keeps the typed search. No visitor data is written to browser storage.

### Responsive validation

Page overflow was 0 at 1920, 1440, 1280, 1024, 768, 430, 390, and 360. At 768 the six stepper labels stayed readable and did not overlap. At 430 and below the labels hide, matching the compact Figma stepper, and Lagos — LAG and the clock stayed visible. At 360 the confirmation tiles were a 2×2 grid and the two actions stacked at 56px tall and 273px wide. After returning, the welcome screen still showed three 349×200 cards at 1920, with the Scan QR gradient unchanged. Check-Out still opens the existing lookup. It does not open this confirmation screen.

### Remaining differences

- The Make file has no search form and opens a sample confirmation immediately. This screen searches and requires a selection first.
- The Make stepper marks Scan and the earlier steps complete on the confirmation screen. This journey’s first step is Find Visit, and only completed steps use the completed state.
- The sample names, company, reference, times, and green checks are not used. Status tiles show the recorded window, identity, HSE, and device declaration.
- The Make fingerprint line says enrollment is required. This screen says enrollment is pending and has not been recorded.
- The Make success button is Done and mentions a visitor badge. This screen uses Finish and directs the visitor to reception.
- `npx tsc --noEmit` passed. `kiosk-find-visit.test.ts` passed (5 tests) together with `kiosk-site-label.test.ts` (4 tests). No visitor was checked in or out, no email was sent, and Prembly was not called.

## KIOSK SCAN QR & FIND MY VISIT REFINEMENT

Scan QR Code and Find My Visit share one Rack Centre journey layout. The welcome screen is unchanged. Other Entriss organizations still use the existing kiosk frames.

### Shared journey layout

On desktop and landscape kiosk widths, progress sits in a left rail and the current step sits in a right panel. The rail is a vertical numbered stepper with connecting lines and completed, current, pending, and blocked states. The panel starts with “Step X of 6”, the step title, and a short instruction, then the interaction.

Scan QR labels the first step Scan. Find My Visit labels it Find Visit. Later steps stay pending until the visitor reaches them. Fingerprint stays pending even after a successful check-in path.

Below 860px the left rail hides. A compact “Step X of 6” summary replaces it so the six labels are not forced beside the form.

### QR scanner presentation

Rack Centre Scan QR opens `RackCentreQrScanFlow`. The right panel uses the Figma scan copy and instruction list, and embeds the existing `KioskQrScanner`. Cancel returns to welcome and clears visitor state. There is no “Simulate successful scan” action.

A successful scan that is eligible for check-in loads the visit presentation and opens the shared confirmation component. Invalid codes, camera failures, already-checked-in visits, and approval-wait visits show an error with Try Again and Find My Visit. Check-out remains on the welcome Check-Out tile.

### Reference search

Find My Visit fields are Access Request Reference, Full Name, Email Address, and Phone Number. All are optional criteria. At least one is required. A request reference alone is rejected until the visitor also enters a name, email, or phone, so a reference cannot list every visitor on a request.

The lookup uses the existing `/api/v1/visits/search` service. Reference narrows the same visitor match. The search stays inside Rack Centre and only request-linked visits. Empty submit shows “Enter a request reference, full name, email address, or phone number.” Reference-only submit shows “Enter your name, email, or phone together with the request reference.”

Desktop arranges the four fields in a two-by-two grid. Mobile stacks them. Inputs remain 56px tall.

### Search results and confirmation

Results show request reference, approved window, location, and eligibility. Visitor name and company appear after selection on the confirmation screen. Matching REQ0000057005 with name Tope returned one Ready to check in row. Selection opened Welcome back, Tope with Fcmb · Request REQ0000057005.

Confirmation uses Confirm & Continue. That button runs the existing access-window, visit-state, identity, and HSE checks. It does not check the visitor in. For Tope the next screen was Compliance required with “Identity verification and HSE induction must be completed before check-in.” Complete Check-In appears only after those checks pass, and it calls `runKioskCheckIn`. This is not me clears the selection. Fingerprint remains “Fingerprint enrollment pending.”

### Shared check-in components

QR and Find My Visit converge on `RackCentreVisitConfirm` after the visit is identified. Both use `confirmProcessingDecision`, the same profile and presentation APIs, and the existing kiosk check-in service. No separate check-in path was added for either journey.

### Responsive results

At 1920 and 1440 the journey used the left rail and a wide right panel (about 1480px total at 1920, panel about 1096px). At 1024 the rail remained. At 768 and 360 the rail hid, the compact step summary showed, fields stacked, buttons stacked, and page overflow was 0. Scan QR matched the same shell. The welcome tiles stayed three cards with the Scan QR gradient.

### Remaining differences

- The Make file places a horizontal six-step bar above a scanner | copy split. This refinement uses a vertical progress rail beside the current step so the six labels are not cramped.
- The Make confirm button is Confirm & check in and jumps straight through sample steps. This flow uses Confirm & Continue, then Complete Check-In only after mandatory checks pass.
- The Make prototype includes Simulate successful scan. The Rack Centre kiosk does not.
- Result rows no longer show visitor name before selection. Confirmation still shows the live visitor record.
- `npx tsc --noEmit` passed. `kiosk-find-visit.test.ts` and `kiosk-site-label.test.ts` passed (10 tests). No visitor was checked in or out, no email was sent, and Prembly was not called.

## KIOSK EXACT FIGMA SCREEN IMPLEMENTATION

The previous vertical progress rail was removed. Scan QR and Find My Visit now use the original Figma Make kiosk structure: horizontal `.kiosk-progress` at the top, then `.scanner-layout` or `.kiosk-confirm` / `.kiosk-result` below. The welcome screen was not changed.

### Horizontal stepper restoration

Progress is the Figma six-column bar with numbered circles, connecting lines, and labels. Scan QR starts with Scan. Find My Visit replaces only the first label with Find Visit. Completed steps use a check mark and the blue treatment. The current step uses `.active`. Pending steps stay neutral. Blocked steps use `.blocked`. Later steps are not marked complete early. Fingerprint stays pending on the success path.

At about 760px and below, Figma hides the step labels so only the circles remain. Page overflow was 0 at 1920, 768, and 360. No `.kiosk-journey-rail` remains.

### QR scanner layout

`RackCentreQrScanFlow` uses `kiosk-flow` → horizontal progress → `scanner-layout`. The left column is the dark `.scanner` area with the live `KioskQrScanner`. The right column is `.scanner-copy` with “Step 1 of 6”, “Scan your visit QR code”, the confirmation-email instruction, the two numbered tips, and Cancel. There is no Simulate successful scan button. At 1920 the columns were equal (~507px), the scanner was 500px tall, and the progress bar sat above the card.

### Find My Visit layout

Find My Visit uses the same `scanner-layout`. The left column is a Figma-style dark frame with the search icon and “Search for your approved visitor booking.” The right column has “Step 1 of 6”, “Find My Visit”, the search instruction, and the four optional fields. Reference-only search still requires a name, email, or phone. Results stay in the same shell. Matching REQ0000057005 with Tope returned one Ready to check in row without exposing unrelated visitors.

### Shared visitor confirmation

Both journeys open `RackCentreVisitConfirm` with the Figma `.kiosk-confirm` markup: avatar, “Visitor found”, “Welcome back, {first name}”, “{company} · Request {reference}”, the four status tiles, the fingerprint callout (“Fingerprint enrollment required” / “A reception officer will assist after you confirm.” / Next step), “This is not me”, and “Confirm & check in”. Live data was used for Tope / Fcmb / REQ0000057005. Confirm & check in runs the existing window, identity, and HSE checks before `runKioskCheckIn`. For Tope it showed the compliance message and did not check anyone in. The stepper marked Compliance blocked.

### Check-in success design

The success screen uses the Figma `.kiosk-result` structure: large success orbit, “Check-in successful”, “You’re checked in, {first name}”, “Please collect your visitor badge from reception before proceeding.”, and a three-cell result card for Check-in time, Access valid until, and Destination. Values come from the confirmed check-in timestamp (Africa/Lagos), the approved window end, and stored areas or location. Finish clears state and returns to welcome. The badge line is reception guidance only. Fingerprint enrollment is not claimed.

### Functional preservation

QR validation, secure lookup, identity and HSE rules, access-window validation, `runKioskCheckIn`, duplicate protection, the 60-second inactivity reset, and organization isolation are unchanged. Other Entriss organizations still use the existing kiosk flows. Welcome still shows three 349×200 cards with the Scan QR gradient and no walk-in option.

### Responsive validation

At 1920 and desktop widths the scanner and find layouts are two columns with the horizontal stepper on top. At 360 the Figma stylesheet stacks `scanner-layout` to one column, hides progress labels, stacks confirmation buttons, and keeps status tiles on two columns. Overflow was 0. No visitor was checked in during this pass.

### Remaining differences

- Status tile values and tones come from live records. The Make sample always shows Verified / Valid / 2 declared with green checks.
- The Make confirm screen jumps with `current={3}`. This flow advances the stepper from the real journey state.
- The Make success button is Done. This screen uses Finish to clear the kiosk session.
- The Make left scan panel is an illustration. This kiosk places the real camera scanner in that panel.
- `npx tsc --noEmit` passed. Kiosk unit tests passed (10). No email was sent and Prembly was not called.
