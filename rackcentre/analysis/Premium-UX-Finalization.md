# Rack Centre premium UX finalization

Date: 11 December 2026

Visual pass only. Workflows, routes, and capabilities are unchanged. Checked in the signed-in Rack Centre workspace at desktop width: Command Centre, an access request, a visit, Reception, Self Check-In through Find a visit, Reports, Settings, and Integrations.

## Visual system applied

Staff pages inside the Rack Centre shell now share one scale.

| Role | Size |
|---|---|
| Page title | 32px |
| Person or record title | 20px |
| Section title | 16px |
| Supporting text, buttons, table text, status | 13px |

Spacing on those pages uses 8, 16, 24, and 32 pixels. Page padding is 32. Related cards sit 16 apart. Stacked sections sit 24 apart.

Status is one chip: title case, a 6px dot, and four tones.

| Tone | Meaning | Examples |
|---|---|---|
| Green | Clear or current | Approved, On site, Completed |
| Amber | Waiting | Pending, In progress, Partial |
| Red | Blocked or failed | Rejected, Expired, Failed |
| Neutral | Everything else | Away, Not started, Checked out |

Motion is a 200ms linear fade on panel changes, and a 200ms color change on rows, catalog items, and journey stages. Reduced-motion turns both off. There is no bounce.

## Screens updated

**Command Centre.** The page title is 32px, section titles are 16px, and the canvas uses the 24px rhythm. Metric icons use the Rack Centre blue. The four shortcuts remain, at the section type size.

**Access Requests.** Page title, section titles, and the request reference use the scale. Status reads “Approved” in the shared chip. A missing location is left blank.

**Visitor profile.** The name stays at 20px in a sticky header. Empty email, phone, or company lines are omitted. Presence, identity, and HSE are status chips with one line of detail, not numeric metric cards.

**Visit detail.** One visible name, in the journey header, with the status chip. Check in, Force check-in, Generate QR, and Print badge sit in that header when the visit allows them, along with check-out and review approval when those already applied. The Journey section underneath is the host, site, schedule, and purpose. The photo and the second copy of the name are gone.

**Reception.** Counts and queue titles use the shared scale. Empty queues say what the zero means: no one waiting, no arrivals due, no one on site, no overdue departures. Refresh and Auto on use the shared buttons, and the current auto state is marked. Recent visitors uses the same panel.

**Self Check-In.** The welcome stage is unchanged. Scan invitation, Find a visit, and Walk-in open under the same navy header, the same 32px title, and the same Rack Centre line. The form stays on a white panel. The extra inner title is not shown.

**HSE.** Section type and the shared chip apply to the register. Completed is green, In progress is amber, Expired is red.

**Reports.** Every existing report, filter, chart, and export remains. The selected report sits in a Rack Centre panel. Titles, metric figures, and supporting text use the staff scale. Charts use Rack Centre blue (`#0875c9`). Switching reports fades in 200ms.

**Settings.** Account, Organization, People, Locations, Arrival requirements, and System stay in one list and one panel. Headings and body text use the staff scale. Switching sections fades in 200ms. Arrival requirements states the induction rule without the placeholder sentence about missing course content.

**Integrations.** Import and Outbound are separate panels. Import has Run sync, its own history, and its own empty state. Outbound keeps Simulated, Live, and Retry pending, the counts, and the event list. The active mode is the filled button and is marked pressed. An empty import no longer describes the outbound events.

## Remaining polish

These are still visual, and they were left because they sit inside shared Entriss components or would start to change behaviour.

- Self Check-In fields, after the navy header, still use the existing form controls.
- Report filters and Settings inputs still use the existing field components. The panel, type, and spacing around them are Rack Centre.
- Reception queue rows still use the existing row actions.
- The visit Arrival tab still offers Generate QR and Print badge beside the copies in the journey header.
- Sidebar group labels stay smaller than the staff body size. They are chrome, not page content.
- A request with no sync run reads “No Sync Run” because every status is title case.
- The dev overlay that mentions hydration on dates was already present and was not part of this pass.
