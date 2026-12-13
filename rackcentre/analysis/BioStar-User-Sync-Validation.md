# BioStar 2 Live User Synchronization Validation

**Date:** 13 Dec 2026  
**Lab:** BioStar 2 v2.9.12 @ `https://127.0.0.1`  
**Entriss org:** Rack Centre (`rack-centre`)  
**Mode:** `BIOSTAR_MODE=live`  
**Scope:** One controlled visitor only — no cards, doors, access groups, or fingerprints.

**Raw evidence:** `rackcentre/analysis/_biostar-sync-validation-raw.json`

---

## Verdict

**Proven:** Entriss can create/link a real BioStar user for one Rack Centre visitor, retrieve it by id, re-run sync without duplicates, persist the opaque BioStar reference, and write audit rows. Administrator (`user_id=1`) was not modified.

---

## Controlled test subject

| Field | Value |
|-------|--------|
| Visitor | Dev Leumas |
| Entriss visitor id | `434755cc-42eb-40aa-8ce1-c77c91530776` |
| Entriss visit id | `8ce26a7b-6669-4632-9819-f8c151775d8f` |
| Company | Rack Centre Ltd |
| Visit status | APPROVED |
| Visit window | `2026-11-23T07:20:00.000Z` → `2026-12-18T07:00:00.000Z` |

Service used: `ensureBioStarUser(visitorId, visitId)`.

---

## User creation result

| Item | Result |
|------|--------|
| BioStar `user_id` | `910465027` |
| BioStar `login_id` | `e_910465027` |
| Name | Dev Leumas |
| Initial create path | User appeared in BioStar after the first live create attempt (prior run hit Neon transaction timeout after BioStar accept). Validation run then **linked/updated** the existing user (`created: false`, `updated: true`). |
| Admin account | Untouched (`user_id=1` / `admin` still present) |

**Fix applied during validation:** BioStar error `131082` (*Invalid length of Login ID*) rejected `entriss_<cuid>` (~33+ chars). Mapper now uses short stable ids `e_<deterministicUserId>` (≤32 chars) in `biostar-mapper.ts`.

---

## User retrieval result

`GET /api/users/910465027` after sync:

| Field | Expected | Actual | Match |
|-------|----------|--------|-------|
| name | Dev Leumas | Dev Leumas | Yes |
| user_id | 910465027 | 910465027 | Yes |
| login_id | e_910465027 | e_910465027 | Yes |
| start_datetime | 2026-11-23T07:20:00.00Z | 2026-11-23T07:20:00.00Z | Yes |
| expiry_datetime | 2026-12-18T07:00:00.00Z | 2026-12-18T07:00:00.00Z | Yes |
| disabled | false | false | Yes |

`GET /api/users` (limit 50) listed exactly two users: Administrator + Dev Leumas.

---

## Idempotency result

Second `ensureBioStarUser` with the same visitor/visit:

| Check | Result |
|-------|--------|
| Same BioStar user id | Yes (`910465027`) |
| Second run created a new user | **No** (`created: false`) |
| Second run updated existing | **Yes** (`updated: true`) |
| Total BioStar users after both runs | Still **2** (Admin + Dev Leumas) |
| Entriss stored link | `biostarUserId=910465027`, `loginId=e_910465027`, `lastVisitId` matches visit |

---

## Visit validity mapping

| Entriss | BioStar |
|---------|---------|
| `Visit.windowStart` | `User.start_datetime` |
| `Visit.windowEnd` | `User.expiry_datetime` |

Mapped values matched retrieval exactly (see table above). No NIN, Prembly, email, phone, card, or fingerprint fields were sent.

---

## Entriss persistence / integration status

| Store | Result |
|-------|--------|
| `Organization.settings.biostarLinks[visitorId]` | Persisted after both ensures |
| `IntegrationConnection` key `biostar` | `CONNECTED`, `lastError=null`, `lastSuccessAt` updated |
| Reception `IMPLEMENTED_ACCESS_CONTROL.biostar` | Remains `false` (honest reception strip) |

---

## Audit evidence

Recent audits for this visitor (no passwords/session tokens logged):

| Action | When (UTC) | Notes |
|--------|------------|-------|
| `BIOSTAR_USER_UPSERTED` | 2026-12-13T00:50:15Z | Second ensure (`updated: true`) |
| `BIOSTAR_USER_UPSERTED` | 2026-12-13T00:50:12Z | First ensure of successful run |
| `BIOSTAR_USER_SYNC_FAILED` | 2026-12-13T00:49:38Z | Earlier Neon interactive-transaction timeout after BioStar had already accepted the user |

Transaction timeout on link persistence was mitigated by raising `saveBioStarLink` transaction `maxWait`/`timeout`.

---

## BioStar administration visibility

API enumeration of the lab user directory shows:

1. Administrator (`1` / `admin`) — pre-existing  
2. **Dev Leumas** (`910465027` / `e_910465027`) — Entriss-synced visitor  

That is the same user record the BioStar 2 administration UI loads from the local server. No cards, doors, or biometrics were assigned.

---

## Tests / typecheck

| Check | Result |
|-------|--------|
| `lib/integrations/biostar/*.test.ts` | **11 passed** |
| `npm run typecheck` | **Passed** |

---

## Remaining integration gaps

1. **Reception Connected flag** — still gated off until product decides to flip `IMPLEMENTED_ACCESS_CONTROL.biostar`.  
2. **`POST /api/v2/users/search` by login_id** — unreliable in this lab build for duplicate pre-check; idempotency currently relies on stored link + deterministic `user_id` + `GET /api/users/{id}`.  
3. **Cards / doors / access groups** — not in Phase 1.  
4. **Fingerprint enrollment** — not started; DigitalPersona templates still not assumed BioStar-compatible.  
5. **Checkout revoke / POC deletion confirmation** — not exercised.  
6. **Neon latency** — first sync can still race BioStar success vs Entriss link write; retries via `ensureBioStarUser` recover correctly.  
7. **Automated UI screenshot of BioStar admin** — not required for proof; directory listing via authenticated API is authoritative for this lab.

---

## Goal check

Real Entriss visitor → BioStar 2 user synchronization is **proven** for one controlled Rack Centre visitor on the local BioStar 2.9.12 lab, including retrieval, validity mapping, idempotent re-sync, Entriss reference persistence, and audit evidence.
