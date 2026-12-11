# Rack Centre premium experience review

Date: 11 December 2026

Reviewed while signed in as the Rack Centre owner, at a 1440px desktop width: Command Centre, Access Requests and one request, a visitor profile, a visit, Reception, Self Check-In through Find a visit, HSE, Reports, Settings, and Integrations. Page width matched the content area on every screen. This review does not change workflows, routes, or behaviour.

The comparison set is Verkada Command, Envoy Visitors, Proxyclick, Honeywell Forge Visitor Management, Cisco Spaces visitor analytics, BioStar 2, Microsoft Defender, and Azure Portal. The useful pattern across them is a quiet operational surface: one page title, a small set of figures, status that can be read at a glance, and detail that stays in the same visual system. None of them look like a marketing site, and none of them drop a second product’s forms into the page.

## Verdict

| Screen | Reading | What a stakeholder sees |
|---|---|---|
| Command Centre | Needs refinement | A real operations overview. Type is small, and the action row repeats the sidebar. |
| Access Requests | Needs refinement | A usable register. Rows are clear. Filters, status chips, and empty locations still look like a compact admin table. |
| Visitor profile | Needs refinement | The closest profile to Envoy or Proxyclick. It is still a drawer, and the readiness cards use the same type as numeric KPIs. |
| Visit detail | Unfinished | The journey rail is the right idea. The block under it repeats the person and switches back to Entriss buttons and summary cards. |
| Reception | Unfinished | The floor counts and desk actions are right. Empty queues and the rows under them still use the older console. |
| Self Check-In | Unfinished | The welcome stage is the most executive screen in the product. The next step drops into a plain form. |
| HSE | Needs refinement | Counts and the register are honest and readable. The register is still a plain table under a form row. |
| Reports | Still Entriss | The catalog is Rack Centre. The report itself is the existing analytics dashboard, charts, and filters. |
| Settings | Still Entriss | The section list is Rack Centre. Account, organization, people, and locations are the existing forms inside a panel. |
| Integrations | Unfinished | The right home for Odoo. Simulated, Live, and “No import has been started” read as a developer console. |

Three screens can be shown as they are if the conversation stays on the operation: Command Centre, Access Requests, and HSE. Self Check-In can open a demo if the walk stops on the welcome stage. Visit detail, Reception, Reports, Settings, and Integrations need a visual pass before an executive audience.

## Reference standard

Applied to Rack Centre, those products share eight habits:

1. The page title is the only large type. Section titles are clearly smaller. Meta text is readable on a projector, which means about 13px, not 9–10px.
2. Status is a system. The same green, amber, and neutral mean the same thing on a request, a visit, an induction, and a sync event.
3. A zero is designed. “No one is on site” is a state of the floor, not a missing component.
4. Identity is a person. Name, company, and state sit together once. Later sections add facts, they do not reintroduce the person.
5. Color is scarce. Navy and one blue carry the brand. Green and amber are reserved for state. Purple and mixed pastel icon tiles do not appear.
6. A gradient, when used, is a surface for a visitor-facing moment. Staff tools stay flat.
7. Motion is short and tied to state: a row highlights, a stage fills, a panel swaps. Nothing bounces.
8. Empty, loading, and error use the same panel, the same type, and a next step that already exists.

Effort in this document means visual work only.

| Size | Time | Typical change |
|---|---|---|
| Small | Half a day to one day | Type, spacing, color, copy, empty-state layout |
| Medium | Two to four days | One screen’s presentational layout, reusing current data and actions |
| Large | About a week | The same treatment applied across several screens |

## System

The staff shell already has the Rack Centre mark, the navy sidebar, and the canvas. The gap is that the type, cards, and status were sized for a dense prototype and then stretched across pages that also still mount Entriss components.

### 1. Layout hierarchy

Page titles, section titles, and meta text sit too close in size. A page heading is 25px. A section title is 13px. A table subtitle is 10px. A table header is 9px. On a projector the heading wins and everything under it collapses into one grey band.

**Set three sizes and use them on every staff screen.** Page title 32px, section title 16px, supporting text 13px. Keep eyebrows, but stop setting them at 9px.

- Why: Defender and Azure stay scannable because the title, the section, and the meta text are obviously different. Rack Centre’s current scale makes a request row and a filter label the same visual weight.
- Expected improvement: A stakeholder can name the page and the section without leaning in. The register and the profile stop looking like a scaled-down admin tool.
- Effort: Small for the shared CSS. Medium once visit detail, reports, and settings stop using their own heading components.

