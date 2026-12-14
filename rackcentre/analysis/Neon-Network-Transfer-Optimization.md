# Neon Network Transfer Optimization

**Date:** 13 December 2026  
**Scope:** Rack Centre POC — Neon PostgreSQL network transfer (allowance exhausted)  
**Constraint:** No data deletion, no provider change, no migrations, no production record mutation  

## Situation

| Item | Value |
|------|--------|
| Neon monthly network transfer allowance | **5 GB** |
| Allowance reset | **1 January 2027** |
| Observed PostgreSQL error | **`53000`** (insufficient resources / transfer quota) |

Neon bills **bytes transferred between the app and Postgres** (query results and writes). Large text/JSON columns (especially Base64 `photoUrl` and Odoo `rawSnapshot`) dominate egress when list endpoints select them for every row before in-memory pagination.

## Investigation summary

Inspected paths: visitor directory, visit register, Odoo import/sync, dashboard/command centre, notification queue, resilience/outbound workers, pre-check-in photos, large JSON fields, repeated Prisma reads, and multi-instance workers.

### Confirmed high-transfer query paths

| Path | Pattern | Why it burns transfer |
|------|---------|------------------------|
| **Visitor directory** (`listVisitorDirectory`) | `findMany` all active Rack Centre visitors **including `photoUrl` + `notes`**, all related visits, then **slice in memory** | Base64 data URLs (often 50–200+ KB each) × hundreds of visitors per page load |
| **Visit register** (`listVisitRegister`) | `findMany` **all** org visits with `visitor.photoUrl`, filter/classify/paginate in memory | Same Base64 cost × full visit history; no SQL date bound |
| **Reception queue** (`listReceptionQueue`) | Day-window visits with **`visitor.photoUrl` + `odooAccessRequest.rawSnapshot`**, then paginate | `rawSnapshot` is full Odoo JSON per request; photos again on every card before page slice |
| **Access request list** (non-`open`) | Loads **all** matching request ids/windows to rank, then page fetch | Moderate (narrow select); not photo-sized but unbounded as request volume grows |
| **Access / visit detail** | Single-row `rawSnapshot`, `photoUrl`, visit-event `payload` | Acceptable for one record; event payloads can embed capture images if unbounded |
| **Visitor mix / dashboard** | Multiple id-only `findMany` / distinct scans | Low per call; repeated on dashboard refresh |
| **Command centre trend** | Timestamp-only visits/requests for 7–90 days | Low–moderate; already narrow `select` |
| **Notification resume** | `notificationJob.findMany` `take: 100` on process start | Bounded; cold-start per serverless instance |
| **Odoo resilience / outbound** | Lock + `processDueOutboundEvents` `take: 20`; recent events `take: 12` | Bounded; external cron must not over-fire |
| **Odoo import persist** | Writes `rawSnapshot` on sync | Write + later read cost; incremental watermark limits re-pull |
| **Pre-check-in photo recovery** | Reads `photoUrl` / `draftData` for one visitor | Detail/recovery path — fine; storage of Base64 in DB remains the root size issue |
| **Multiple app instances** | Vercel/serverless + in-memory notification queue + optional resilience cron | Each instance may resume notifications; resilience uses DB single-flight lock |

### Not primary causes (this pass)

- Notification polling: bounded `take: 100`, event-driven after resume — not a tight loop.
- Odoo outbound drain: capped batches; resilience worker lock prevents duplicate concurrent drains.
- Command centre feed: already `take: 6–8` with narrow selects.

## Changes implemented

Safe read-path optimizations only (no schema/migrations/data deletes).

### 1. Page-scoped photo hydration

New helper: `lib/rack-centre/visitor-photo-hydrate.ts`

- List scans **omit** `photoUrl`.
- After sort/filter/pagination, load photos **only for the current page’s visitor ids**.

Applied to:

- Visitor directory list
- Visit register list
- Reception queue list

CSV exports skip photo hydration entirely (columns never needed photos).

### 2. Visitor directory

File: `lib/rack-centre/visitor-directory.service.ts`

- Dropped `photoUrl` / `notes` from the bulk visitor select.
- Soft scan cap: `DIRECTORY_VISITOR_SCAN_CAP = 5_000` (`orderBy updatedAt desc`).
- List responses hydrate photos for the requested page only.

