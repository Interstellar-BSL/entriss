# Azure Migration Readiness — Rack Centre POC

**Date:** 13 December 2026  
**Scope:** Can Rack Centre leave Vercel + Neon for Azure without harming Entriss production or surprising costs?  
**Constraints honored:** No Azure resources created, no Entriss production changes, no deploys, no database migrations, no credentials disclosed.

---

## 1. Executive verdict

| Question | Answer |
|----------|--------|
| Can Rack Centre move to Azure safely? | **Yes, if isolated** — separate Web App (and preferably separate database) from Entriss Production. |
| Can it reuse the existing Azure app safely? | **Not as the Production slot of `entriss-visitor-system`** — that path is Entriss production deploy. |
| Is Azure hosting “free”? | **No.** Do not assume free. F1 Free exists but is a poor fit for this Next.js standalone POC. |
| Blocking issue today | **Neon transfer quota exhausted (`53000`)** until **1 January 2027** (or a plan upgrade). Any cutover that needs a live dump/migrate from Neon is at risk while reads fail. |
| Lowest-cost safe approach | **Keep Entriss Production untouched.** Prefer (A) wait/upgrade Neon and stay on Vercel for POC, or (B) add a **second** Azure Web App on an **existing** App Service Plan (incremental compute often $0) + a **separate** small PostgreSQL for POC only. |

Rack Centre is **not a separate codebase**. It is org-scoped behaviour (`slug: rack-centre`) inside the same Entriss Next.js monolith. “Migrating Rack Centre” means **hosting another deployment of this app** (and its database), not shipping a second product binary.

---

## 2. Existing Azure deployment (from repository evidence)

### 2.1 Confirmed from GitHub Actions

Workflow: [`.github/workflows/main_entriss-visitor-system.yml`](../../.github/workflows/main_entriss-visitor-system.yml)

| Item | Value (repo-visible) |
|------|----------------------|
| **App Service (Web App) name** | `entriss-visitor-system` |
| **Deployment slot** | `Production` |
| **Trigger** | Push to **`main`**, plus `workflow_dispatch` |
| **Build** | Node 20, `npm ci`, `npm run build` (`output: 'standalone'` in `next.config.ts`) |
| **Package** | Zip of `.next/standalone` + `.next/static` + `public` |
| **Auth to Azure** | OIDC via `azure/login@v2` (client / tenant / subscription IDs held in **GitHub secrets** — not repeated here) |
| **Deploy action** | `azure/webapps-deploy@v3` → app-name `entriss-visitor-system` |
| **Build-time secrets used** | `DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL` (GitHub Actions secrets) |
| **CI quality gates** | **None** — no typecheck, tests, lint, or `prisma migrate deploy` in this workflow |

### 2.2 Not visible in repository (must confirm in Azure Portal / CLI)

| Item | Status in this assessment |
|------|---------------------------|
| **Subscription display name / ID** | Bound in GitHub secrets only; **not inspected** (Azure CLI unavailable on this machine) |
| **Resource group** | **Not in repo** |
| **App Service Plan name / SKU** (F1, B1, S1, …) | **Not in repo** |
| **Region** | **Not in repo** |
| **Always On / Linux vs Windows** | **Not in repo** (standalone Node strongly implies Linux Node stack) |
| **Azure Database for PostgreSQL** | **Not referenced** in workflows or infra-as-code |
| **App Settings** on the Web App | Live only in Azure (env for Graph, Odoo, etc.) |

### 2.3 Azure CLI inspection

```
az account show
```

**Result:** Azure CLI (`az`) is **not installed** (or not on `PATH`) on this workstation. No live inventory of App Service Plans, Web Apps, PostgreSQL Flexible Servers, credits, or Cost Management was possible.

**Follow-up (read-only, operator):** install Azure CLI, `az login`, then:

```bash
az webapp show --name entriss-visitor-system --resource-group <rg> -o table
az appservice plan show --name <plan> --resource-group <rg> -o table
az postgres flexible-server list -o table
az consumption budget list  # if used
az account show -o table
```

Do not create resources while confirming.

### 2.4 Related Entriss / POC hosting (docs)

