# Prototype Mapping

## Purpose

Map the Rack Centre v0 prototype in `rackcentre/designs/prototype` onto the Entriss application, and recommend how to integrate the screens. This document is an analysis. It does not change Entriss or the prototype.

The prototype is a single page (`app/page.tsx`) that switches views in memory. Data lives in `demo-store.tsx` and resets on refresh. The navigation calls the screens in `visitor-workflows.tsx` for pre-check-in, self check-in, checkout, and reception. Older copies of those screens inside `operational-pages.tsx` are not mounted.

## A. Screens that can use existing Entriss behaviour

These screens match jobs Entriss already performs. The prototype supplies layout, labels, and Rack Centre wording. The live data and actions should stay on the current Entriss services.

| Prototype screen | Entriss behaviour to keep |
|---|---|
| Visitors | `/visitors` directory, search, and profile open. |
| Visitor profile, visit-history tab | Visitor profile, visit timeline, and notes. |
| Overview, recent activity and trend chart | Dashboard recent activity and visitor trends. |
| Self check-in, find visitor and check in | `/kiosk` booking lookup and check-in, including the signed QR flow. |
| Check-out station | Kiosk checkout confirmation and reception checkout. |
| Reception, onsite counts | `/reception` live onsite list and branch activity. |
| Reports: visitors by company, by host, by location, visit status | `/analytics` breakdowns and CSV export. |
| Settings: user management, location management | `/settings/users`, invites, and `/settings/branches`. |
| Audit logs, as a record of actions | `audit_logs` and visit events. The filterable table itself is not built yet; see section C. |

Invitation QR on the visitor profile should call the existing visit QR and invitation email. The prototype draws a session-only code with `QRCodeSVG` and does not send mail.

## B. Screens that are new functionality

Entriss has no page for these jobs. Nearby features are named in the mapping table so they can be copied as patterns, not as the screen to ship.

| Prototype screen | What it introduces |
|---|---|
| Access requests | Odoo-style request list, detail, approve, and a visit window (`date`, `start`, `end`). Entriss approvals are per visit. Organization requests are tenant signup. |
| Remote pre-check-in | Five-step visitor wizard: find registration, confirm phone and photo, identity and policy acknowledgements, safety induction, review. Completion sets pre-check-in, identity, policy, and HSE flags in the demo store. |
| HSE management | Induction register with status and valid-until. Check-in refuses entry when induction is missing or expired. |
| Batch registration | Add one visitor to an approved request, with a reason. Repeat email after checkout is treated as a returning visitor and keeps a valid HSE date. This screen is single-person exception entry, not a file import. |
| Integrations | Status list for Odoo SH, BioStar 2, HID Manager, Kantech, and identity verification. Every row is marked not connected. |
| Settings sections with no Entriss editor | HSE settings, notification templates, Odoo settings, identity verification settings. |
| Self check-in gates that Entriss does not enforce | Approved request, completed pre-check-in, identity, policy, photo, valid HSE, simulated fingerprint, and arrival inside the request window. Fingerprint enrollment is a button on this screen, not its own page. |
| Reception card assignment | A session-only card number for a checked-in visitor. No access-control transfer. |

## C. Entriss pages to extend

Keep these Entriss pages. Add the Rack Centre fields and actions on them. Replacing the page with the prototype would drop behaviour the prototype does not include: camera QR scan, badge print, host approval, rescue queue, force check-in, and real audit history.

| Entriss page | Prototype influence | What to add |
|---|---|---|
| `/` dashboard | Overview | Pending access-request count, pre-check-in count, and shortcuts to requests, kiosk, and reports. |
| `/visitors` and the profile drawer | Visitors and Visitor profile | Request reference, HSE status, identity status, device declaration, and the invitation QR. |
| `/kiosk` | Self check-in and Check-out station | Requirement checklist and time-window refusal before check-in. Keep scan, photo, documents, approval wait, and badge print. |
| `/reception` | Reception | HSE and pre-check-in status on arrivals, plus card assignment when that POC step is in scope. Keep rescue, overrides, and live activity. |
| `/analytics` | Reports & analytics | Report list entries for HSE compliance, occupancy, and pre-check-in completion, using the existing CSV export. |
| `/analytics` audit panel | Audit logs | A filterable action log (action, subject, time, module, reason) over `audit_logs`. |
| `/settings/users`, `/settings/branches`, `/dashboard/settings` | Settings | New sections for HSE, notification templates, Odoo, and identity verification. Keep member, invite, and branch forms. |
| `/visits/new` | Batch registration | Optional path that attaches a visitor to an approved access request and records an exception reason. The standard schedule form stays. |

