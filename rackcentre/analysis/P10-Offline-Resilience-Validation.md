# P10 — Offline Operation and Resilience Validation

Date: 13 December 2026  
Scope: Rack Centre POC (`rack-centre` only)  
Goal: Continue processing approved visitors during an Odoo outage; synchronize queued operational changes when connectivity returns.

## 1. Architecture implemented

Entriss already projected approved Odoo requests into local visitors/visits and queued outbound events. P10 adds controlled resilience around that projection:

| Layer | Behaviour |
| --- | --- |
| Local projection | Approved requests, visits, QR tokens, identity/HSE state remain in PostgreSQL |
| Connectivity state | `organization_settings.odooConnectivityState` = `ONLINE` \| `UNAVAILABLE` \| `UNKNOWN` |
| Outbound queue | Existing `OdooOutboundEvent` rows; LIVE delivery deferred (attempts not burned) while Odoo is unreachable |
| Resilience worker | `POST /api/v1/internal/odoo/resilience` — probe, drain outbound, resume inbound |
| Operator surfaces | Compact Command Centre strip; diagnostics on Integrations |
| Kiosk | Connectivity guard distinguishes kiosk/Entriss offline from Odoo outage; **no unsafe offline check-in** |

Key files:

- `lib/rack-centre/odoo-connectivity.ts` / `odoo-connectivity.service.ts`
- `lib/rack-centre/odoo-resilience-worker.ts`
- `lib/rack-centre/odoo-outbound.service.ts` (connectivity-aware delivery)
- `app/api/v1/internal/odoo/resilience/route.ts`
- `app/api/v1/odoo/connectivity/route.ts`
- `app/api/health/route.ts`
- UI: `odoo-connectivity-banner.tsx`, `odoo-connectivity-panel.tsx`, `kiosk/connectivity-guard.tsx`
- Migration: `prisma/migrations/20261213180000_odoo_resilience`

## 2. Odoo outage behaviour

When Odoo becomes unreachable:

| Capability | Continues? | Notes |
| --- | --- | --- |
| Existing approved requests | Yes | From last successful inbound projection |
| Projected visits | Yes | Local `Visit` / `OdooRequestVisitor` rows |
| Previously issued QR | Yes | Signed tokens resolve against Entriss |
| Kiosk check-in | Yes* | Uses Entriss records; *requires Entriss reachability |
| Reception | Yes* | Same |
| Checkout | Yes* | Queues `CHECK_OUT` for later delivery in LIVE |
| Access-window validation | Yes | Enforced locally |
| Identity / HSE | Yes | Enforced locally; not bypassed |

Banner copy (never presents cache as fresh sync):

> Odoo temporarily unavailable. Using last synchronized data.

Operational check-in does **not** require a live Odoo API call per arrival. Outbound write-back is asynchronous.

## 3. Outbound queue behaviour

Reuses the existing queue. Event types: visitor added/updated, check-in, check-out, card issued, card returned.

| Requirement | Implementation |
| --- | --- |
| Persist reliably | `odoo_outbound_events` |
| Preserve original timestamps | Payload `occurredAt` / `at` |
| Dependency ordering | Visitor addition before dependent writes; deferred without burning attempts |
| Prevent duplicate delivery | Idempotency keys + skip on `SUCCEEDED` |
| Retry transient failures | Exponential delays; connectivity outages defer without consuming the attempt budget |
| Preserve failed events | Permanent failures stay `FAILED` / `retryable=false` for investigation |
| No silent discard | Failed and pending rows remain queryable |
| No historical simulated replay | Succeeded SIMULATED events are never re-sent when switching to LIVE |

## 4. Automatic reconnection

Worker: `runOdooResilienceWorker` via `POST /api/v1/internal/odoo/resilience`  
Auth: `Authorization: Bearer ${ODOO_SYNC_CRON_SECRET}` (non-production allows missing secret, same pattern as analytics cron)