| Platform | Role |
|----------|------|
| **Azure** `entriss-visitor-system` | Entriss production path from **`main`** |
| **Vercel Hobby** `rackcentre-poc.vercel.app` | Rack Centre POC surface (deploy wiring largely outside repo; root `vercel.json` has no crons) |
| **Neon PostgreSQL** | POC / local `DATABASE_URL` target (`entriss_db`); monthly **5 GB** network transfer exhausted; reset **1 January 2027** |

Same multi-tenant database historically holds Entriss Demo **and** Rack Centre org data (see environment setup notes). Production Azure `DATABASE_URL` may or may not be the same Neon instance — **confirm in App Settings without pasting secrets into docs**.

---

## 3. Available hosting capacity (conceptual)

Because Rack Centre runs **inside** Entriss:

| Option | Reuses existing Azure? | Isolates Entriss Production? | Notes |
|--------|------------------------|------------------------------|-------|
| Deploy POC commits to **`entriss-visitor-system` Production** | Yes | **No** | Highest blast radius; same slot Entriss users hit |
| Second **deployment slot** (e.g. `poc`) on same Web App | Same plan | Partial | Needs Standard+ for slots; still one app identity; easy to mis-point prod DB |
| **Second Web App** on **same App Service Plan** | Plan capacity | **Yes** (if separate app settings + DB) | Often **$0 extra compute** if plan already paid; plan SKU must support another app |
| **Second Web App + new plan** | No | Yes | Full incremental App Service cost |
| Stay on **Vercel Hobby** | N/A | Yes | Zero Azure risk; blocked today by Neon quota, not by Vercel compute alone |
| **On-premises** Next.js | N/A | Yes | Best for USB/BioStar/local devices; ops burden on site |

**App Service Free (F1):** Microsoft positions it for trials; shared CPU (~60 minutes/day), no production SLA, limited storage. A always-on Next standalone + background notification resume + optional resilience HTTP worker is a **poor** F1 fit. Treat F1 as experimentation only, not a POC desk for reception/kiosk.

**Existing paid plan (B1+ / S1+):** If Entriss already pays for a dedicated plan, hosting a second small Web App on that plan is usually the cheapest Azure **compute** path — confirm SKU limits and CPU/RAM headroom first.

---

## 4. Database options

| Option | Fits “don’t touch Entriss prod”? | Cost posture | Notes |
|--------|----------------------------------|--------------|-------|
| **Reuse Azure prod `DATABASE_URL` as-is** | **Unsafe** | $0 incremental | Mixed tenants; schema/migration/load from POC can affect Entriss |
| **Same Postgres, Rack Centre org only** | Risky | $0 | Still shared instance; Neon-style transfer/CPU contention; migration still touches shared store |
| **New Neon project** (POC only) | Yes | Neon plan (free tier transfer limits again) | Easy Prisma target; watch transfer; may need Neon paid if POC chatty |
| **Azure Database for PostgreSQL Flexible Server** (new) | Yes | **Paid** (see estimates) | Best Azure-native isolation; not free by default |
| **Azure free-account PostgreSQL credit** | Maybe | Time-boxed | New Free accounts sometimes include limited Flexible Server hours for 12 months — **verify in your subscription’s Free services / Cost Management**; never assume |
| **On-prem Postgres** | Yes | Hardware/ops | Viable for site POC with local app |

### 4.1 Does Azure PostgreSQL already exist?

**Unknown from repo + this machine.** No Bicep/Terraform/ARM, and no `az postgres` inventory. Operator must list Flexible Servers (and any Single Server leftovers) in the Entriss subscription.

### 4.2 Estimated incremental Azure DB cost (list-price ballpark, East US, USD)

Public list estimates (not a quote; region/agreement/tax vary):

| SKU | Rough monthly |
|-----|----------------|
| Flexible Server **Burstable B1ms** + ~32 GiB storage | **~$16** |
| Flexible Server **B2ms** + more storage | **~$100+** |
| General Purpose small (e.g. D2ds_v5) | **~$130+** compute alone |

App Service Linux **B1** (if a **new** plan is required): roughly **~$12/month** list in East US.  
**Same existing plan, second app:** often **$0** added compute.

Egress: app and DB in the **same Azure region** keeps Postgres transfer cheaper than Neon free-tier cross-cloud chatty lists (Base64 photos still enlarge rows — see Neon optimization work).