Entriss pages the prototype does not cover, and that stay as they are: `/hosts`, `/visits`, `/approvals`, `/notifications`, authentication, onboarding, and the platform admin area.

## D. UI pieces worth extracting

Extract these as presentational pieces and bind them to Entriss data. Leave the prototype store, seed data, and demo notices behind.

| Piece | Source | Use on |
|---|---|---|
| Status badge | `shared.tsx` `Badge` | Visitors, requests, HSE, kiosk results. Entriss already has status styling; align the labels (`Pre-check-in`, `Checked in`, `Checked out`). |
| Initials avatar | `shared.tsx` `Avatar` | Directory and profile when no photo exists. |
| Panel header | `shared.tsx` `PanelHeader` | Dashboard and report cards. |
| Directory table | `shared.tsx` `VisitorTable` | Pattern only. Render with the Entriss visitors API and the existing table primitives. |
| Page heading | Eyebrow, title, description | Rack Centre staff pages. |
| Metric card | `dashboard.tsx` | Overview and reception counts. |
| Request row | `dashboard.tsx` | Overview and the access-request list. |
| Wizard progress | Step list and progress bar in `DemoPrecheck` | Remote pre-check-in. The kiosk already has its own step progress; do not merge the two flows. |
| Info list and summary line | Profile and reports | Profile facts and report totals. |
| Integration row | Integrations page | Integration status, fed by real connector health later. |
| App shell groups | `app-shell.tsx` | Navigation groups: Main, Operations, Insights & system. Drive visibility with the existing permission checks. |

`components/ui/button.tsx`, `card.tsx`, and `chart.tsx` in the prototype overlap Entriss UI and chart components. Use the Entriss components.

## Mapping table

| Prototype screen | Existing Entriss page | Action |
|---|---|---|
| Overview | `/` | Extend |
| Visitors | `/visitors` | Reuse |
| Visitor profile | `/visitors` profile drawer | Extend |
| Access requests | None. Closest pattern: `/approvals` | New |
| Access request detail and visit window | None | New |
| Batch registration | `/visits/new` for person and visit creation only | New |
| Remote pre-check-in | None | New |
| Self check-in | `/kiosk` | Extend |
| Reception | `/reception` | Extend |
| Check-out station | `/kiosk` checkout and reception checkout | Reuse |
| HSE management | None | New |
| Reports & analytics | `/analytics` | Extend |
| Audit logs | Audit data exists; compliance panel is on `/analytics` | Extend |
| Integrations | None | New |
| Settings, users and locations | `/settings/users`, `/settings/branches` | Reuse |
| Settings, roles | Role list API only; no editor | Extend |
| Settings, HSE, templates, Odoo, identity | None | New |

## Integration strategy

Build the POC inside the Entriss staff application and kiosk. Treat `rackcentre/designs/prototype` as the screen specification for the Rack Centre organization.

1. Restyle the Entriss shell for Rack Centre: grouped navigation, page headings, metric cards, and status badges. Point existing links at `/`, `/visitors`, `/reception`, `/kiosk`, `/analytics`, and settings.
2. Add routes only for the new screens: access requests, remote pre-check-in, HSE, batch exception entry, and integrations. Pre-check-in must be reachable from an invitation link without a staff session. The prototype currently shows that wizard inside the staff shell.
3. Extend kiosk check-in with the requirement list from `demo-store.tsx` `requirements`: approved request, pre-check-in, identity, policy, photo, valid HSE, fingerprint flag, and the request window. Keep the camera QR path as the primary scan. The prototype lookup box is the fallback, matching today's booking search.
4. Leave reception, analytics, visitors, and settings in place, and add the fields in section C. A second Next app, or a copy of the prototype components with the demo store, would split check-in from the visit record Entriss already stores.
5. Implement fingerprint, card assignment, Odoo, BioStar, HID, and Kantech behind the integration and kiosk screens after those connectors exist. The prototype only simulates them.

Suggested build order, following the screens that unblock each other: shell and visitors, access requests and visit window, pre-check-in, kiosk gates and checkout, reception card row, HSE register, reports and audit table, integrations and the extra settings sections.
