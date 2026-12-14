# Neon Connection Stability Validation

**Date:** 14 December 2026  
**Database:** `entriss_db`  
**Host:** `ep-odd-leaf-aqd6n6lr-pooler.c-8.us-east-1.aws.neon.tech` (pooler)  
**Probe:** `npx tsx --env-file=.env scripts/neon-connection-stability-probe.ts`  
**Raw evidence:** [`_neon-connection-stability-raw.json`](./_neon-connection-stability-raw.json)

## Verdict

**Neon connectivity is stable for this observation window.**  
**27/27** read-only samples succeeded (**100%**). No `EAI_AGAIN`, connection-timeout, or terminated-connection errors during the probe. Notification polling optimizations remain active. Safe to proceed with controlled Odoo check-in/checkout write-back from a connectivity standpoint.

---

## 1. Confirmed findings

| Check | Result |
| --- | --- |
| DNS / port 5432 (manual, prior) | Passed (operator) |
| Prisma migrate status (prior) | Schema up to date |
| Pooler host in use | Yes (`*-pooler.*`) |
| Prisma + `pg` Pool | Active via `@prisma/adapter-pg` |
| Hot-reload pool reuse | **Hardened** — Pool stored on `globalThis` with PrismaClient |
| Notification poll interval | **60s**, authenticated only, hidden-tab pause, in-flight guard |
| Session refetch | 5 minutes, no focus refetch |
| Connection string changed | **No** |
| Migrations run | **No** |
| Records mutated by probe | **No** |

### Prior application symptoms (context)

| Symptom | Likely cause |
| --- | --- |
| `EAI_AGAIN` | Transient DNS failure (often local resolver / intermittent network) |
| Connection timeout / terminated | Neon idle close, cold start, or pool exhaustion under overlapping polls |
| `DATABASE_ERROR` 500 | App maps Prisma/pg failures via `handleApiError` |

Manual Resolve-DnsName / Test-NetConnection / Cloudflare lookup already passed before this probe.

---

## 2. Prisma connection pool

File: `lib/db/client.ts`

| Setting | Value |
| --- | --- |
| Adapter | `PrismaPg` + `pg.Pool` |
| `max` | **5** |
| `idleTimeoutMillis` | **20_000** |
| `connectionTimeoutMillis` | **10_000** |
| `keepAlive` | **true** |
| Idle error handler | Logs `[db] idle connection closed` (pool replaces client) |
| Dev singleton | `globalThis.prisma` + **`globalThis.pgPool`** |

### Hot reload

Previously only `PrismaClient` was pinned on `globalThis`. The underlying `Pool` was created inside the client factory; if HMR ever reconstructed the client, a second Pool could leak connections toward Neon.

**Fix implemented:** reuse a single `pg.Pool` from `globalThis.pgPool` across hot reloads. Connection string unchanged.

---

## 3. Notification polling (verified active)

`components/notifications/notification-bell.tsx`:

| Behavior | Active |
| --- | --- |
| `POLL_INTERVAL_MS = 60_000` | Yes |
| Poll only when `status === "authenticated"` | Yes |
| Pause when `document.visibilityState === "hidden"` | Yes |
| Skip overlapping in-flight requests | Yes |
| Abort on unmount | Yes |
| Stop on HTTP 401 | Yes |

This reduces Neon pressure that previously amplified timeouts under concurrent API load.

---

## 4. Observation window results

| Parameter | Value |
| --- | --- |
| Rounds | 8 |
| Pause between rounds | 2s |
| Samples | 27 (org lookup, `SELECT 1`, access-request list ×4, notification list ×4, recovery `SELECT 1`) |
| Duration | ~1 minute wall clock |

### Success / failures

| Metric | Value |
| --- | --- |
| Success rate | **100%** (27/27) |
| Timeout / DNS failures | **0** |
| Failures | none |

### Query latency (successful samples)

| Stat | ms |
| --- | --- |
| min | **201** |
| p50 | **240** |
| p95 | **1466** |
| max | **1467** |

| Path | Typical latency |
| --- | --- |
| `SELECT 1` / org slug | ~200–280 ms |
| Notification list (limit 10) | ~220–250 ms |
| Access request list (limit 10) | ~1.2–1.5 s (app logic + Neon RTT; still succeeding) |
| Recovery `SELECT 1` after window | **201 ms** |

### Pool utilization (during probe)

| Metric | Observed |
| --- | --- |
| `totalCount` | 2 (of max 5) |
| `idleCount` | 1–2 |
| `waitingCount` | **0** throughout |

No queueing on the local pool during the bounded test.

---

## 5. Recovery

| Check | Result |
| --- | --- |
| Idle connection error handler present | Yes |
| Final `SELECT 1` after multi-round load | **OK (201 ms)** |
| Transient failure injection | Not performed (would require breaking DNS/network); no failures occurred to recover from |

Application recovery model: `pg` pool discards broken idle clients on `error` and opens replacements on the next checkout. Transient DNS (`EAI_AGAIN`) remains an environmental risk outside the app.

---

## 6. Fixes implemented

1. **`globalThis.pgPool` singleton** — prevent duplicate Pools under Next.js hot reload.  
2. **`getPgPoolStats()`** — read-only pool counters for probes (no secrets).  
3. Typecheck cleanup on prior write-token script (`state` / `name` DTO fields) so `tsc` passes.

No DATABASE_URL / provider / migration / auth changes.

---

## 7. Remaining issues

1. **Cross-Atlantic RTT** — ~200 ms floor to Neon us-east-1 from this workstation is expected; not a failure.  
2. **Access-request list still ~1.2–1.5 s** — stable but above the stretch target of &lt;1 s; already SQL-paged; optional indexes remain unapplied (see performance note).  
3. **Historical `EAI_AGAIN`** — can still recur if local DNS flakes; app cannot eliminate ISP/resolver outages.  
4. **Neon free idle suspend** — first query after long idle may be slower; keepAlive + pooler mitigate but do not remove cold starts entirely.  
5. **Production multi-instance** — each Node process has its own pool of 5; scale instances carefully against Neon connection limits.

---

## 8. Validation checklist

| Item | Result |
| --- | --- |
| Organization lookup | **Pass** |
| Access Request list | **Pass** (all 4 samples) |
| Notification list | **Pass** (all 4 samples) |
| Prisma read-only queries | **Pass** |
| TypeScript typecheck | **Pass** (after DTO field fix) |

---

## 9. Go / no-go for Odoo check-in write-back

| Gate | Status |
| --- | --- |
| Neon reachable | **Yes** |
| Stable success rate this window | **100%** |
| Pool not saturated | **Yes** |
| Notification poll storm mitigated | **Yes** |

**Recommendation:** Proceed with controlled Odoo check-in/checkout staging write-back. Prefer short, single-visitor operations; if `EAI_AGAIN` or timeout reappears, retry once after a brief backoff rather than bulk writes.