---

## 5. Free-tier / credits

| Source | Reality check |
|--------|----------------|
| App Service **F1** | $0 but unsuitable for reliable POC desk |
| Azure **Free account** / trial credits | Subscription-specific; may include limited Flexible Server hours — **confirm in portal**; expires |
| Microsoft for Startups / EA / CSP discounts | Unknown without billing access |
| Vercel Hobby | $0 platform; cron limits; not Azure |
| Neon free | Transfer **already exhausted** this period |

**Rule for planning:** budget as if **App Service Plan (if new) + Flexible Server B1ms** are paid. Treat free credits as a temporary discount only after portal confirmation.

---

## 6. Comparison matrix

| Dimension | Existing Azure (`entriss-visitor-system`) | Separate Azure Web App | Current Vercel Hobby | On-premises |
|-----------|------------------------------------------|-------------------------|----------------------|-------------|
| **Entriss prod safety** | Low if shared Production slot/DB | High if separate app+DB | High | High |
| **Incremental $** | $0 if reuse same deploy | Low if same plan; else plan+DB | $0 (+ Neon) | CapEx/ops |
| **Deploy path** | Already wired to `main` | New Web App + workflow/app settings | Outside repo | Manual/`pm2`/IIS/etc. |
| **Minute resilience worker** | WebJob / Logic App / external HTTP | Same | External scheduler (Hobby cron weak) | Windows Task Scheduler / cron |
| **Neon quota impact** | If prod DB ≠ Neon, unaffected; if same Neon, **prod also blocked** | New DB avoids Neon | Blocked until reset/upgrade | Local PG independent |
| **Hardware (USB/BioStar)** | Cloud cannot see kiosk USB | Same | Same | **Best** |
| **Ops complexity** | Lowest if already live | Medium | Low | Highest |

---

## 7. Database migration risks while Neon is over quota

| Risk | Detail |
|------|--------|
| **`53000` / transfer exhausted** | `pg_dump`, Prisma introspect, migrate deploy, and app reads may **fail** until reset (**1 Jan 2027**) or Neon plan upgrade. |
| **Cannot prove dump completeness** | Partial exports while quota flakes produce silent data loss. |
| **Shared Neon with Entriss Demo** | Dumping “everything” may include non–Rack Centre tenants; restoring into Azure prod DB would pollute Entriss. |
| **Schema drift** | Azure prod may already be on a different migration head than POC Neon — never run POC migrate against Entriss prod. |
| **Base64 + `rawSnapshot` size** | Dump/restore volume and time are large; favors object storage later, not blocking isolation. |
| **Cutover without dump** | Fresh Azure PG + re-import from Odoo (inbound sync) rebuilds access requests/visits without Neon — may lose POC-only pre-check-in / identity / HSE state unless exported earlier. |
| **Pointing Azure prod at Neon** | If Entriss Azure already uses this Neon host, **Entriss production is already in the blast radius** of the quota — verify immediately in App Settings (host name only). |

**Safe migration postures while Neon is broken:**

1. **Wait** for Neon reset / temporary Neon paid transfer, then dump **Rack Centre org only** (or full DB into a **new** Azure PG — never into Entriss prod).  
2. **Bypass Neon:** new empty Azure PG + Odoo re-sync into a fresh `rack-centre` org (accept POC state loss).  
3. **Do not** run migrations or restores against Entriss Production database.

---

## 8. Recommended lowest-cost safe migration approach

### Recommended path (ordered)

**Phase 0 — Confirm (read-only, no changes)**  
1. Azure Portal: resource group, App Service Plan SKU, region, Always On for `entriss-visitor-system`.  
2. Confirm whether Production `DATABASE_URL` host is Neon or Azure PostgreSQL (document **hostname only**).  
3. Cost Management: free credits / budgets.  
4. List existing Flexible Servers.

**Phase 1 — Decide DB (pick one)**  
- If Neon host is **only** POC: wait for reset **or** short Neon upgrade to dump, then restore to a **new** Azure Flexible Server (B1ms) **or** new Neon project.  
- If Neon is also Entriss Azure prod: treat as **P0 production risk**; upgrade Neon or move Entriss DB with a controlled ops plan (out of POC scope, but urgent).  
- Prefer **empty Azure PG + Odoo re-import** if POC data is disposable and Neon remains unreadable.

