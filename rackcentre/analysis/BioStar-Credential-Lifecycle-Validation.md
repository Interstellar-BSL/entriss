# BioStar 2 Card and Access Lifecycle Validation

**Date:** 13 Dec 2026  
**Lab:** BioStar 2 v2.9.12 @ `https://127.0.0.1`  
**Entriss org:** Rack Centre (`rack-centre`)  
**Mode:** `BIOSTAR_MODE=live`  
**Scope:** One controlled visitor — card/access lifecycle only. No doors, access groups, fingerprint enrollment, or HID changes. No full visitor directory sync.

**Raw evidence:** `rackcentre/analysis/_biostar-credential-lifecycle-raw.json`

---

## Verdict

**Proven on lab:** Entriss → BioStar user → visit-window validity → checkout revocation (expire + clear credentials), with Entriss link status, reception labels, and audits.

**Card assignment success path:** Implemented and fail-closed. Lab has **zero** Entriss `AccessCard` rows and **zero** BioStar enrolled cards, so assignment correctly refused rather than inventing a card number. Duplicate-safe enroll/assign logic is in place for when a real AccessCard exists.

---

## Controlled test subject

| Field | Value |
|-------|--------|
| Visitor | Dev Leumas |
| Entriss visitor id | `434755cc-42eb-40aa-8ce1-c77c91530776` |
| Entriss visit id | `8ce26a7b-6669-4632-9819-f8c151775d8f` |
| BioStar user id | `910465027` |
| BioStar login id | `e_910465027` |
| Visit window | `2026-11-23T07:20:00.00Z` → `2026-12-18T07:00:00.00Z` |

---

## Swagger / card assignment format

Local Swagger UI (`/api/docs`, `/api/swagger.json`) returned **Permission Denied (code 20)** for the lab operator. Card format was confirmed from the live New Local API on the same install:

| Step | Endpoint | Lab result |
|------|----------|------------|
| Card types | `GET /api/cards/types` | CSN `id=0`, `type=1` (plus Wiegand/mobile/QR types unused) |
| List cards | `GET /api/cards` | `total=0` |
| Enroll | `POST /api/cards` | Requires `Card.card_id` (missing → code `415` Invalid Card ID) |
| Assign | `PUT /api/users/{id}` | `User.cards: [{ id: "<enrolledCardDbId>" }]` |
| Clear | `PUT /api/users/{id}` | `User.cards: []` |

Supported Entriss mapping for CSN:

1. Read `AccessCard.cardNumber` (never invent).  
2. Normalize digits for `card_id`; keep original as `display_card_id`.  
3. `POST /api/cards` with `card_type: { id: "0", type: "1" }` if not already enrolled.  
4. `PUT` user with the enrolled BioStar card DB `id`.  
5. Align user `start_datetime` / `expiry_datetime` to the visit window.

---

## Card assignment result

| Check | Result |
|-------|--------|
| Entriss AccessCards for visitor | **0** |
| Entriss AccessCards (entire DB) | **0** |
| Odoo snapshot cards (recent requests) | **None** |
| `assignBioStarCard` | **Refused** — `BIOSTAR_CARD_REQUIRED` |
| Invented card number | **No** |
| Audit | `BIOSTAR_PROVISIONING_FAILED` with `reason: NO_ACCESS_CARD` |
| BioStar user cards after attempt | Still `[]` |

Services/APIs ready for a real card when present:

- `assignBioStarCard` / `POST /api/v1/integrations/biostar/cards/assign`  
- Idempotent if the same card is already on the user  
- Writes `BIOSTAR_CARD_ASSIGNED` + `BIOSTAR_ACCESS_UPDATED`  
- Sets link `accessStatus` to `access_active` (reception: **Access active**)

---

## Access validity result

After `ensureBioStarUser` (before revoke):