### 3. Visit register

File: `lib/rack-centre/visit-register.service.ts`

- Dropped `visitor.photoUrl` from the bulk visit select.
- **SQL date-range prefilter** (`visitDateRangeWhere`) when `dateFrom` / `dateTo` are set — aligned with `visitOverlapsRange`, then re-checked in memory for parity.
- Soft scan cap: `VISIT_REGISTER_SCAN_CAP = 5_000`.
- Page-only photo hydration.

### 4. Reception queue

File: `lib/rack-centre/reception-queue.service.ts`

- **Stopped selecting `rawSnapshot`** on list cards (largest non-photo JSON on this path).
- List `destination` uses **location** (areas from snapshot remain on detail flows that still load snapshot).
- Page-only photo hydration after view filter/sort/pagination.

### 5. Visit detail event payloads

File: `lib/rack-centre/visit-detail.service.ts`

- Capture/check-in event query now `take: 8` (payloads may contain Base64).

### 6. Export / mix bounds

- Access-request CSV export: `take: 5_000`, no `rawSnapshot`.
- Visitor mix: keep id-only selects; add `distinct` on identity verifications.

### Unchanged (intentionally)

- Database provider and connection string.
- Stored photos / snapshots / production rows (no deletes, no rewrite migrations).
- Detail endpoints that need `photoUrl` / `rawSnapshot` for a single entity.
- Resilience worker batch sizes and notification `take: 100`.

## Estimated impact

Exact Neon dashboard GB before/after was not available in-app. Order-of-magnitude estimates for Rack Centre POC traffic:

| Change | Estimated transfer reduction (per heavy UI load) |
|--------|--------------------------------------------------|
| Omit Base64 photos from directory/register full scans | **~80–95%** of those queries’ result bytes if photos are data URLs (e.g. 200 visitors × ~100 KB → ~20 MB → ~2 MB page hydrate for 25 rows) |
| Drop `rawSnapshot` from reception list | **Tens of KB–MB per queue refresh** depending on request count and snapshot size |
| SQL date filter on visit register | Proportional to history outside the selected window (often large for “all time” → dated views) |
| Scan caps (5 000) | Caps worst-case unbounded growth; rare until volume exceeds cap |

After deploy, confirm in Neon console: network transfer rate should fall sharply on directory, register, and reception traffic. Quota remains exhausted until **1 January 2027**; optimizations reduce further burn and prepare for the next period.

## Verification

| Check | Result |
|-------|--------|
| `npm run typecheck` | **Pass** |
| Unit tests: visitor-directory, visit-register, CSV helpers, reception-queue, odoo-resilience-worker | **28 passed** |

## Remaining risks

1. **Quota still exhausted until 1 Jan 2027** — app may keep seeing `53000` on any DB call until Neon resets or the plan is upgraded; this work does not unlock the current month’s allowance.
2. **Base64 photos remain in Postgres** — detail, recovery, and page hydrate still transfer large strings for displayed rows. Long-term: object storage (blob URLs) would cut egress further (would need a migration — out of scope).
3. **Directory / register still rank in memory** within the scan cap — activity sort and category counts require a working set; true SQL `OFFSET`/`LIMIT` after complex classification would need a larger redesign.
4. **Scan caps (5 000)** — orgs above the cap may under-count totals / miss older rows until filters (search/date) narrow the set.
5. **Reception destination** — list cards no longer show Odoo `areasAccessed` from snapshot; location is used instead. Detail screens that load snapshot are unchanged.
6. **Access-request non-open ranking** — still loads all matching id/window rows for custom sort (narrow columns).
7. **Serverless multiplicity** — each cold instance may `resumePendingJobs` once; resilience cron over-scheduling still wastes Odoo/API work (DB lock limits concurrent workers).
8. **Odoo sync writes** — persisting full `rawSnapshot` on import continues to grow storage and future read cost.

## Follow-ups (optional, not done)

- Move visitor photos to object storage; store HTTPS URLs only.
- Denormalize destination/areas onto `OdooAccessRequest` columns (migration).
- SQL window ranking for access-request list to avoid full id scans.
- Neon plan / transfer add-on if POC traffic must continue before reset.
- Prefer date-bounded defaults on visit register UI to keep SQL filters engaged.