**Phase 2 — App hosting**  
- **Do not** deploy POC experiments to `entriss-visitor-system` Production.  
- Prefer **new Web App** (e.g. `rackcentre-poc`) on the **existing** App Service Plan if headroom exists.  
- Copy **POC-only** app settings; point `DATABASE_URL` at the **POC** database; set `NEXTAUTH_URL` / `NEXT_PUBLIC_APP_URL` to the POC hostname.  
- Add a GitHub workflow (or slot) that deploys a **named POC app**, not Production Entriss — still no auto-merge of experimental branches to Entriss `main` without review.

**Phase 3 — Workers**  
- Schedule `POST /api/v1/internal/odoo/resilience` via Azure Logic App / Container ping / external cron with Bearer secret (same pattern as Hobby).  
- Keep BioStar/USB on site agents or on-prem kiosk hosts.

**Cheapest “do almost nothing” alternative**  
Stay on Vercel Hobby; fix Neon (wait until **1 Jan 2027** or paid transfer). **Zero Azure risk** to Entriss. Accept Vercel cron/Hobby limits already documented.

---

## 9. Additional resources likely required (estimate)

| Resource | Need? | Est. incremental cost |
|----------|-------|------------------------|
| Existing App Service Plan capacity | Confirm | Often **$0** |
| New App Service Plan (only if needed) | Maybe | ~**$12+/mo** (Linux B1 list) |
| New Web App | Yes for isolation | Usually included in plan |
| Azure PostgreSQL Flexible (B1ms) | Yes if leaving Neon | ~**$16+/mo** list |
| Deployment slot on Standard+ | Optional | Plan upgrade if currently Basic |
| Scheduler (Logic App / cron) | Yes for Odoo resilience | Often pennies–few $/mo |
| Redis | Optional | Not required for POC; noted for multi-instance rate limits |
| Blob storage for photos | Optional later | Reduces DB egress |

**Budget band for isolated Azure POC:** roughly **$0–20/mo** if plan headroom + free credits/Neon alternative; **~$15–40/mo** if new B1 plan + B1ms Postgres at list rates. Confirm with Azure Pricing Calculator for your region.

---

## 10. Risks (summary)

1. **Deploying POC to Entriss Production slot** — config/regression risk for live Entriss.  
2. **Shared database** — migrations, load, and Neon quota shared with Entriss.  
3. **Neon unreadable** — dump/migrate blocked; incomplete cutover.  
4. **Unknown App Service Plan SKU** — F1 cannot carry Always On POC; Basic may lack slots.  
5. **Assuming free Azure** — Flexible Server and dedicated plans bill continuously.  
6. **Secret sprawl** — second app needs its own secrets; avoid copying Entriss prod credentials into chat/docs.  
7. **Hardware** — Azure cannot replace on-prem for USB fingerprint/QR wedge; hybrid remains.  
8. **CI gap** — current Azure workflow does not gate typecheck/tests/migrate.

---

## 11. Recommended next steps (no execution in this assessment)

1. Install/authenticate Azure CLI; run **read-only** inventory of Web App, plan SKU, RG, subscription, PostgreSQL.  
2. Confirm Entriss Production database **hostname** (Neon vs Azure) without exporting passwords.  
3. Choose: **Vercel+Neon wait/upgrade** vs **isolated Azure Web App + separate Postgres**.  
4. If Azure: create resources only after written cost approval (out of scope for this doc’s execution ban).  
5. Keep Entriss `main` → `entriss-visitor-system` Production unchanged until POC is proven on a separate app.  
6. Re-read [`Neon-Network-Transfer-Optimization.md`](./Neon-Network-Transfer-Optimization.md) before any dump — reduce transfer when Neon recovers.

---

## 12. Evidence limits

| Source | Used |
|--------|------|
| Repo workflow + `next.config.ts` + analysis docs | Yes |
| Live Azure Portal / `az` inventory | **No** — CLI missing |
| Neon console billing | Documented exhaustion only; no live GB chart in this pass |
| Exact Entriss App Settings | Not read (credentials) |

This document is a **readiness assessment**, not an approval to spend or a migration runbook with executed steps.
