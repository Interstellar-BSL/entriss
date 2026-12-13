# Odoo Integration UI and Vercel Hobby Scheduler

Date: 13 December 2026  
Scope: Rack Centre POC (`rack-centre` only)

## 1. UI changes

Integrations already rendered Odoo panels, but `OdooOperations` swallowed any load error and returned `null`, which hid **Outbound mode**, inbound history, and connectivity together. The outbound control row could also wrap off-screen in the panel header.

### What operators see now

**Rack Centre → Integrations → Odoo** (same `/integrations` page, existing APIs):

| Control | Source |
| --- | --- |
| Inbound synchronization status / last successful inbound | Connectivity view + import history |
| Test Odoo connection | `POST /api/v1/odoo/connectivity` (`integration:sync`) |
| Sync history | `GET` via `listOdooSyncRuns` |
| Outbound mode Live / Simulated | DB `organization_settings.odooOutboundMode` via `GET/PATCH /api/v1/odoo/outbound` |
| Pending / live success / simulated success / failed | `readOutboundSummary` |
| Retry pending | `POST /api/v1/odoo/outbound/retry` |
| Write token | Presence only (`Configured` / `Not configured`) — never the secret |

### Permissions

| Role | See Odoo section | Change mode / retry / test / run sync |
| --- | --- | --- |
| Owner, Org Admin, Admin (`integration:sync`) | Yes | Yes (confirm dialog) |
| Other roles with `integration:read` only | Yes, current mode visible | No |
| Roles without integration permissions | Integrations nav hidden | — |

Mode change is **not** automatic. The UI confirms, then PATCHes. Historical simulated successes remain `SUCCEEDED` and are not replayed.

When the database is **LIVE** and `ODOO_WRITE_TOKEN` is missing, a visible alert explains that live writes will not be sent. Authorized users can switch to **Simulated**.

### Files

- `components/rack-centre/dashboard/odoo-operations.tsx` — always render Odoo section; independent loads
- `components/rack-centre/dashboard/odoo-sync-panel.tsx` — permission-gated mode buttons, confirm, write-token notice
- `components/rack-centre/integrations/odoo-connectivity-panel.tsx` — “Test Odoo connection”
- `lib/rack-centre/odoo-outbound.service.ts` — `writeConfigured` on summary

Normal Entriss organizations still cannot open `/integrations` (Rack Centre flag redirect).

---

## 2. Scheduler recommendation

### Problem

Vercel **Hobby** cron jobs may run **at most once per day**. Expressions that fire more than once per day (including `* * * * *`) **fail deployment**. New Vercel Schedules on Hobby are at most **every 15 minutes** with a 15-minute jitter window. Neither meets the one-minute Odoo poll ceiling.

`vercel.json` no longer declares a minute-level (or any) cron. The resilience **route and worker are unchanged**.

### Chosen external scheduler: cron-job.org

| Criterion | Finding (public docs, Dec 2026) |
| --- | --- |
| Interval | Up to **once per minute** (60 executions/hour) on the free service |
| Cost | Free / donation-funded |
| Auth | Custom `Authorization: Bearer …` header (store secret **only** in their console) |
| Method | POST or GET — both authorized on `/api/v1/internal/odoo/resilience` |
| Timeout | **30 seconds** wait, then they close the client connection |
| Reliability | Best-effort community service; not an SLA; not exact-to-the-second |
| GitHub Actions | **Not recommended** for this interval — scheduled workflows are typically ≥5 minutes and often delayed |

**Do not assume one-minute execution is guaranteed.** Overlap is still prevented by `odooWorkerLockUntil`. Inbound still enforces `ODOO_MIN_POLL_INTERVAL_MS` (60s). Transient failures stay queued.

If cron-job.org times out at 30s, Vercel can still finish the function after the client disconnects. The next minute’s call skips if the lock is held.

### Operator setup (do not commit the secret)

1. Set `ODOO_SYNC_CRON_SECRET` and `ODOO_SYNC_ORGANIZATION_ID` on Vercel (server env).  
2. Create a cron-job.org job:  
   - URL: `https://<deployment>/api/v1/internal/odoo/resilience`  
   - Schedule: every minute  
   - Method: POST  
   - Header: `Authorization` = `Bearer <ODOO_SYNC_CRON_SECRET>`  
3. Do not put the secret in `vercel.json`, frontend, or git.  
4. Confirm unauthenticated calls return 401 on Vercel.

Hobby Vercel Cron is **not** used for this worker. Upgrading to Pro would allow native minute cron later without changing the worker.

---

## 3. Validation

| Check | Result |
| --- | --- |
| Odoo controls under Integrations | Rendered in an **Odoo** block; outbound mode buttons visible when authorized |
| Owner/Admin change mode | `INTEGRATION_SYNC` + confirm + PATCH |
| Unauthorized cannot change | Buttons omitted; API still requires `integration:sync` |
| Simulated persists | Existing settings upsert; refresh reloads DB mode |
| No live write without token | Adapter returns `token_not_configured`; UI warns |
| Historical simulated not replayed | Succeeded events skipped |
| Vercel Hobby compatible | No `crons` schedule in `vercel.json` |
| Worker auth | Unchanged: required on Vercel / production / when write token exists |
| Other orgs | `/integrations` still Rack Centre only |

`npx tsx --test lib/integrations/internal-cron-auth.test.ts lib/rack-centre/odoo-outbound.test.ts lib/rack-centre/odoo-connectivity.test.ts` and `npm run typecheck` are the relevant gates for this change.

---

## 4. Remaining operator steps (not deployed in this pass)

1. Deploy UI + empty `vercel.json` when ready.  
2. Configure cron-job.org (or equivalent) with Bearer secret.  
3. Switch outbound mode to Simulated from Integrations if LIVE without a write token.  
4. Do not set `ODOO_WRITE_TOKEN` until staging write-back is confirmed.