### 2. Spacing system

Gaps in the shell are 8, 9, 10, 12, 14, 15, 16, 18, 20, 22, 23, and 28 pixels. Cards, filters, and page headings do not share an edge.

**Lock staff spacing to 8, 16, 24, and 32.** Page sections 24. Inside a card 16. Between a label and its value 8. Related cards in a row 16.

- Why: Verkada and Azure feel finished because columns share a top edge and a rhythm. Mixed gaps are why HSE, the profile, and Integrations look individually tuned.
- Expected improvement: Metrics, filters, and the register line up as one composition instead of stacked blocks.
- Effort: Medium. One pass through the Rack Centre stylesheet, then a check at 1440px and 390px.

### 3. Card design

The shared panel is white, 8px radius, a 1px line, and a very light shadow. That is a sound staff card. Entriss cards still appear inside Reports, Settings, visit summary tiles, and some reception rows. Those cards have a different radius, padding, and title size.

**Use the Rack Centre panel for every staff surface, including the report body and the settings form.** Do not invent a second card.

- Why: Two card systems in one product is the fastest way a demo reads as “Entriss with a new sidebar.”
- Expected improvement: Reports and Settings sit in the same frame as Access Requests and HSE.
- Effort: Medium per screen. Reports and Settings are the large part of this, because their inner components bring their own cards.

### 4. Typography scale

Buttons are 11px. Badges are 9px. Metric footnotes are 10px. The self check-in welcome is 40px, which is correct for a visitor, and then the next step returns to 14px. There is no intermediate size for a person’s name on a staff page. The profile name is 20px and the visit name is 22px.

**Staff scale: 32 / 20 / 16 / 13.** 20px is reserved for a person’s name. 13px is the smallest text that carries a fact. 11px and 9px leave the staff UI.

- Why: Envoy and Proxyclick make the visitor’s name the second most important type on the page. Rack Centre currently gives that role to a 9px badge.
- Expected improvement: Names, request references, and status can be read from the back of a meeting room.
- Effort: Small in the stylesheet. Medium where Entriss `Button` and `StatusBadge` still set their own size.

### 5. Visual rhythm

Command Centre, HSE, and Reception repeat the same metric row, then a panel, then another panel. That is the right rhythm. Access Requests breaks it: the filters sit in the panel header and the rows start immediately, with no gap that separates “find” from “results.” Visit detail breaks it again by placing a journey, a tab bar, and a second identity card in one scroll.

**Give every staff page the same vertical sequence: title, optional figures, then one working panel.** Tabs, when they exist, sit inside that panel.

- Why: Azure and Defender never make the reader relearn the page. A repeating sequence is what makes a ten-minute demo feel like one product.
- Expected improvement: Moving from HSE to Reception to Access Requests feels like one floor system.
- Effort: Small on Access Requests and HSE. Medium on visit detail, because the second identity block has to be visually retired without removing the actions.

### 6. Empty states

Empty copy is a 12px grey line inside the panel: “No import has been started,” “No pending approvals,” “No induction records match these filters.” A zero metric and an empty queue do not explain each other. Integrations says no import has been started while two outbound events are on the same page.

**One empty pattern: a short title, one sentence, and no new action.** The sentence must match the numbers above it. On Reception, “No one is waiting” belongs under a zero. On Integrations, import history and outbound events need separate empty sentences.

- Why: Honeywell and BioStar treat an empty queue as an operational fact. A grey line reads as a missing feature, which is the wrong message in a stakeholder demo.
- Expected improvement: A quiet floor looks intentional. A stakeholder does not ask whether the screen failed to load.
- Effort: Small. Copy and a shared empty block. No new buttons.

### 7. Responsiveness

At 1440px the content fits. Below about 980px, request rows, the journey, HSE filters, and the report catalog collapse to two columns and then one. That stacking works. What does not work is type that was already 9–11px, and a visitor profile that becomes a full-screen drawer whose header is only a Close control.

**Keep the current breakpoints.** Raise the collapsed type with the scale in section 4. On a phone, the profile and the visit should keep the person’s name in the sticky header.

