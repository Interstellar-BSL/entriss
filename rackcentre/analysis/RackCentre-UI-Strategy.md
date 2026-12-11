# Rack Centre UI Strategy

## Purpose

Turn the Rack Centre POC into a product that looks like Rack Centre when `RACK_CENTRE_POC` is on, and leave every other Entriss tenant on the current Entriss experience when the flag is off.

This document is the implementation strategy. It does not change Entriss, the prototype, or any page.

The visual source is `rackcentre/designs/prototype`. That app is one route (`app/page.tsx`) that switches screens in memory through `AppShell`. Live screens are `dashboard.tsx` and `visitor-workflows.tsx` (`DemoPrecheck`, `DemoKiosk`, `DemoReception`). `operational-pages.tsx` still contains an older copy of the same screens and is not the screen to copy. Data, the demo banner, and the session store stay in the prototype. Do not import those files into Entriss. `tsconfig.json` already excludes `rackcentre/designs`.

Entriss today is a shared staff shell (`components/layout/app-shell.tsx`, `sidebar.tsx`, `header.tsx`) with a purple sidebar (`--sidebar-bg: #0a0057`), the Entriss logo, a flat permission nav, and pages that use the standard heading, card, and table. The kiosk is a separate full-screen layout at `app/(kiosk)`. Reception is `components/reception/*` inside the staff shell. Access requests already exist at `/access-requests` and use the same Entriss table chrome.

## Rules that do not change

When `RACK_CENTRE_POC` is off:

- The staff shell, logo, colours, navigation labels, dashboard, visitors, visits, hosts, reception, analytics, settings, notifications, and kiosk stay as they are.
- Rack Centre labels, grouped navigation, and Rack Centre routes are not rendered.
- Existing tenants never load Rack Centre CSS.

When `RACK_CENTRE_POC` is on:

- The signed-in product uses the prototype’s navy shell, wordmark, grouped navigation, page headings, metric cards, and panels.
- Behaviour stays on Entriss services: visitors, visits, QR, check-in, check-out, reception overrides, notifications, analytics, and the persisted Odoo access requests.
- Screens the current POC does not implement stay out of the navigation. That includes batch registration, remote pre-check-in, HSE, biometrics, offline mode, and live connectors for BioStar, HID, and Kantech.

## A. Prototype screens that become new pages

These jobs do not have an Entriss page. Add a route only when that job is in scope, and only render it when the flag is on.

| Prototype screen | Proposed route | Status |
|---|---|---|
| Access requests, including the request list and the request detail with visitors and cards | `/access-requests`, `/access-requests/[requestId]` | Route exists. It still uses the Entriss table. Restyle it. Do not replace the persisted data with the prototype store. |
| Batch registration | `/access-requests/batch` or a flagged action on `/visits/new` | Not in scope until a later task. Keep it out of the nav. |
| Remote pre-check-in | Public invitation route, outside the staff shell | Not in scope. The prototype wizard runs inside the staff shell; the real flow must open from an invitation link. |
| HSE management | `/hse` | Not in scope. Do not add the nav item. |
| Integrations | `/integrations` | Not in scope. The dashboard may show Odoo sync state from `OdooSyncRun`. Do not invent BioStar, HID, or Kantech rows. |
| Audit logs as its own page | `/audit` | Later. Entriss already stores `audit_logs`. The filterable prototype table is not a page yet. |
| Settings sections with no editor | Sections inside `/dashboard/settings` | Later: HSE, notification templates, Odoo connection, identity verification. User, role, and location management stay on the current settings pages. |

Access requests are the only new pages that exist. The rest are a backlog, not the demo.

## B. Entriss pages to transform when the flag is on

Keep the route, the services, and the actions. Replace the chrome with the prototype’s layout.

