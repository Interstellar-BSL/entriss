# Rack Centre UX journey refinement

Recounted against the Rack Centre organization on 12 December 2026. Viewport checks used browser emulation, not a physical phone. No invitation was sent, so email delivery was not confirmed with a provider.

## 1. Issues identified

- Command Centre and the registers used different ideas of “active,” and the access-request register listed newest imports first, so expired requests buried the open ones.
- Request, visitor, and visit details stacked every section on one page. Selecting a section did not bring its content up.
- The visitor profile header was sticky and could cover the page while scrolling.
- The visit progress rail used a five-column grid that collapsed into overlapping labels on a phone.
- Settings categories sat in a long list above the form on small screens, so the selected form was below the fold.
- Self Check-In wrapped the workspace in a second session provider. Navigation that depends on the session could render empty until a refresh.
- Adding or resending an invitation on the deployed app reports `No email provider configured (Graph or SMTP)`.
- Filter fields on small screens used the same class as the top-bar search, so the reference, company, and location fields were hidden below 640px.

## 2. Metric definitions

These are the Rack Centre organization only. The numbers were not adjusted to match an earlier screenshot.

| Metric | Live count | Definition |
| --- | --- | --- |
| Access requests | 1880 | `odoo_access_requests` rows for the organization. Distinct Odoo ids are also 1880, so each row is one imported request. |
| Active requests | 45 | Command Centre: the access window has not ended (`windowEnd` is empty or still in the future). This includes a request that has not started yet. None of the 45 have a future start, so the same 45 are in progress. An earlier reading of 46 was this same query before one window ended. |
| Pending pre-check-in | 91 | People on those open requests whose latest invitation is missing, or is not completed or revoked. An earlier reading of 94 was the same query. |
| Visitors | 2230 | Visitor profiles for the organization. All 2230 have a partner key, which is how the Rack Centre directory includes both imported people and people added locally. No email is shared by two profiles. |
| Visits | 3541 | Visit rows for the organization. All 3541 are linked to an access request. |

Returning visitors reuse a profile. Three locally added request links exist and are included in the visitor count. Historical requests stay in the register; they are not removed from the totals. The Entriss demo organization has its own copy of the imported data and is not included in these figures.

## 3. Root causes

- Register order was `createdAt` descending, so pagination showed the newest imports rather than the operational window.
- Command Centre “active” means the window has not ended. That rule is shared with batch registration and was left in place.
- Detail pages rendered every panel at once. Settings used a two-column library that stacked into one column under 720px, putting the category list above the form.
- `.rc-profile-hero` was `position: sticky`.
- `.journey-rail` stayed a multi-column grid down to phone widths.
- Rack Centre kiosk chrome mounted a nested `SessionProvider`, so permission-based navigation started empty.
- `deliverTransactionalEmail` uses Graph, then SMTP, then a console fallback only when `NODE_ENV` is not `production`. The exact deployed message is thrown only when neither provider is configured. The local environment has Graph configured and SMTP unset. This sprint did not read or change the deployed host’s variables.

## 4. Changes implemented

