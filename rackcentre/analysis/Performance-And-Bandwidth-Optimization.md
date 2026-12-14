# Performance and Database Bandwidth Optimization

**Date:** 14 December 2026  
**Scope:** Rack Centre POC (`rack-centre`) on Next.js 16.2.7 + Prisma 7.8.0 + Neon  
**Constraints:** No data deletes, no provider change, no migrations executed, prior Neon transfer fixes preserved  

---

## 1. Root causes

Observed from the running `npm run dev` log (real timings):

| Request | Wall time | Breakdown |
|---------|-----------|-----------|
| `GET /` | **21.8s** | next.js compile **6.0s** + application **15.7s** |
| `GET /api/v1/access-requests?limit=25` | **9.8s** | next.js **2.3s** + application **7.5s** |
| `GET /api/v1/notifications?limit=20` | **5.5–9.4s** (repeated) | mostly application **5–9s** after warm compile |
| `GET /api/v1/settings/organization` | **6.7s** | next.js **2.4s** + application **4.2s** |
| `POST /api/auth/callback/credentials` | **6.0s** | application **5.9s** |
| `GET /api/auth/session` | **1.4–3.8s** | repeated under load |

### Not only “the database”

| Factor | Role |
|--------|------|
| **Next.js dev compilation** | First hit to `/`, `/api/v1/*`, auth routes paid **2–20s** of `next.js:` time. Production builds do not pay this every navigation. |
| **Session / tenant resolution** | Every `/api/auth/session` and most APIs reloaded organization membership + **permissions from Neon**. Owner path also queried the full `permission` table. |
| **Notification polling** | Bell polled every **30s** with **no** auth gate, **no** visibility pause, **no** in-flight lock → overlapping slow requests saturated the pg pool and Neon. Pre-auth **401** loops appeared in the console. |
| **Approval reminder side-effect** | Each notification list kicked `projectApprovalReminderNotifications` (pending visit scan). |
| **Access request list** | Default list ranked **all** org requests in memory (~2k rows) then paged. |
| **Dashboard** | Multiple session loads + request widget + trend + connectivity strip; trend waited on request widget; `abandonStaleSyncRuns` on dashboard path. |
| **Pool contention** | Local `pg` pool `max: 10` + concurrent notification polls amplified latency. |

Prior Neon work (photo hydration, rawSnapshot omission, scan caps) was left intact.

---

## 2. Changes implemented

### Authentication / session (preserve RBAC)

- Embed `permissions`, `organizationName`, `organizationSlug`, `memberId`, `roleId`, `systemRole` in the **JWT** at login.
- `session` callback reads JWT — **no Neon hit** on every session read.
- Permissions refresh at most every **5 minutes** (or on `update`).
- Owner permissions use static `ALL_PERMISSIONS` (no permission-table scan).
- Short TTL cache (30s) for `loadOrganizationContext` and `validateTenantSession`.
- `getSession` / `getSessionUser` wrapped in React `cache()` for RSC dedupe.
- `SessionProvider`: `refetchInterval={5*60}`, `refetchOnWindowFocus={false}`.

### Notification polling

- Poll only when `useSession()` is **authenticated**.
- Interval **60s** (was 30s).
- Skip when tab **hidden**; refresh on visible.
- **In-flight** guard + `AbortController` on unmount.
- Stop polling on **401**.
- Skip React state updates when fingerprint unchanged.
- Reminder projection **cooldown 5 minutes** (not every poll).
- Notification list uses narrow `select` (no delivery/provider blobs).

### Access requests

- Default org-wide list: **SQL `ORDER BY` phase + `LIMIT`/`OFFSET`** for page ids (no full-table rank transfer).
- Page rows use field `select` (no `rawSnapshot`, no photos).
- Filtered lists still rank the filtered set in memory (usually much smaller).

### Dashboard / settings / pool

- Command Centre trend runs **in parallel** with KPIs (7-day bound, take caps).
- Removed `abandonStaleSyncRuns` from Command Centre request widget.
- Settings: avoid ensuring rows when settings already exist; parallel flag + config resolve.
- pg pool **max: 5** for Neon-friendly concurrency.

### Not done (by design)

- No migrations applied (index recommendations recorded below).
- No bulk Odoo import / live writes.
- No undo of prior photo/rawSnapshot optimizations.

---

## 3. Before / after measurements

### HTTP (dev server) — before (observed)

From terminal session prior to this change set:

