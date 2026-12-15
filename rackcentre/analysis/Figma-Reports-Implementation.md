# Figma Reports & Analytics Implementation

Date: 14 Dec 2026 (updated: final UX refinement)  
Scope: Chart-first analytics dashboards for all eight report tabs; real calendar date-range picker; compact location control; preserve P11 data/RBAC.

## Layout inconsistencies addressed

| Issue | Fix |
|---|---|
| Table-first tabs | Charts/visualizations primary; tables behind `View … records` disclosures |
| Inconsistent analytics feel | Shared KPIs → chart cards → optional details on every tab |
| Oversized location control | Fixed **190×38** control, label **All sites**, ellipsis truncation |
| Non-calendar date fields | Custom month grid calendar with range highlight, Apply/Cancel/Clear |

Visitor Activity remains the visual reference (metric grid + chart panel + secondary breakdown).

## Shared components

| Component | Role |
|---|---|
| `ReportMetricGrid` / `ReportMetricCard` | KPI row |
| `ReportChartCard` / `ReportTwoCol` / `ReportDetailsDisclosure` | Dashboard structure |
| `ReportFiltersToolbar` + calendar picker | Date / location / export |
| `report-charts.tsx` | Horizontal bars, doughnut, funnel, grouped bars, hour bars, empty states |
| `ReportsActivityChart` | Visitor Activity trend (unchanged approach) |

## Tab-specific visualizations

| Tab | KPIs | Primary visuals | Details |
|---|---|---|---|
| Visitors Onsite | Currently Onsite, Arrivals Today, Average Onsite Duration | Hour bars; company bars | Onsite table |
| Visitor Activity | Events, Check-In Rate, Avg Visit Duration | Activity trend; company bars | — |
| Company Visits | Total visits, Unique companies, Most active | Top company bars; activity trend | Ranking + drill links |
| Check-In / Check-Out | Check-ins, Check-outs, Currently onsite | Daily grouped bars; doughnut | Movements table |
| HSE Compliance | Valid, Expired, Compliance rate | Valid/Expired doughnut; completion trend | Induction table |
| Pre-Check-In Completion | Eligible, Completed, Rate | Funnel; completed/incomplete doughnut | Denominator text |
| Average Check-In Time | Average / Fastest / Slowest | Segment timing bars; segment counts | Segment table / empty |
| Returning Visitors | Returning, Repeat visits, Return rate | First vs returning doughnut; frequency bars | Returning table |

All series use live API data. Timing charts show designed empty state when no kiosk measurements exist.

## Date picker implementation

Custom accessible calendar (`lib/rack-centre/report-date-range.ts` + `ReportDateRangeControl`):

- Month/year header with previous/next
- Monday-first grid
- Click start, then end; range highlight
- Apply / Cancel / Clear
- Escape + outside click close
- Prevents inverted ranges via `normalizeRange`
- Closed label format matches Figma (`3–9 January 2027`)
- Filters still send `dateFrom` / `dateTo` ISO days to existing APIs

## Location selector correction

- Height **38px**, width **190px** (170px ≤1100px)
- Visible truncated label (**All sites** / branch name)
- Native `<select>` overlays for accessibility
- Tooltip retains “All Rack Centre sites”
- Branch filtering unchanged

## Data sources

- Overview: `/api/v1/rack-centre/reports/overview` (activity, companies, movements, returning KPIs)
- Onsite: people-on-site (+ `charts.byHour` / `charts.byCompany` from listed onsite rows)
- Precheck / timing / HSE: existing P11 endpoints
- Exports: unchanged CSV targets with active filters

## Performance findings

- Overview still ~10–15s on this Neon dataset when an overview tab opens (large access-request history + trend samples).
- Mitigations kept: tab-scoped loading (overview only for Activity/Company/Movements/Returning); capped trend scans; SQL company/returning aggregates; no photos / rawSnapshot.
- Further speedup would need daily rollups or `sections=` on overview — not done in this pass to preserve accuracy.

## Browser validation

Playwright (live app):

| Check | Result |
|---|---|
| Location size | 190×38 |
| Date control height | 38 |
| Calendar open / month nav | December 2026 → January 2027 |
| Range select + Apply | Label updated (`3–9 January 2027`) |
| All 8 tabs | Unique KPIs; charts present; tables hidden until disclosure |
| Onsite disclosure | Table appears after “View onsite records” |
| 1440 / 1024 / 768 / 390 | No horizontal page overflow |

## Tests passed

- `npx tsc --noEmit`
- `operational-reports.test.ts` (3)
- `report-date-range.test.ts` (3)
- `navigation.test.ts` RBAC (3)

## Remaining limitations

1. Overview latency on large request volumes.
2. Average Check-In Time empty until kiosk timing events exist.
3. Onsite hour/company charts derive from currently listed onsite visitors (capped list), not a separate unbounded scan.
4. HSE completion trend uses loaded induction records’ completion dates only.
5. Not claiming pixel-perfect Figma parity; structure/controls/charts validated against the Figma Reports pattern.
