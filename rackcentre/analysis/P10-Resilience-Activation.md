# P10 — Resilience Worker Activation

Date: 13 December 2026  
Scope: Rack Centre POC (`rack-centre` only)  
Purpose: Move P10 from implemented code to scheduled, demonstrable resilience **without** live Odoo write-back until staging write token is confirmed.

Validation script: `npx tsx --env-file=.env scripts/p10-resilience-activation-validate.ts`

---

## 1. Migration status

Target database (from local `DATABASE_URL`): Neon PostgreSQL `entriss_db` at host `ep-odd-leaf-aqd6n6lr-pooler.c-8.us-east-1.aws.neon.tech`.

| Check | Result |
| --- | --- |
| `prisma migrate status` | **Database schema is up to date** (31 migrations) |
| `20261213170000_odoo_api_v2` | Applied (`finished_at` 2026-12-13T16:31:04Z) |
| `20261213180000_odoo_resilience` | Applied (`finished_at` 2026-12-13T17:28:08Z) |
| Resilience columns on `organization_settings` | Present: `odooConnectivityState`, `odooInboundWatermark`, `odooWorkerLockUntil` |

**Action taken:** `npx prisma migrate deploy` applied the pending `20261213180000_odoo_resilience` migration during this activation pass.

**Vercel / production DB:** Run `npx prisma migrate deploy` against the deployment `DATABASE_URL` before relying on connectivity fields or the worker.

---

## 2. Environment configuration (secrets not shown)

Checked presence only on the activation workstation `.env`:

| Variable | Present | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon pooler |
| `ODOO_BASE_URL` | Yes | Host: `rack-centre-limited-staging-v17-43039015.dev.odoo.com` |
| `ODOO_API_TOKEN` | Yes | Used as read token fallback |
| `ODOO_READ_TOKEN` | No | Optional; legacy token used |
| `ODOO_WRITE_TOKEN` | **No** | **LIVE Odoo HTTP writes blocked** at adapter |
| `ODOO_SYNC_ORGANIZATION_ID` | **No** | Worker falls back to this; **must set for scheduled worker** |
| `ODOO_SYNC_CRON_SECRET` | **No** | Required on Vercel / production / when write token exists |
| `CRON_SECRET` | **No** | Vercel Cron `Authorization` header |

Rack Centre organization in DB:

| Field | Value |
| --- | --- |
| Slug | `rack-centre` |
| Organization id | `cmximd75b0000qo25q8pfh5tg` |
| `odooOutboundMode` (DB) | `LIVE` |
| Approved requests | 1881 |
| Odoo-linked visits | 3543 |
| Pending outbound (retryable) | 0 |

**Recommended env (do not commit values):**

```bash
ODOO_SYNC_ORGANIZATION_ID=cmximd75b0000qo25q8pfh5tg
ODOO_SYNC_CRON_SECRET=<generate-strong-secret>
CRON_SECRET=<same-or-separate-strong-secret>
```

Keep `ODOO_WRITE_TOKEN` unset until staging write path is explicitly confirmed. With `LIVE` mode in DB but no write token, outbound delivery fails clearly (`token_not_configured`) — consider `SIMULATED` until staging write is signed off.

`.env.example` updated with these keys.

---

## 3. Worker authentication

**Implementation:** `lib/integrations/internal-cron-auth.ts`  
**Route:** `GET|POST /api/v1/internal/odoo/resilience`

Authentication is **required** when any of:

- `ODOO_WRITE_TOKEN` + `ODOO_BASE_URL` are configured (real write-capable), or
- `NODE_ENV === production`, or
- `VERCEL === 1`

Accepted `Authorization` headers:

- `Bearer ${ODOO_SYNC_CRON_SECRET}`
- `Bearer ${CRON_SECRET}` (Vercel Cron)

On Vercel/production without configured secrets, the endpoint returns **401** with `missing_cron_secret` (fail closed).

Local dev without write token and without `VERCEL`: unauthenticated calls still allowed (development convenience only).

**Tests:** `lib/integrations/internal-cron-auth.test.ts` — pass.

---

## 4. Scheduler configuration

**Before this activation:** No `vercel.json` in the repository (per Dec 2026 project status).

**Hobby-compatible:** minute-level Vercel Cron was removed. Schedule the worker externally (see [`Odoo-Integration-UI-Hobby-Scheduler.md`](./Odoo-Integration-UI-Hobby-Scheduler.md)). Root `vercel.json` no longer declares `crons`.

| Topic | Detail |
| --- | --- |
| Endpoint | `/api/v1/internal/odoo/resilience` |
| HTTP methods | `GET` or `POST` with Bearer `ODOO_SYNC_CRON_SECRET` |
| Interval | Target ~1 minute via external HTTP scheduler (Hobby Vercel Cron cannot) |
| Secret | Server env only; never frontend or git |

**Deployment dependencies:**

1. Deploy the application (no Vercel minute cron).  
2. Set `ODOO_SYNC_CRON_SECRET` and `ODOO_SYNC_ORGANIZATION_ID` on Vercel.  
3. Point cron-job.org (or equivalent) at the resilience URL with the Bearer header.

---

## 5. Overlapping worker executions