| Entriss page | Prototype screen | What changes | What stays |
|---|---|---|---|
| Staff shell: sidebar, header, page container | `app-shell.tsx` | Wordmark, navy sidebar, grouped nav, breadcrumb, user block, footer. Scoped tokens, not a global theme edit. | Permission checks, mobile drawer, notifications, sign-out. |
| `/` dashboard | Overview / Command Centre | Eyebrow, welcome heading, four metric cards, recent activity, access-request panel, trend chart, quick actions. | `getDashboardData`, visit counts, trends, recent visits. Add access-request counts from the existing list API. |
| `/access-requests` and detail | Access requests | Page heading, request rows, status and window badges, visitor and card tables in the prototype panel. | Search, date filter, pagination, refresh, snapshot fields already on the page. |
| `/visitors` and the profile drawer | Visitors, Visitor profile | Directory table, initials, status labels, profile header. | Search, notes, visit history, QR and invitation actions. |
| `/kiosk` | Self check-in and Check-out station | Home tiles, heading, and colours aligned to `#0875c9` / `#122b49`. Checkout stays a mode of this kiosk, not a second app. | QR scan, booking lookup, walk-in, photo, documents, approval wait, badge print. |
| `/reception` | Reception | Onsite metric strip and directory panel. | Rescue queue, QR drawer, force check-in and check-out, live activity, manual lookup. |
| `/analytics` | Reports & analytics | Report list and panel header. | Existing charts and CSV export. |

## C. Pages that stay unchanged

These pages keep the Entriss layout even when the flag is on, until a later task names them. When the flag is off, every page in the product stays unchanged, including the ones in section B.

| Area | Why it stays |
|---|---|
| `/login`, password setup, invites, request-access | Shared Entriss entry. The prototype has no auth screens. |
| `/visits`, `/visits/new`, `/approvals` | Scheduling and host approval. The prototype folds this into access requests and does not replace the visit workflow. |
| `/hosts` | No prototype screen. |
| `/notifications` | The bell stays in the header. The inbox page stays Entriss. |
| `/dashboard/settings` and `/settings/*` | Account, organization, team, branches, and feature flags. Rack Centre sections are added later; the existing forms are not restyled in the first pass. |
| Platform admin | Out of the tenant POC. |
| Kiosk and reception behaviour | Visual skin only. Do not remove scan, badge, rescue, or override flows to match the thinner prototype. |

When the flag is on, Visits and Hosts remain reachable. They move out of the primary Rack Centre groups into a short Records group so the demo nav matches the prototype without hiding working Entriss tools.

## D. Prototype pieces to reuse as a visual spec

Copy the look into new presentational components. Do not mount the prototype components. They depend on `useDemo`, seed visitors, and a “Demonstration workspace” banner.

| Prototype piece | Source | Entriss use |
|---|---|---|
| Brand block | `.brand`, `.brand-mark`, `.brand-name` in `globals.css` | Sidebar wordmark: square **R**, `rack` + `centre`, tagline `CONNECTED POSSIBILITIES`. |
| Grouped nav | `groups` in `app-shell.tsx` | Main, Operations, Insights. Active item `#147cc5` on sidebar `#122b49`. |
| Sidebar footer | `.sidebar-bottom` | Site name and “Visitor Management System”. Use the organization name, not a hardcoded LGS1, unless the org name is that site. |
| Top bar | `.topbar`, `.crumb`, `.user-menu` | Workspace breadcrumb, search, help, notifications, avatar. Search can target visitors. Do not ship the demo banner under the top bar. |
| Page heading | `.eyebrow`, `.heading-row`, `.page-heading` | “COMMAND CENTRE / OVERVIEW” and the same pattern on other Rack Centre pages. |
| Metric card | `.metric-card` | Command Centre and reception counts. |
| Panel and panel header | `.panel`, `PanelHeader` in `shared.tsx` | Activity, requests, trends, reports. |
| Status badge | `Badge` in `shared.tsx` | Map onto Entriss `StatusBadge` colours: approved and checked-in as positive, pending as warning. |
| Initials avatar | `Avatar` | Visitor rows when no photo is stored. |
| Request summary and request row | `dashboard.tsx` | Command Centre access-request panel. The list page can use the same row. |
| Visitor table | `VisitorTable` | Column pattern only: person, company, host, location, status. Render with the visitors API. |
| Trend chart | `dashboard.tsx` chart | Keep Entriss `DashboardVisitorTrends` and restyle the panel. The prototype chart is sample data (`512` visitors). |
| Quick actions | `.quick-panel` | Add visitor, review requests, open kiosk, open reports. |
| Small metrics | `.small-metrics` | Reception onsite strip. |
| Kiosk home | `.kiosk`, `.kiosk-actions` | Tile layout for the existing kiosk choices. |
| Wizard progress | `DemoPrecheck` | Only when pre-check-in is scheduled. Do not merge it with `kiosk-step-progress`. |
| Integration row | Integrations page | Only for a real Odoo connection later. |

`components/ui/button.tsx`, `card.tsx`, and `chart.tsx` inside the prototype overlap Entriss. Keep the Entriss components.