| Field | Entriss visit | BioStar user | Match |
|-------|---------------|--------------|-------|
| Start | `2026-11-23T07:20:00.000Z` | `2026-11-23T07:20:00.00Z` | Yes |
| Expiry | `2026-12-18T07:00:00.000Z` | `2026-12-18T07:00:00.00Z` | Yes |
| Disabled | — | `false` | — |

Link status after ensure: `user_synced` → reception **BioStar user synchronized**.

---

## Revocation result

`revokeBioStarAccess` on Dev Leumas:

| Step | Result |
|------|--------|
| Link status before confirm | `revocation_pending` (written) |
| BioStar `expiry_datetime` | Set to `2026-12-13T01:06:50.00Z` (lab clock) |
| BioStar `cards` | Cleared (`[]`) — confirmed by `GET /api/users/910465027` |
| Doors / access groups | Untouched |
| Fingerprints | Untouched |
| Entriss link | `accessStatus=revoked`, `revokedAt` set |
| Reception label | **Revoked** |
| Audit | `BIOSTAR_CREDENTIAL_REVOKED` |

API: `POST /api/v1/integrations/biostar/access/revoke`.

---

## Idempotency result

| Operation | Second run | Result |
|-----------|------------|--------|
| `ensureBioStarUser` | Same visitor/visit | Same BioStar user id; `created: false` |
| `assignBioStarCard` (no AccessCard) | Repeat | Same fail-closed `BIOSTAR_CARD_REQUIRED` + audit |
| `revokeBioStarAccess` | After successful revoke | `alreadyRevoked: true`; no second BioStar mutate required |

---

## Reception / Entriss presentation

| Status value | Reception label |
|--------------|-----------------|
| `user_synced` | BioStar user synchronized |
| `card_assigned` | Card assigned |
| `access_active` | Access active |
| `revocation_pending` | Revocation pending |
| `revoked` | Revoked |

Shown on reception visitor cards when a BioStar link exists, and on visit detail under BioStar access. Fingerprint enrollment remains a separate badge/path.

`IMPLEMENTED_ACCESS_CONTROL.biostar` stays `false` for the strip-level Connected claim (honest until product flips it).

---

## Audit events exercised

| Action | Observed |
|--------|----------|
| `BIOSTAR_USER_UPSERTED` | Yes |
| `BIOSTAR_PROVISIONING_FAILED` | Yes (no AccessCard) |
| `BIOSTAR_CREDENTIAL_REVOKED` | Yes |
| `BIOSTAR_CARD_ASSIGNED` | Not yet — blocked by empty AccessCard inventory |
| `BIOSTAR_ACCESS_UPDATED` | Not yet — follows successful card assign |

---

## Tests / typecheck

| Check | Result |
|-------|--------|
| `lib/integrations/biostar/*.test.ts` + reception queue tests | **23 passed** |
| Lab script `scripts/biostar-credential-lifecycle-validate.ts` | **Passed** |

---

## Remaining fingerprint dependencies

1. Fingerprint enrollment is still separate from this credential lifecycle.  
2. DigitalPersona / HID capture paths were not modified.  
3. BioStar fingerprint template attach is not started; template format compatibility is still unproven.  
4. Reception fingerprint badge continues to use the existing biometric enrollment store, not BioStar credentials.

---

## Remaining card gap

To complete a live **Card assigned → Access active** proof on this lab:

1. Import or create a real Entriss `AccessCard` for the visitor from Odoo (or another authoritative source) — do not invent.  
2. Re-run `assignBioStarCard` for Dev Leumas (or another controlled visitor).  
3. Confirm BioStar `User.cards` and audits `BIOSTAR_CARD_ASSIGNED` / `BIOSTAR_ACCESS_UPDATED`.

Until then, fail-closed refusal is the validated, policy-correct behaviour.

---

## Goal check

Demonstrated on the local BioStar 2.9.12 lab for one visitor:

**Entriss → BioStar User → (Card Assignment ready / fail-closed) → Access Validity → Checkout Revocation**