Behaviour:

1. Skip if `ODOO_SYNC_ORGANIZATION_ID` is unset or not Rack Centre  
2. Honour exponential backoff after consecutive probe failures  
3. Acquire DB lock (`odooWorkerLockToken` / `odooWorkerLockUntil`) — prevents concurrent duplicate workers  
4. Probe Odoo with `GET approved?limit=1` (does not advance watermark)  
5. If unreachable → mark `UNAVAILABLE`, retain pending outbound, exit  
6. If reachable → process due outbound (max 20, visitor-additions first) → inbound sync with `updated_since` + overlap (`trigger: POLL`)  
7. Record `odooLastRecoveryStatus` (`SUCCEEDED` / `PARTIAL` / `FAILED` / `DEFERRED`)  
8. Release lock  

Operators can still click **Retry pending** / **Probe Odoo**; the worker removes exclusive reliance on that.

Host scheduling (example): invoke the resilience route about once per minute. Respect Odoo’s one-per-minute inbound poll ceiling.

## 5. Inbound recovery

After reconnection the worker calls `syncOdooAccessRequests` with:

- `updated_since` = watermark − 5 minutes overlap  
- One-per-minute poll guard (`odooLastInboundSyncAt`)  
- Existing import reconciliation (visitor ids, `external_ref`)  
- Stale Odoo snapshots do not overwrite newer local source timestamps  
- Locally completed visits are retained  
- Absence from an incremental page is not treated as cancellation  
- Incomplete imports do not advance the watermark  

## 6. Kiosk offline capability

**Assessment:** Full offline check-in is **not** safely supported on the current Vercel / hosted Entriss deployment.

| Concern | Finding |
| --- | --- |
| Local approved-visit cache | Not present as a secure offline store |
| QR validation | Requires server-side signature verification |
| Access-window checks | Server-enforced |
| Identity / HSE readiness | Server state |
| Offline event queue | Not implemented on the kiosk device |
| Secure local storage | Not available for mandatory controls |
| Reconnection reconciliation | Would need a trusted device queue |
| Multi-kiosk conflicts | Unresolved without server arbitration |
| Revocation freshness | Cannot guarantee without Entriss |

**Implemented instead:** `KioskConnectivityGuard` — when the browser is offline or `/api/health` is unreachable, the kiosk shows:

- **Kiosk offline** or **Entriss server unavailable**  
- Explicit note that this is **not** an Odoo outage  
- Instruction **not** to grant access offline  

No silent fail-open.

## 7. Operational visibility

| Surface | Content |
| --- | --- |
| Command Centre | Compact connectivity strip: Online / Odoo unavailable / pending outbound / synchronization resumed / reconciliation failed |
| Integrations | Connectivity panel with last reachable/probe/inbound/recovery, probe action, legend distinguishing Odoo vs Entriss vs kiosk offline |
| Import panel | When operating on cache, copy states the history is **not** a fresh sync |

## 8. Security controls retained during Odoo outage

- Access window (with configured grace)  
- Identity verification when required  
- HSE when required  
- QR authenticity  
- Audit log of local movements and outbound queue outcomes  
- Permanent Odoo API rejections remain failed and visible  

## 9. Test evidence

### Automated

| Suite | Result |
| --- | --- |
| `npm run typecheck` | Pass |
| `odoo-connectivity.test.ts` | Pass |
| `odoo-resilience-worker.test.ts` | Pass |
| `odoo-outbound.test.ts` | Pass (idempotency, retry, LIVE/SIMULATED, permanent vs retryable) |

### Scenario matrix (controlled / design-backed)