- Why: The layout already avoids horizontal scrolling. The remaining risk is that a phone demo, or a narrow window on a laptop, loses the name and the status.
- Expected improvement: The same screens survive a 390px check without a new layout.
- Effort: Small, after the type scale exists.

### 8. Information density

Access Requests is the right density for a register: reference, company, host, date, location, visitor count, status. The profile and the visit are too sparse in the hero and too repetitive underneath. Reports is the opposite: the catalog is calm, and the chart panel is a full analytics tool with period, branch, and host controls.

**Staff lists stay dense. A person page leads with five facts, then sections.** Do not add fields. On Reports, visually quiet the filter row so it does not outrank the chart.

- Why: Defender is dense on purpose in a queue and calm on a case. Rack Centre currently inverts that on the visit.
- Expected improvement: A request stays scannable. A visit reads as one person’s progress, not a second directory.
- Effort: Small on the request row. Medium on the visit, profile, and report filter row.

### 9. Interaction polish

Primary and outline buttons are consistent in the shell. Several screens still mix them with the older button: visit actions, reception refresh, report filters, and settings password fields. Focus is a blue ring, which is good. Rows highlight, which is good. There is no pressed state that matches the navy sidebar, and the visit drawer opens without the page underneath settling.

**One button height, 36px, on staff pages.** Primary blue for the single next step. Outline for everything else. Destructive and override actions keep the amber treatment they already have, at the same height.

- Why: Mixed button heights are the detail people notice after the brand is right. Envoy and Azure are strict about this and feel finished because of it.
- Expected improvement: Check in, Refresh, Run sync, and Change password look like the same product.
- Effort: Medium. The shell buttons are already close. The work is the Entriss buttons that remain inside visit, reception, reports, and settings.

### 10. Animation

Hover is an instant background change. Panels appear at full opacity. The journey stages are static circles. Nothing in the current UI needs a long animation.

**Add three motions, each under 200ms, with no bounce.** A row or card eases its background. The active report and settings section cross-fades its panel. A journey stage fills when its state is current.

- Why: Command-style products use motion to show that state changed. Decorative motion would fight the operational tone.
- Expected improvement: Switching Host load, opening a request, and reading a visit stage feel responsive rather than swapped.
- Effort: Small for row and section fades. Small again for the journey fill, because the stages already have done, current, and waiting styles.

### 11. Color

The brand colors are already right: sidebar `#122b49`, action blue `#0875c9`, canvas `#f5f7fa`, ink `#1b2b42`. Status green and amber exist on badges. A purple metric icon remains in the stylesheet and is not part of the floor. Entriss charts in Reports bring their own series colors.

**Reserve blue for action and selection, green for clear or current, amber for waiting or due, red for blocked or failed.** Remove unused purple, orange, and teal icon fills from staff screens. Charts use the same blue and a neutral grey.

- Why: BioStar and Defender are trusted because color means state. Extra hues read as decoration.
- Expected improvement: “Approved,” “On site,” and “Completed” look related. A failed outbound event looks related to a blocked visit stage.
- Effort: Small for badges and metric icons. Medium for the report charts, which own their palette today.

### 12. Gradient

The only gradient is the self check-in welcome, from `#122b49` to `#0e4f86`. That is the correct use: a visitor-facing moment. Staff pages are flat, which should stay.

**Keep the gradient on the welcome stage only.** Do not put it behind Command Centre, Reception, or a metric.

- Why: A gradient on a staff tool starts to look like a consumer dashboard. Honeywell and Azure stay flat so that status color remains visible.
- Expected improvement: The kiosk still feels like Rack Centre’s front door. The staff product stays a control surface.
- Effort: Small, and only if a later pass is tempted to reuse the welcome background elsewhere. No change is required to keep the current split.

### 13. Status visualization

Status is a 9px chip, sometimes a word inside a metric, sometimes an Entriss badge, sometimes a green circle on the journey. “approved” is lowercase on a request and “Approved” is title case on a visitor. The journey’s five stages are the strongest status visual in the product and they are not reused.

**One status chip: 13px, title case, a 6px dot, and the same four tones everywhere.** Use the journey stages only on a visit. Use the chip on requests, visitors, inductions, and sync events.

- Why: A stakeholder should learn the colors once. Today they learn a chip, a metric word, and a stage rail separately.
- Expected improvement: Approved, On site, Completed, and Failed can be compared across screens without reading the label twice.
- Effort: Medium. The chip is small. Replacing the visit’s Entriss badge and aligning the words is the rest.