| Endpoint | Before |
|----------|--------|
| Dashboard `GET /` | 21.8s (compile 6.0s + app 15.7s) |
| Access requests API | 9.8s (compile 2.3s + app 7.5s) |
| Notifications API | 5.5–9.4s repeated |
| Organization settings | 6.7s |
| Credentials login | 6.0s |

### Service probe — after (script, excludes Next compile / HTTP)

`npx tsx scripts/perf-probe-rack-centre.ts` against Neon:

| Path | After (ms) |
|------|------------|
| `loadOrganizationContext` cold | ~1600–2100 |
| `loadOrganizationContext` cached | **0** |
| `listAccessRequests(limit=25)` | **~1482** (was **~6829** on same probe before SQL page) |
| `listInAppNotifications(limit=20)` | **~278–360** |
| `countUnreadNotifications` | **~238** |
| Command Centre access + visit counts | **~2150–2340** |

### Expected HTTP after (targets vs reality)

| Area | Target | Status |
|------|--------|--------|
| Notifications poll frequency | ≤1 / 60s when visible + authed | **Implemented** |
| Access requests app time | &lt;2s warm | **~1.5s** in service probe; HTTP still adds proxy/session (~sub-second with JWT embed) |
| Dashboard | &lt;3s warm production | Dev first paint still pays compile; warm app path reduced by parallel trend + auth cache |
| Login | lower than 6s | Still bcrypt + org load once; subsequent sessions avoid permission reload |

**Do not treat first-hit `next.js:` compile seconds as production regressions.** Re-measure on a production build or after routes are warm.

---

## 4. Database transfer improvements

| Change | Bandwidth effect |
|--------|------------------|
| JWT-embedded permissions | Removes repeated membership/permission payloads on `/api/auth/session` |
| Notification poll 60s + hidden pause + in-flight | Far fewer list/count round-trips |
| Reminder projection cooldown | Avoids pending-visit scans on every poll |
| Access-request SQL page | Transfers **25 ids** instead of ~2k rank rows on default list |
| Narrow selects on lists | No `rawSnapshot` / photos / delivery blobs |
| Settings path | Fewer duplicate settings reads |
| Smaller pg pool | Less concurrent Neon transfer under poll storms |

---

## 5. Notification polling improvements

| Before | After |
|--------|-------|
| Always poll (including logged-out → 401 spam) | Authenticated only |
| 30s interval, overlapping | 60s, single in-flight |
| Continues in background tab | Pauses when `document.hidden` |
| Reminder projection every list | ≤ once / 5 minutes / user |
| No abort on unmount | AbortController |

---

## 6. Authentication improvements

| Before | After |
|--------|-------|
| Session callback → Neon org + permissions every read | JWT embed; refresh ≤5 min |
| Owner → `permission.findMany` | Static `ALL_PERMISSIONS` |
| Every API → `validateTenantSession` 2 queries | 30s TTL cache |
| SessionProvider default refetch on focus | 5 min interval, no focus refetch |
| RSC multiple `getServerSession` | React `cache()` |

Security preserved: membership still validated (cached briefly); JWT still signed; RBAC permissions still enforced via `requirePermission`.

---

## 7. Remaining bottlenecks

1. **Neon RTT / cold start** — single org-context load still ~1.5–2s from this network.
2. **Dev compilation** — dominates first navigation; use production build for fair UX timings.
3. **Filtered access-request lists** — still in-memory rank of the filtered set (SQL page is org-default).
4. **Command Centre connectivity strip** — extra counts/settings queries per dashboard render.
5. **Suggested indexes (not migrated):**
   - `odoo_access_requests ("organizationId", "windowEnd")`
   - `visits ("organizationId", "checkedInAt")`
   - `visits ("organizationId", "checkedOutAt")`  
   Report only — apply via a future migration after approval.
6. **Base64 photos in DB** — still large on detail/hydrate paths (prior list optimizations stand).

---

## 8. Test results

| Check | Result |
|-------|--------|
| `npm run typecheck` | **Pass** |
| Focused unit tests (directory, register, resilience cron, worker) | **18 passed** |
| Bulk Odoo import | **Not run** |
| Live Odoo writes | **Not run** |
| Data deletion | **None** |

Probe script (safe, read-only): `scripts/perf-probe-rack-centre.ts`.

---

## 9. Recommended next steps

1. Warm-route measure in browser after login (ignore first-compile spikes).  
2. Approve and apply the three indexes above if list/trend remain above target.  
3. Production/`next start` timing for dashboard SLA.  
4. Keep notification interval ≥60s on Azure to protect transfer budgets.