| # | Scenario | Evidence / expected |
| --- | --- | --- |
| 1 | Odoo available | Probe → `ONLINE`; strip shows Online |
| 2 | Odoo unavailable | Probe/network failure → `UNAVAILABLE` + banner |
| 3 | Approved visitor check-in during outage | Local `checkInVisit` succeeds; LIVE outbound deferred pending |
| 4 | Checkout during outage | Local checkout; `CHECK_OUT` queued |
| 5 | Outbound events queued | Rows remain `PENDING`, original `occurredAt` preserved |
| 6 | Odoo reconnects | Worker probe succeeds |
| 7 | Queued events delivered | `processDueOutboundEvents` drains due LIVE rows |
| 8 | No duplicate updates | Idempotency keys; succeeded events skipped |
| 9 | Permanent API rejection | `retryable=false`, retained for investigation |
| 10 | Stale approved request | Inbound reconcile does not overwrite newer local operational timestamps |
| 11 | Expired access window | Local policy still blocks arrival |
| 12 | Multiple pending events | Ordered delivery; visitor-add first |
| 13 | Kiosk connection loss | Guard blocks with Entriss/kiosk messaging |
| 14 | Reconnection reconciliation | Inbound `POLL` + outbound drain; recovery status recorded |

**Constraint:** Do not mutate Rack Centre production Odoo. LIVE write-back demonstrations require an explicitly confirmed staging write token and LIVE mode. This session did not claim fabricated successful LIVE synchronization.

## 10. Remaining limitations

- Resilience worker must be scheduled by the host (no in-process cron on Vercel alone).  
- SIMULATED outbound still accepts locally during an Odoo outage (by design); LIVE mode is required to demonstrate deferred real delivery.  
- Full multi-node application failover is documented below but not live-tested in this POC.  
- Kiosk cannot complete check-in without Entriss.  
- Historical SIMULATED successes are intentionally never bulk-replayed to Odoo.

## 11. Failover design walkthrough (POC)

The POC permits failover to be demonstrated as a design walkthrough. **Live failover was not tested.**

```text
                    ┌─────────────────┐
   Operators /      │  Load balancer  │
   Kiosks ─────────▶│  / VIP          │
                    └────────┬────────┘
                             │
              ┌──────────────┴──────────────┐
              ▼                             ▼
     ┌─────────────────┐           ┌─────────────────┐
     │ Primary app     │           │ Secondary app   │
     │ (Entriss Next)  │           │ (warm standby)  │
     └────────┬────────┘           └────────┬────────┘
              │                             │
              └──────────────┬──────────────┘
                             ▼
                    ┌─────────────────┐
                    │ PostgreSQL      │
                    │ (HA / managed)  │
                    │ outbound queue  │
                    │ projections     │
                    └────────┬────────┘
                             │
                    ┌────────┴────────┐
                    ▼                 ▼
             ┌────────────┐    ┌────────────┐
             │ Odoo API   │    │ Local LAN  │
             │ (optional) │    │ kiosks     │
             └────────────┘    └────────────┘
```

| Topic | Design |
| --- | --- |
| Primary application server | Serves UI/API; runs or receives resilience cron |
| Secondary application server | Standby identical deploy; takes traffic on primary failure |
| Database availability | Managed PostgreSQL with backups; queue and projections are the source of truth during Odoo loss |
| Local kiosk connectivity | Kiosks need Entriss (LAN or WAN). If Entriss is down, refuse unsafe check-in |
| Odoo connection | Best-effort; outage → operate on last sync + queue |
| Outbound event queue | Durable in DB; drained after Odoo returns |
| Recovery procedure | 1) Confirm DB healthy 2) Fail over VIP/app 3) Confirm `/api/health` 4) Run resilience worker 5) Verify Integrations connectivity + pending=0 |
| Failure scenarios | Odoo down (continue locally); app primary down (fail over); DB down (hard outage — escalate); kiosk offline (do not grant access) |

## 12. Goal status

**Demonstrable for POC:** Rack Centre can continue processing previously synchronized approved visitors while Odoo is unavailable, queue operational changes, and automatically resume delivery/inbound recovery when connectivity returns — without claiming full kiosk offline capability or untested live failover.