### 14. Premium enterprise patterns worth taking

These are presentation patterns, not new capabilities.

| Pattern | Where it already fits | Why it belongs |
|---|---|---|
| One identity header | Profile and visit | Envoy and Proxyclick show the person once, then the work. |
| Stage rail for a single case | Visit | Defender uses a path for an incident. The visit already has the stages. |
| Queue plus counts | Reception and HSE | Verkada and Honeywell put the count and the queue in one frame. |
| Catalog and document | Reports and Settings | Azure uses a contents list and one document. Both screens already have the list. |
| Connector health, separate from the business list | Integrations | Defender’s connector page is not mixed into the incident queue. The move is already done. The page still looks like a log. |

**Do not add a second navigation, a dark staff theme, or a marketing hero on staff pages.**

- Why: Those moves would imitate the reference products on the surface and weaken the operational focus.
- Expected improvement: The demo stays a visitor operation, presented with the same discipline as those products.
- Effort: None, if this stays a constraint.

## Screens

### Command Centre

The page opens on “What requires attention right now,” four figures, a seven-day trend, recent requests, activity, and four action cards. The structure is the right one for a command view. The action cards repeat Access Requests, Batch Registration, Reception, and Reports, which are already in the sidebar. The type of the heading and the figures is the shell’s 25px, so the page does not hold a room the way the self check-in welcome does.

**Recommendations**

1. Raise the title and the four figures onto the staff scale, and give each figure the same status color as the rest of the product.
   - Why: This is the first screen in a demo. If the numbers are small, the rest of the product inherits that scale.
   - Expected improvement: The floor’s current picture is readable before anyone opens a second page.
   - Effort: Small.

2. Restyle the four action cards as a quiet row of text links in the page header, or drop their icons so they do not compete with the figures.
   - Why: Verkada does not repeat its navigation as a second set of tiles under the metrics. The cards are useful, and they are also the loudest thing after the numbers.
   - Expected improvement: Attention stays on requests, people on site, and the week.
   - Effort: Small. The links stay. Only the weight changes.

### Access Requests

The register no longer scrolls sideways. A row carries the reference, company, host, date, location, visitor count, and status, and it opens the request. The request page is a summary, then one card per visitor, with Open visit, Profile, and the invitation actions. That is the right operational shape.

The filters wrap under the title in a way that makes the panel header taller than the first row. Status reads “approved” in a 9px chip. Location is often an em dash, so a column of dashes becomes a visual hole. The visitor card is strong. The import block on the side is quiet enough.

**Recommendations**

1. Put the filters on one line under the title, with the same 16px padding as HSE, and make the status chip the shared 13px chip.
   - Why: The register is the product’s main list. It should be the reference for every other list.
   - Expected improvement: Finding a request and reading its state takes one glance.
   - Effort: Small.

2. When location is missing, leave the cell blank rather than drawing an em dash in the same weight as a real site code.
   - Why: A column of dashes looks like broken data. A blank looks like the source record had no site code, which is the truth.
   - Expected improvement: Rows with a real location stand out. Rows without one stay calm.
   - Effort: Small.

### Visitor profile

The profile has a name, company, presence, email, phone, three readiness cards, pre-check-in, and induction history, plus Visit history. That is a credible visitor record. The readiness cards reuse the numeric metric style for the words “Away” and “Not started,” so the type looks oversized and the cards look like a second dashboard. The name is in the hero and not in the drawer chrome, so a long profile scrolls the name away. Email with no value is an em dash beside a real phone number.

**Recommendations**

1. Set the person’s name at 20px in a sticky drawer header, and turn the three readiness cards into a single row of status chips with one line of detail under each.
   - Why: Envoy keeps the person fixed and the status small. A metric card is for a count. “Not started” is a status.
   - Expected improvement: The profile reads as a record, not as a mini Command Centre.
   - Effort: Medium. Same data, different presentation.

2. Use the shared empty sentence inside Pre-check-in and Safety induction when there is no record, and hide a fact line when the value is empty.
   - Why: An em dash next to a real phone number makes the record look incomplete even when the source simply has no email.
   - Expected improvement: A thin record looks deliberate.
   - Effort: Small.

### Visit detail