Widgets already in `components/rack-centre/widgets.tsx` (`AccessWindowBadge`, `SyncStatusBadge`, `VisitorCountBadge`, `RequestStatusBadge`, `RequestSummaryCard`) stay. Restyle them to the prototype badge and panel. They are real components bound to persisted requests.

## E. Shared components to create

Put these under `components/rack-centre/` and render them only from flag-on branches.

| Component | Responsibility |
|---|---|
| `RackCentreFrame` | Wraps the staff shell when the flag is on. Sets `data-product="rack-centre"` so tokens apply to that tree only. |
| `RackCentreBrand` | Mark, wordmark, tagline. Replaces `PlatformLogo` in the Rack Centre sidebar. |
| `RackCentreNav` | Grouped links, active state, optional count on Access Requests. Filters with the same permission helper as today. |
| `RackCentreTopbar` | Breadcrumb from the pathname, visitor search, existing notification bell, existing user menu. |
| `RackCentrePageHeading` | Eyebrow, title, description, optional actions. |
| `RackCentreMetricCard` | Label, value, note, accent icon. |
| `RackCentrePanel` | White panel, header, optional footer action. |
| `RackCentreRequestRow` | Company, reference, visitor count, status. Links to the detail route. |

Do not create a second button, card, or data-table system. Pass Entriss `Button`, `Card`, and `DataTable` through the Rack Centre class names where a table is still the right control.

## 1. Component inventory

| Piece | Where it lives now | Flag off | Flag on |
|---|---|---|---|
| `AppShell`, `Sidebar`, `Header`, `PageContainer` | `components/layout` | Unchanged | Shell swaps in `RackCentreFrame`, brand, nav, and top bar. `PageContainer` width can follow the prototype content padding. |
| `PlatformLogo`, org branding provider | `components/branding`, `components/providers` | Unchanged | Hidden inside the Rack Centre sidebar. Org name still feeds the sidebar footer. |
| Dashboard widgets | `components/dashboard/*` | Unchanged | Command Centre composes metric, request, trend, and quick-action pieces. Old widgets are not deleted. |
| Access-request page and widgets | `components/rack-centre/access-requests`, `widgets.tsx` | Not linked | Restyled with panel, heading, and request row. |
| Visitors table and profile | `components` visitors pages | Unchanged | Later visual pass. |
| Kiosk home, header, flow frame | `components/kiosk/*` | Unchanged | Token and home-tile pass. Flow steps stay. |
| Reception command center | `components/reception/reception-command-center.tsx` | Unchanged | Metric strip and panel header. Rescue and QR stay. |
| Analytics, settings, visits, hosts, approvals | Existing pages | Unchanged | Unchanged in the first visual pass, except analytics later. |
| Prototype `AppShell`, `Dashboard`, `shared`, `demo-store` | `rackcentre/designs/prototype` | Never mounted | Never mounted. Spec only. |

## 2. Page inventory

| Route | Flag off | Flag on, first visual pass | Later |
|---|---|---|---|
| `/` | Entriss dashboard | Command Centre | — |
| `/access-requests`, `/access-requests/[requestId]` | Not in nav. Direct URL redirects home. | Restyled list and detail | — |
| `/visitors` | Entriss | Entriss until the second pass, then directory and profile chrome | Profile QR and request reference |
| `/kiosk` | Entriss kiosk | Colour and home tiles | Requirement checklist, window refusal |
| `/reception` | Entriss reception | Metric strip and panels | Card assignment |
| `/analytics` | Entriss | Unchanged | Report list, HSE and occupancy entries |
| `/visits`, `/visits/new`, `/approvals`, `/hosts`, `/notifications` | Entriss | Entriss, linked from Records | — |
| `/dashboard/settings`, `/settings/*` | Entriss | Entriss | Odoo, HSE, templates, identity sections |
| `/login` and other auth | Entriss | Entriss | — |
| Batch, pre-check-in, HSE, integrations, audit | Absent | Absent | New routes, flag-gated |

## 3. Navigation inventory

Entriss nav today (`lib/rbac/navigation.ts`) is one flat list: Dashboard, Visitors, Visits, Access Requests, Hosts, Reception, Analytics, Settings. Access Requests is in that list whenever the user has `access_request:read`. That label must leave the default list so a flag-off tenant never sees it.

Flag on, and only for items whose page exists:

