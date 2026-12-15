# Figma Audit Logs & Report Table Consistency

Date: 14 Dec 2026  
Scope: Standardize Reports & Analytics detail tables to Visitors / Access Requests / Visits styling; implement Insights → Audit Logs from Figma with real operational audit data. No deploy.

## Figma design references

| Source | Use |
|---|---|
| `rackcentre/designs/Figma Design/src/App.tsx` → `AuditLogs` | Page shell: Insights eyebrow, Audit Logs title, toolbar search + Filters, six-column table, drawer details |
| Same file → Access Requests / Visitor Directory / Visits | Source of truth for `panel table-panel` → `toolbar` → `table-scroll` → `table` |
| `rackcentre/designs/Figma Design/src/index.css` | Shared `th`/`td`/`status` tokens (header `#f8fafc`, 9px uppercase, cell padding `14px 16px`) |

Audit Logs is table-focused: no KPI cards or charts on `/audit`.

## Shared table styling

| Token | Value | Applied via |
|---|---|---|
| Container | `.panel.table-panel` | List pages + `RackDataTable` + report `ReportDetailsDisclosure` |
| Toolbar | `.toolbar` + `.search` | Visitors / AR / Visits / Audit |
| Scroll | `.table-scroll` (`overflow-x: auto`, `min-width: 760px` on table) | All detailed tables |
| Header | `#f8fafc`, 9px, uppercase, `10px 16px` | Global `[data-product="rack-centre"] th` |
| Cells | `#415168`, 11px, `14px 16px` | Global `td` |
| Status | `.status` + tone (success / warning / danger / info) | `RackStatus` + existing badges |
| Empty / loading | `.empty` / report empty copy | Existing patterns |

Helpers:

- `components/rack-centre/table/rack-data-table.tsx` — `RackDataTable`, `RackTableToolbar`, `RackTableScroll`
- `components/rack-centre/table/rack-status.tsx` — outcome / status badges

Report detail panels (`ReportDetailsDisclosure`) keep chart-first dashboards; tables stay behind **View … records**. Body padding set to `0` so tables are full-bleed like list pages.

Verified in browser (HSE induction records vs Visitor Directory):

- `th` background `rgb(248, 250, 252)`, padding `10px 16px`, font `9px`
- `td` padding `14px 16px`
- `.table-scroll` `overflow-x: auto`

## Audit data mapping

| Column | Source |
|---|---|
| Date & time | `AuditLog.createdAt` via `formatLagosDisplayDateTime` (`Africa/Lagos`) |
| User | Resolved actor name / Visitor / System / device identifiers when recorded — never invented |
| Action | Operational event label from `AUDIT_EVENTS` |
| Module | `auditModuleLabel` → Access Requests, Reception, Verification, BioStar 2, Odoo, HSE, Integrations |
| Reference | Request / visit reference from metadata + lookups |
| Outcome | `auditOutcomePresentation` from stored status/tone — Successful only for positive-tone definitions; Failed / Pending / neutral labels otherwise |

Presentation: `lib/rack-centre/audit-log.ts` (`presentAuditEntry`).  
List/export: `lib/rack-centre/audit-log.service.ts` (`listOperationalAudit`, `exportOperationalAudit`).  
UI: `components/rack-centre/audit/audit-log-page.tsx`.

Sensitive metadata keys are stripped server-side (`HIDDEN_METADATA`: NIN, tokens, passwords, biometric templates, raw payloads, internal ids).

## Filters implemented

Server-side (`/api/v1/audit-log` + export):

- Date from / Date to
- User / actor
- Action (event code)
- Module
- Outcome (status / outcome label)
- Reference
- Free-text `q` (search box)

UI: Filters popover with Apply / Clear; active filter indicator (`.filter-dot`). Pagination page size 25; register capped at `AUDIT_LOG_LIMIT` (2000) with truncation notice.

## RBAC validation

| Surface | Enforcement |
|---|---|
| Navigation | `canAccessPath("/audit", …)` requires `PERMISSIONS.AUDIT_READ` |
| Page / API | `listOperationalAudit` / export call `requirePermission(ctx, PERMISSIONS.AUDIT_READ)` |
| Details | Same list payload; read-only drawer (no edit/delete) |
| Roles | Documented in `lib/rbac/roles.ts` (e.g. HSE Manager yes; Guard House / security-only no) |

Tests: `lib/rbac/navigation.test.ts` (pass).

## Performance considerations

- Organization-scoped Prisma reads; bounded audit register (`AUDIT_LOG_LIMIT`)
- Server-side filter + slice pagination (no full history in the browser)
- Summary “today” aggregation skipped on list load (`summary` zeros) to avoid extra round-trips
- Narrow selects in presentation path; no Base64 photos / Odoo `rawSnapshot` hydration
- Export reuses the same filter pipeline

Remaining latency: first `/audit` load can still be multi-second on cold Neon (presentation lookups over the capped window) — same class of issue as prior Neon notes; no full-table unbounded reads introduced.

## Browser validation

| Check | Result |
|---|---|
| Audit heading + toolbar + six columns | Pass (`Date & time`, `User`, `Action`, `Module`, `Reference`, `Outcome`) |
| Real rows (e.g. HSE completed / BioStar / fingerprint) | Pass — live org data |
| Lagos timestamps | Pass (`formatLagosDisplayDateTime`) |
| Module filter (HSE) + active filter dot | Pass (9 HSE-only rows) |
| Pagination Previous/Next | Present |
| Details drawer safe metadata | Pass — no NIN / templates / tokens; outcome Successful honest |
| Report View Records table tokens vs Visitors | Pass (matched computed styles) |
| Responsive | Horizontal table scroll retained; filters usable; validated at ~390 and 1440 |

## Tests passed

| Suite | Result |
|---|---|
| `lib/rack-centre/audit-log.test.ts` | Pass |
| `lib/rbac/navigation.test.ts` | Pass |
| `lib/rack-centre/operational-reports.test.ts` | Pass |
| `lib/rack-centre/report-date-range.test.ts` | Pass |
| `tsc --noEmit` | Pass |

## Remaining issues

1. **Cold-path latency** on `/audit` and some report APIs still depends on Neon round-trips; further index/query work is outside this UI consistency pass.
2. **Outcome filter options** include both Figma-style labels (`Successful`, `Failed`, `Pending`) and honest residual statuses (`In progress`, `Queued`, `Checked out`) where tone is not unambiguously success/fail — intentional, not fabricated success.
3. **Correlation ID** surfaces only when present in safe metadata (`correlationId` label); most current rows do not store one.
4. **Device metrics** for mobile were exercised via browser resize; physical device QA not run in this session.