The journey is the best staff pattern in the product: Scheduled, Cleared, Arrived, On site, Departed, with done, current, and waiting states. Under it, the page returns to Journey, Arrival, Activity, and Record, and the Journey section introduces the same person again, plus four summary tiles and the older buttons.

For Adeyemi Tugbobo the rail correctly showed Scheduled and Cleared done, with Arrived current, on an approved visit that is not yet checked in. The information is right. The presentation tells it twice.

**Recommendations**

1. Keep the journey as the only identity header. Move Check in, Force check-in, Generate QR, and Print badge into that header, using the shared button sizes. Let the sections below show only the facts for that stage.
   - Why: Defender does not reprint the incident title under the path. The repeated name is what makes this screen feel unfinished.
   - Expected improvement: One person, one path, one set of actions. The demo line is “here is where this visit is.”
   - Effort: Medium. No action is removed. The second header and the four tiles stop leading the page.

2. Color the current stage with the same blue as the selected nav item, done with the shared green, and blocked with the shared red.
   - Why: The rail already encodes state. Its colors should match the chips everywhere else.
   - Expected improvement: The visit path and a request badge explain each other.
   - Effort: Small.

### Reception

The floor language is right: Scan QR, New walk-in, Search, Pending approvals, then Floor, Search, Operations, and Activity. The six counts match the queues. On this pass every count was zero and each queue said so in a single grey line. Refresh and Auto on still use the older small buttons. Recent visitors sits under the queues in the previous panel style.

**Recommendations**

1. Place the six counts in the page header, using the shared metric card, and make each empty queue a designed empty state inside the same panel.
   - Why: Honeywell’s reception view is a count and a queue, not a count and then a separate empty component. A grey sentence under a zero looks like the queue failed.
   - Expected improvement: A quiet day looks like a quiet day. A stakeholder can trust the zeros.
   - Effort: Medium. The data and the desk actions stay.

2. Put Refresh and Auto on the shared outline button, and give Recent visitors the same panel header as Awaiting approval.
   - Why: Those two controls are the tell that this screen was an Entriss console with a new title.
   - Expected improvement: The floor looks like one surface from the desk bar to the last panel.
   - Effort: Small.

### Self Check-In

The welcome stage is executive-ready: navy, the Rack Centre line, a 40px welcome, and three choices — Scan invitation, Find a visit, and Walk-in. Continue opens Find my booking in a white panel with a second heading, “Look up your visit,” and the existing search form. The gradient, the type, and the tile layout stop at the welcome.

**Recommendations**

1. Carry the welcome’s type and the navy header into Find a visit, Scan, and Walk-in. Keep the form on a white panel. Keep Back to welcome.
   - Why: The drop from the stage to the form is the unfinished moment. Proxyclick’s kiosk does not change products between the attract screen and the lookup.
   - Expected improvement: A visitor path feels like one kiosk. The staff shell around it can stay.
   - Effort: Medium. The steps and fields stay. The frame changes.

2. Do not extend the gradient to staff pages.
   - Why: The gradient works because it is rare.
   - Expected improvement: The kiosk remains the visitor moment. Command Centre remains a staff tool.
   - Effort: None.

### HSE

Safety inductions has four figures with plain-language footnotes, then a filter row, then the register. On this pass the figures were 0, 2, 0, and 0, and the register showed two completed inductions with a completion time, an expiry a year out, version 1, and source Pre-check-in. The hierarchy is the closest of the operational pages to the Command Centre. The register is still a wrapped table, and the filter labels sit at the small field size.

**Recommendations**

1. Match the filter row’s type and padding to the Access Requests filter row, and use the shared status chip for Completed, Expired, and In progress.
   - Why: HSE and Access Requests are both registers. They should be obviously the same object.
   - Expected improvement: Induction status is comparable to visit status without a new legend.
   - Effort: Small.

2. Give the register the same row padding as a request row, and keep the table from shrinking type to fit seven columns.
   - Why: A wrapped 11px cell is how the register still feels like a generic table painted into the shell.
   - Expected improvement: A name, a status, and an expiry are readable. Secondary columns can sit under the name on a narrow width.
   - Effort: Medium. Same columns, a more stable row.

### Reports

The catalog is the right frame: Floor activity, Host load, Site activity, Operational record, and Downloads, each with a one-line description. New and returning visitors sit above it as two figures. The document pane is the existing analytics view: period, branch, host, metric tiles, and charts that do not use the Rack Centre card or palette. Host load does switch correctly and adds a host filter.