| Group | Label | Route | Permission |
|---|---|---|---|
| Main | Overview | `/` | `visitor:read` |
| Main | Visitors | `/visitors` | `visitor:read` |
| Main | Access Requests | `/access-requests` | `access_request:read` |
| Operations | Self Check-In | `/kiosk` | `visit:check_in` or `visitor:read` |
| Operations | Reception | `/reception` | `visit:check_in` or `visitor:read` |
| Insights | Reports & Analytics | `/analytics` | `visitor:read` |
| Insights | Settings | `/dashboard/settings` | `visitor:read` |
| Records | Visits | `/visits` | `visitor:read` |
| Records | Hosts | `/hosts` | `user:manage` |

Omit until the page exists: Batch Registration, Pre-Check-In, HSE Management, Check-Out Station (checkout remains inside `/kiosk`), Audit Logs, Integrations.

The count pill on Access Requests uses the list total for the organization. Do not hardcode the prototype’s `6`.

`canAccessPath` must treat `/access-requests` as denied when the flag is off, using the same rule as the API. A bookmark then leaves the page instead of showing a Rack Centre error inside the Entriss shell.

## 4. Layout strategy

One staff shell, two presentations.

1. The app layout reads `RACK_CENTRE_POC` once on the server with `isFeatureEnabledForOrg` and passes a boolean into `AppShell`. There is no client feature-flag hook today. Do not let each page fetch the flag on its own.
2. Flag off renders the current `Sidebar` and `Header`.
3. Flag on renders `RackCentreFrame` around the same `main` and `RoutePermissionGuard`. Children stay the existing pages.
4. Rack Centre CSS variables are scoped:

```css
[data-product="rack-centre"] {
  --rc-sidebar: #122b49;
  --rc-sidebar-active: #147cc5;
  --rc-accent: #0875c9;
  --rc-canvas: #f5f7fa;
  --rc-ink: #1b2b42;
  --rc-muted: #8290a0;
  --rc-line: #e7ebf0;
}
```

Set them on the frame, not on `:root` in `app/globals.css`. Entriss `--sidebar-bg` and `--brand-primary` stay for every other tenant.

5. The kiosk layout is outside `AppShell`. Its layout reads the same flag and sets `data-product="rack-centre"` on the kiosk root. Reception stays inside the staff frame, so it inherits the frame tokens.
6. Page content switches with a single branch: flag on renders the Rack Centre page component; flag off renders the current component. Do not restyle the current dashboard by editing `dashboard-content.tsx` in place. Add `RackCentreCommandCentre` and choose it in `app/(app)/page.tsx`.
7. Empty states stay honest. Command Centre and Access Requests show zeros and “No access requests yet” until an import exists. Do not fill the demo with prototype visitors.

## 5. Branding strategy

Rack Centre branding is a product skin, not an organization colour override.

| Token | Prototype value | Use |
|---|---|---|
| Sidebar | `#122b49` | Rack Centre frame only |
| Active nav | `#147cc5` | Current item |
| Primary action | `#0875c9` / `#0876c9` | Buttons and links inside the frame |
| Canvas | `#f5f7fa` | Main background |
| Ink | `#1b2b42` | Headings |
| Card | `#ffffff`, border `#e7ebf0`, radius 8px | Panels and metrics |
| Wordmark | White `rack`, `#73c3ee` `centre`, 7px tracked tagline | Sidebar brand |
| Mark | 32px `#0b80ce` square, white **R** | Sidebar brand |

The Entriss mark and the purple sidebar remain the default brand. Organization logo upload, if present, does not replace the Rack Centre wordmark while the POC flag is on. The organization name is the sidebar footer (“Visitor Management System” underneath).

Copy for the first screen:

- Eyebrow: `COMMAND CENTRE / OVERVIEW`
- Title: `Welcome to your workspace`
- Description: approved access requests and visitor activity for this site
- Footer: `Rack Centre` and `Visitor Management System`

Remove every prototype string that says demo, sample, session, or illustrative.

## 6. Feature-flag strategy

`RACK_CENTRE_POC` already defaults to false in `lib/settings/feature-flags.ts`. `assertRackCentreEnabled` already guards the access-request API. Extend that gate to the UI. Do not add a second flag for branding.