- Access requests default to active windows, then upcoming, then expired. Within active, the soonest end is first. Within upcoming, the soonest start is first. Within expired, the most recently ended is first. Filters: reference, company, window phase, location code, and date range. The open-request picker used by batch registration is unchanged.
- Access request detail uses Overview, Visitors, Access cards, and Activity. One section renders under the tab bar. Add visitor, send invitation, profile, and open visit stay on the visitor records.
- The visitor directory for an isolated Rack Centre organization is ordered by the profile’s last update, then last name. Other organizations stay alphabetical.
- Visitor profile uses a normal-flow header and Overview, Visits, Compliance, Devices, and Activity. Devices lists text actually saved on a pre-check-in draft. Fingerprint enrollment is not stored on the profile, and the compliance tab says so.
- Visits for an isolated organization order as on site, expected today, upcoming, completed, then everything else. A status filter keeps the previous order inside that status.
- Visit detail drops the duplicate Record tab. Timeline shows events that have a real timestamp: created, scheduled, approval state, QR, check-in, and check-out. It does not invent invitation, identity, or HSE events. The Access tab is the existing photo, QR, and badge panel.
- The progress rail is five columns from 721px up and a vertical list below that.
- Settings keeps the side-by-side library on desktop. Under 720px the categories are a horizontal bar and the form is directly underneath. Only implemented, authorized categories are shown. Account, Organization, and Arrival requirements are always available. People, Locations, and System appear when the user can manage them. Notifications and Integrations are not presented as settings forms.
- Self Check-In uses a kiosk bar with Rack Centre, “Self check-in,” and Back to workspace. It does not mount the staff sidebar or a second session. The Entriss kiosk remains a full-screen overlay. QR, check-in, and check-out logic were not rewritten.
- A failed invitation says the visitor was kept and that this server has no Graph or SMTP provider. Resend stays available. The existing send path still keeps the visitor, visit, and pre-check-in progress when delivery fails.
- The top-bar visitor search stays hidden under 640px. Register filters no longer use that rule.

## 5. Screens improved

Access requests, access request detail, visitors, visitor profile, visits, visit detail, settings, and self check-in.

## 6. Contextual navigation

Tab bars scroll sideways and keep the active tab on the underline. Request, visitor, and visit sections render only the selected panel. Settings content replaces the previous panel instead of being appended under the category list.

## 7. Email configuration

Set these on the deployed host. Do not put the values in the repository.

Graph, all four required:

- `GRAPH_TENANT_ID` or `AZURE_TENANT_ID`
- `GRAPH_CLIENT_ID` or `AZURE_CLIENT_ID`
- `GRAPH_CLIENT_SECRET` or `AZURE_CLIENT_SECRET`
- `GRAPH_SENDER` or `GRAPH_SENDER_EMAIL`

SMTP fallback, all three required:

- `SMTP_HOST`
- `SMTP_USER`
- `SMTP_PASS`
- `SMTP_PORT` optional, default 587
- `SMTP_FROM` optional

Local development has the Graph variables set and SMTP unset, so a successful local send is Graph accepting the message. The deployed error means that process has neither provider. This sprint did not send a message and did not confirm that a provider accepted one.

## 8. Tests performed

- `tsc --noEmit` passed.
- 36 unit tests passed: post-login path, access window, batch duplicate handling, invitation email, pre-check-in tokens and drafts, and returning visitors.
- Signed-in browser session on the local app:
  - Active window filter returned 45 requests, matching the recount.
  - Request detail opened on Overview. Visitors replaced that panel and showed the person, profile, visit, and send invitation. The overview facts were not still on the page. The visitors heading sat about 58px under the tab.
  - Settings Organization replaced the account form with the organization branding form.
  - Self Check-In showed the welcome actions and Back to workspace, and did not show Settings or the staff menu.
  - Visitor directory reported 2230 profiles.
  - Visit register at 390px led with completed visits, then earlier approved visits. No one was on site in the first rows, which matches completed-before-expired when nothing is on site or upcoming.
  - Visit detail tabs were Overview, Access, and Timeline. The rail was a column at 360px and five equal columns at 1280px.
  - The menu opened at 390px with the authorized destinations, and Escape closed it. At 1280px the menu button was hidden and the sidebar was present.
  - Page overflow was absent at 360px and 1280px on the visits register, and at 390px on the visitor directory.

## 9. Remaining blockers

- The deployed host still needs the Graph or SMTP variables above before invitation email can leave the server. Delivery was not attempted here.
- Viewports were emulated. A physical phone was not used.
- The visitor directory search covers name, email, and company. It does not yet filter by identity status, HSE status, or last visit date.
- Identity, HSE, and fingerprint for a person are on the visitor profile. The visit Access tab does not repeat them, and the timeline does not invent those events.
- Command Centre “Active Requests” remains “window has not ended.” It is 45 today. The register’s Active filter uses the same in-progress window and currently returns the same 45.
- This revision is local until it is deployed. The public app will keep the previous navigation and email behavior until then.