**Recommendations**

1. Render the existing charts and tables inside the Rack Centre panel, with the catalog description as the only panel subtitle. Restyle the period and branch controls as the shared fields.
   - Why: This is the screen that most clearly still is Entriss. The catalog promises an operational report and the pane delivers a general analytics page.
   - Expected improvement: A stakeholder sees Rack Centre reporting, not a second product embedded in the shell. The numbers and the export stay.
   - Effort: Large, because four report bodies share the old cards and chart colors. No new report and no new calculation.

2. Keep new and returning visitors as the two figures above the catalog, on the shared metric card.
   - Why: They are the only Rack Centre-specific summary on the page, and they already match the HSE figures.
   - Expected improvement: The top of Reports matches the top of HSE and Reception.
   - Effort: Small.

### Settings

The contents list is clear: Account, Organization, People, Locations, Arrival requirements, and System, each with a hint. Arrival requirements correctly shows the induction rule and the identity rule on one page. The detail pane is the existing account form, including the smaller show-password controls and the existing field chrome. Arrival requirements still says that training content, scores, and site-specific courses are not available yet.

**Recommendations**

1. Put each settings document in the shared panel, with a 16px title and the shared fields. Align the password action with the outline button.
   - Why: Azure’s settings pages feel expensive because the form is the same component as the rest of the portal. Here the list is Rack Centre and the form is not.
   - Expected improvement: Changing a password or a site rule looks like part of the same product as editing nothing on the floor.
   - Effort: Large across Account, Organization, People, and Locations, because those forms are shared with the non-Rack Centre product and must be skinned only when the Rack Centre flag is on. Medium if the pass is limited to field spacing and the page title.

2. Remove the sentence about training content and scores from the induction rule, and keep the rule itself: the course, the version, the validity, and the checkbox.
   - Why: That sentence tells a stakeholder the screen is a placeholder. The control on the page is real.
   - Expected improvement: Arrival requirements can be shown without an apology.
   - Effort: Small.

### Integrations

Import, sync history, and outbound mode are on the right page. Run sync is a clear primary action. The outbound summary has real figures. The event list includes a precise failure reason. Two things make it feel unfinished: “No import has been started” beside a last outbound time, and Simulated / Live / Retry pending presented as equal toolbar buttons.

**Recommendations**

1. Split the page into two panels with the shared headers: Import, and Outbound. Give each its own empty sentence. Show last success and last failure as status chips, not only as table cells.
   - Why: A connector page in Defender separates “we have not pulled” from “we have not pushed.” The current page lets those facts collide.
   - Expected improvement: A stakeholder can say whether Rack Centre has received approved requests and whether it has recorded a visit movement, without reading a log line.
   - Effort: Medium. Same records, clearer grouping.

2. Keep Simulated and Live, and style the inactive one as an outline button so the current mode is obvious. Leave Retry pending on the outbound panel only.
   - Why: The control is legitimate. Three equal buttons look like a debug toolbar.
   - Expected improvement: The current mode is visible before anyone reads the helper text.
   - Effort: Small.

## What to tighten before a stakeholder demo

Show Command Centre, an access request, a profile, HSE, and the self check-in welcome with the product as it is. Hold Visit detail, the self check-in steps, Reports, Settings, and Integrations until the visual pass below, or be ready to explain that those panes still use the previous components.

| Order | Work | Effort | Demo effect |
|---|---|---|---|
| 1 | Staff type scale, 8/16/24/32 spacing, shared status chip | Medium | Every screen gets quieter and more readable at once. |
| 2 | Visit detail: one header, actions in that header, stages in the shared colors | Medium | The visit becomes the story of the demo. |
| 3 | Self Check-In steps inherit the welcome type and header | Medium | The kiosk no longer changes products after the first tap. |
| 4 | Reports and Settings documents use the Rack Centre panel | Large | The two screens that still feel like Entriss join the shell. |
| 5 | Reception and Integrations empty states, and the Integrations split | Medium | Zeros and connector health look intentional. |
| 6 | 200ms row, panel, and stage motion | Small | The last layer of finish, after the layout is stable. |

No item in that list adds a workflow, moves a screen, or introduces a visitor-facing capability that is not already on the page.