| Layer | Flag off | Flag on |
|---|---|---|
| Settings | Toggle stays on Feature flags. Description can say the module includes the Rack Centre workspace, not only access requests. | Same toggle. |
| Server layout | Pass `false`. | Pass `true` from `isFeatureEnabledForOrg`. |
| Navigation source | `APP_NAV_ITEMS` without Access Requests. | `RACK_CENTRE_NAV_ITEMS`, then `filterNavItemsForPermissions`. |
| Route guard | `/access-requests` redirects to `/`. | Allowed when the user has `access_request:read`. |
| API | Unchanged 403 from `assertRackCentreEnabled`. | Unchanged. |
| CSS | No Rack Centre attribute. | `data-product="rack-centre"` on the staff frame and, separately, the kiosk root. |
| Future routes | `notFound()` or redirect. | Render the page. |

A user who turns the flag off must get the Entriss shell on the next load, including an owner who still has `access_request:read`. Permissions do not imply the skin. The flag does.

Do not key the skin off organization name, slug, or a hostname. Entriss Demo is the current POC tenant only because the flag was enabled there.

## Recommendation

Transform the Command Centre at `/` first, and ship the Rack Centre shell in that same change.

That is the screen a demo opens after sign-in. The prototype’s identity is the navy wordmark, the grouped nav, and the overview metrics. Restyling Access Requests, visitors, or the kiosk first leaves the landing view as the Entriss dashboard inside the purple sidebar, so the product still reads as Entriss.

The first slice is only:

1. Flag-gated frame, brand, grouped nav, and top bar.
2. `RackCentreCommandCentre` on `/` when the flag is on, using live visit counts and the access-request list.
3. Access Requests removed from the default nav and blocked when the flag is off.

The second slice, immediately after that screen is believable, is the access-request list and detail. Those pages already have real data and are the POC’s own workflow. Kiosk and reception skins come after the staff landing view.

Do not open the demo on batch registration, pre-check-in, HSE, or an integrations wall. Those screens are still prototype-only, and showing them would promise workflows this POC does not run.

## Implemented shell and Command Centre

`RACK_CENTRE_POC` is read once per request in `lib/rack-centre/flag.ts` and passed into the staff shell. When the flag is off, `AppShell` still renders the existing Entriss sidebar, header, and `/` dashboard. When it is on, the shell and `/` switch.

### Shell

| Component | Role |
|---|---|
| `components/rack-centre/shell/rack-centre-frame.tsx` | Navy canvas, mobile drawer, route guard, footer. Sets `data-product="rack-centre"`. |
| `components/rack-centre/shell/rack-centre-sidebar.tsx` | Wordmark, grouped navigation, site name. |
| `components/rack-centre/shell/rack-centre-topbar.tsx` | Workspace breadcrumb, notifications, signed-in user. |
| `lib/rack-centre/navigation.ts` | Menu catalog and `visibleRackCentreNav`. |

The menu lists Main, Operations, Insights, and Administration. Items whose pages do not exist stay in the catalog with `implemented: false` and are not rendered: Batch Registration, HSE, Check-Out, Audit Log, and Integrations. Visible links are Overview, Visitors, Visits, Access Requests, Self Check-In, Reception, Reports, and Settings, still filtered by the existing permissions.

The default Entriss navigation is unchanged when the flag is off, including the Access Requests item for users who have that permission.

### Command Centre

`app/(app)/page.tsx` renders `CommandCentre` only when the flag is on.

| Component | Role |
|---|---|
| `components/rack-centre/dashboard/command-centre.tsx` | Page composition. |
| `components/rack-centre/dashboard/kpi-cards.tsx` | Active access requests, visitors onsite, pending pre-check-in, pending check-outs. |
| `components/rack-centre/dashboard/access-requests-widget.tsx` | Latest requests with window, visitor count, and status. |
| `components/rack-centre/dashboard/operations-widget.tsx` | Reception queue, check-in activity, Odoo sync status. |
| `components/rack-centre/dashboard/quick-actions.tsx` | Access requests, reception, kiosk, reports. |
| `lib/rack-centre/command-centre-data.ts` | Reads visit statistics, access requests, the reception dashboard, and Odoo sync runs. |

Live figures come from `getDashboardData`, `getCommandCentreAccessRequests`, `getReceptionDashboard`, and `listOdooSyncRuns`. Active access requests are imported requests whose window has not ended. Visitors onsite are current check-ins. Pending check-outs are reception’s overdue on-site count. Pending pre-check-in has no data model and shows “Not tracked yet”. An empty Odoo history shows “No Odoo sync has run.” Missing permission or a failed section shows that section as unavailable rather than a zero.