Mechanism (unchanged P10 design): `organization_settings.odooWorkerLockUntil` + `odooWorkerLockToken`, hold **90s** (`WORKER_LOCK_HOLD_MS`).

**Activation test (DB-level, same predicate as worker):**

| Step | Result |
| --- | --- |
| First lock acquire | `firstLockAcquired: true` |
| Concurrent second acquire | `secondLockBlocked: true` |
| Overlap prevented | **yes** |

Runtime worker returns `skipReason: "lock_held"` when another instance holds the lock.

---

## 6. One-minute Odoo polling limit

Code constant: `ODOO_MIN_POLL_INTERVAL_MS = 60_000` in `lib/integrations/odoo/odoo-config.ts`.

`syncOdooAccessRequests` rejects a second inbound poll within 60 seconds with `ODOO_SYNC_RATE_LIMITED` (429). The resilience worker treats rate-limit as non-fatal inbound status `RATE_LIMITED` so outbound drainage can still proceed on the same tick.

Scheduler at **one minute** matches the vendor ceiling.

---

## 7. Controlled Odoo connectivity failure (outage test)

Method: probe Rack Centre org with a **deliberately invalid** Odoo client host (`https://invalid-odoo-host.invalid`), then restore with a live read probe.

| Observation | Result |
| --- | --- |
| Probe reachable (staging read API, `limit=1`) | `ONLINE` |
| Simulated outage probe | `UNAVAILABLE`, error recorded |
| `odooConnectivityState` after outage | `UNAVAILABLE` |
| Error persisted | Yes (`odooLastConnectivityError`) |
| Restore probe (valid client) | Returns org to `ONLINE` (post-test) |

**Operational behaviour during outage (design + data):**

- **1881** approved requests and **3543** Odoo-linked visits remain in PostgreSQL — available to Entriss without live Odoo per arrival.  
- Outbound LIVE attempts defer without burning attempts when connectivity is `UNAVAILABLE` (see P10 implementation).  
- Banner copy: *Odoo temporarily unavailable. Using last synchronized data.*

No LIVE Odoo mutations were performed (`ODOO_WRITE_TOKEN` absent).

---

## 8. Recovery and queue behaviour

| Requirement | Activation evidence |
| --- | --- |
| Approved visits remain available | 3543 odoo-linked visits counted |
| Check-in/checkout events queue | Outbound pipeline present; 0 pending at test time |
| No attempts lost | Connectivity deferral does not increment `attemptCount` (unit tests in `odoo-outbound.test.ts`) |
| Recovery when Odoo reachable | Live probe success; worker design drains due events then inbound `POLL` |
| Dependency order | `VISITOR_ADDED` before dependent types in `processDueOutboundEvents` |
| No duplicate Odoo operations | Idempotency keys + skip on `SUCCEEDED`; **1** simulated success retained, **not** bulk-replayed |
| No historical simulated replay | Worker only processes `PENDING` / retryable `FAILED`; succeeded SIMULATED untouched |

**Full end-to-end recovery demo** (queue drain + inbound watermark advance) still requires:

1. `ODOO_SYNC_ORGANIZATION_ID` set on the deployed host  
2. Cron firing with valid secret  
3. Induced outage with pending LIVE outbound rows (optional: stay on `SIMULATED` until write token confirmed)

---

## 9. Remaining deployment dependencies

| Item | Status |
| --- | --- |
| Resilience migration on all environments | Applied on Neon dev DB; **run `migrate deploy` on Vercel DB** |
| `ODOO_SYNC_ORGANIZATION_ID` | **Not set** locally — required for worker |
| Cron secrets on Vercel | **Not set** — required before deploy |
| `vercel.json` cron | **Added in repo** — needs deploy |
| `ODOO_WRITE_TOKEN` | **Not set** — intentional; no live write-back |
| DB `odooOutboundMode = LIVE` without write token | **Review** — switch to `SIMULATED` on Integrations or add write token when staging confirmed |
| Vercel cron frequency vs plan | Confirm plan supports `* * * * *` |
| Demonstrable scheduled worker in production | Pending env + deploy + first cron invocation in Vercel logs |

---

## 10. Goal status

| Phase | Status |
| --- | --- |
| Code complete | Done (prior P10) |
| DB migrations on intended Rack Centre DB | **Done** (Neon `entriss_db`) |
| Auth hardened for write-capable / Vercel | **Done** |
| Scheduler config in repo | **Done** (`vercel.json`) |
| Outage + lock validation | **Done** (activation script) |
| Scheduled production worker | **Pending** Vercel env + deploy |
| Live Odoo write recovery demo | **Blocked** until `ODOO_WRITE_TOKEN` + staging sign-off |

**Next operator steps:**

1. Set `ODOO_SYNC_ORGANIZATION_ID` and cron secrets on Vercel.  
2. Deploy branch including `vercel.json` and auth changes.  
3. Run `prisma migrate deploy` against production `DATABASE_URL` if not already aligned.  
4. Confirm cron executions in Vercel (401 until secrets set; 200 with summary JSON when healthy).  
5. Optional demo: create pending outbound during simulated `UNAVAILABLE`, restore probe, verify drain on Integrations.

Related: [`P10-Offline-Resilience-Validation.md`](./P10-Offline-Resilience-Validation.md)