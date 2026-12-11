# Final usability pass

Date: 11 December 2026

Visual pass only. Workflows, business rules, and the data each action saves are unchanged. Checked signed in as the Rack Centre owner at a 1440×900 desktop width.

## Changes completed

**Audit visitor names.** The three older rows that name a request and have no in-workspace visitor stay blank. See `Audit-Log-Backfill-Review.md`. No backfill was written.

**Access requests.** The request reference is 13px. The company under it is 12px. Host, visit date, location, and visitor count are icon and value, with no repeated labels. A blank location is omitted on that row. At 1440px a row is 61px tall and the page does not scroll sideways.

**Tables.** Access requests, the audit register, the HSE register, Integrations history, and the report tables share the Rack Centre table: 13px text, 8px 12px cell padding, 12px status chips with 2px 8px padding. HSE and audit rows measure 52px. Audit detail text clamps at two lines (tallest detail cell 35px). None of these pages scroll sideways at 1440px.

**Visitor profile.** The hero is the avatar, name, company, presence, and Visit history. Measured height is 102px. Phone and profile status sit in the Contact panel beneath it, still on screen (contact starts at 202px in a 900px window).

**Visit detail.** The journey header keeps the visitor name, company, site, date, approval chip, actions, and the five stages. The extra “Visit journey” label is gone on Rack Centre. Heading is 20px. The whole header, including the stages, measures 133px. Padding, rail margin, and the gap between stages are tighter than the previous header stack, which also carried that label. The Entriss visit screen still shows the label.

**Integrations.** The import empty state is 85px inside a 235px panel. Last outbound, outbound events, success, failed, and pending sit on one line and share a top edge. The repeated “Recorded …” line under the timestamp is gone.

**People.** Edit role, Disable, Reset password, and Remove sit in an Actions menu. The row stays 57px with the menu open. The Entriss team table still shows the buttons in a row.

**Arrival.** Settings shows Visitor arrival policy with two switches: Identity verification required, and HSE required. Induction validity stays the existing course fact: site safety induction, version 1, 365 days. Saving still updates the same organization settings.

**Headers.** Page titles are the page identity. The “Visitor management / …” line is gone from staff screens, the access request detail, and remote pre-check-in. The workspace banner is gone. The sidebar and the page title already say Rack Centre.

**Detail views.** Visitor, visit, audit, and access request headers use the same 20px title, 13px supporting line, and the shared status chip. HSE has no separate detail screen; the induction register uses the same table and chip.

**Reception.** Awaiting approval takes an amber rail when someone is waiting. Overdue departures take a red rail when someone is past their leave time. The matching metric cards pick up the same tone only when the count is above zero. An empty floor stays quiet. Queues, arrivals, departures, and approvals are the same operations as before.

## Screens improved

- Access requests register and access request detail
- Audit log register
- Visitor profile
- Visit detail
- HSE register
- Integrations
- People in Settings
- Arrival requirements in Settings
- Reports, including Audit Activity
- Reception
- Remote pre-check-in heading
- Staff page headings across the Rack Centre shell

## Left unchanged

- How a request is approved, how a visitor is added, how check-in and check-out work, and how HSE and identity are completed
- The three audit visitor cells that cannot be resolved safely
- Induction validity as a displayed course fact, not a new setting
- A blank location on the access request detail, which still shows an em dash in the fact list
- Entriss when the Rack Centre flag is off, including the team action buttons and the visit journey label
- The visit Arrival section, which still offers Generate QR and Print badge beside the copies in the journey header

## Deployment blockers

- Restart the app process before relying on the visit-detail database pool. The running dev server was started before that pool change, so it still holds the previous connections until restart. A fresh production start picks up the pool.
- This workspace has no HSE Manager role. An HSE completion notice goes to the active Security member until that role exists.
- Invitation resent and the two visitor-added rows will ship with an empty visitor name. Filling them in would invent an association.
- `npx tsc --noEmit` still reports earlier errors in HSE settings nullability, invitation email, and the Rack Centre flag type in a tenant test. This pass did not add those.
