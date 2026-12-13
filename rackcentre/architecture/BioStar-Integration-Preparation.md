# BioStar 2 Integration Preparation — Rack Centre POC

**Date:** 13 Dec 2026  
**Organization:** `rack-centre`  
**Scope:** Architecture preparation only. No live BioStar API calls. No connector implementation. No HID capture changes. No fingerprint conversion. No raw sample storage. No database migrations. Do **not** claim BioStar is connected.

**Related:** `rackcentre/architecture/Biometric-Enrollment-Strategy.md`

**Local test context:** Rack Centre is installing the official Suprema BioStar 2 installer for a lab environment. This document prepares Entriss to consume that API once the server is reachable.

---

## 1. Current state (Entriss)

| Area | Status |
|------|--------|
| Reception strip keys `kantech` / `hid` / `biostar` | Present; UI honest |
| `IMPLEMENTED_ACCESS_CONTROL.biostar` | `false` — never presents **Connected** |
| `IntegrationConnection` row for `biostar` | Schema ready; unused by a real connector |
| BioStar API client | **Missing** |
| Access-control adapter interface | **Missing** |
| Reception card assignment to PACS | **Missing** (cards are Odoo-imported snapshots only) |
| HID DigitalPersona capture | Working (keep unchanged) |
| Fingerprint enroll/verify success | Refused until a vendor matching store confirms |
| DigitalPersona → BioStar templates | **Not assumed compatible** |

---

## 2. Existing integration extension points

Reuse these seams; do not invent a parallel status model.

### 2.1 Reception / status gate

| Extension | Path | Role |
|-----------|------|------|
| System catalog | `lib/rack-centre/reception-queue.ts` → `RECEPTION_SYSTEMS` | Key `biostar`, label “BioStar 2” |
| Implementation gate | `IMPLEMENTED_ACCESS_CONTROL.biostar` | Flip to `true` **only** after a real successful sync is evidenced |
| Presentation | `presentIntegration()` | Until implemented: stored `CONNECTED` still shows **Pending configuration** |
| Queue assembly | `lib/rack-centre/reception-queue.service.ts` | Loads `IntegrationConnection` for `biostar` |
| Reception UI | `components/rack-centre/reception/reception-page.tsx` | Access control status strip |

### 2.2 Connection health persistence

| Extension | Path | Role |
|-----------|------|------|
| Prisma model | `IntegrationConnection` (`key`, `status`, `lastSuccessAt`, `lastError`) | Upsert `key: "biostar"` after probe/sync |
| Pattern to mirror | `lib/devices/device-status.service.ts` (`upsertDeviceConnection`) | Same shape for BioStar health |

Statuses: `UNKNOWN` | `CONNECTED` | `DEGRADED` | `DISCONNECTED`.

### 2.3 Visitor / visit / card domain

| Domain object | Path / model | BioStar relevance |
|---------------|--------------|-------------------|
| `Visitor` | Prisma + visitor profile services | Maps to BioStar User |
| `Visit` (`windowStart` / `windowEnd`, check-in/out) | Prisma + visit detail | Maps to BioStar user validity / access period |
| `AccessCard` | Prisma — today Odoo-shaped (`odooCardId`, `cardNumber`, …) | Maps to BioStar card/credential; future BioStar external id must not overwrite Odoo identity without an explicit mapping store |
| Visit detail card projection | `lib/rack-centre/visit-detail.service.ts` | Displays stored card; assignment actor today is “Odoo import” |
| Fingerprint label | `enrollmentLabel` + `biometric-store` | Shows Enrolled only when opaque `enrollmentRef` exists |

### 2.4 Biometric store (opaque refs only)

| Piece | Path |
|-------|------|
| Record shape | `BiometricEnrollmentRecord` in `lib/devices/types.ts` |
| Persistence | `lib/devices/biometric-store.ts` → `Organization.settings.biometricEnrollments` |
| Service | `lib/devices/fingerprint.service.ts` |
| Capture (do not modify) | `lib/devices/fingerprint/browser/hid-fingerprint-client.ts` |

For BioStar-confirmed enrollment, use `provider: "suprema-biostar"` and an opaque BioStar user/credential reference — **never** Intermediate/raw/PNG bytes. Registry today rejects `suprema-biostar` as a fingerprint **device** adapter; BioStar enroll is a **PACS/device-scan** path, not a DigitalPersona adapter swap.

### 2.5 Client / audit patterns to mirror

| Pattern | Mirror from |
|---------|-------------|
| Config + `isConfigured()` | `lib/integrations/odoo/odoo-config.ts` |
| Typed client + retries | `lib/integrations/odoo/odoo-client.ts` |
| DTO / validate / mapper / errors | `lib/integrations/odoo/odoo-{dto,validate,mapper,errors}.ts` |
| Mode gate (no fake Connected) | `lib/rack-centre/odoo-outbound-adapter.ts` (`SIMULATED` \| `LIVE`) |
| Audit | `writeAuditLog` + `AUDIT_EVENTS` category `"integration"` |
| Masked secrets health | `lib/integrations/microsoft/graph-config.ts` style |

### 2.6 Product hooks (call sites later)

| Lifecycle moment | Intended BioStar action (future) |
|------------------|----------------------------------|
| Reception confirm / check-in | Ensure BioStar user exists; set validity; assign card credential if issued |
| Fingerprint enrollment (Suprema device) | Device scan → attach templates → store opaque ref |
| Checkout / visit end | Expire validity and/or revoke credentials; confirm deletion for POC |
| POC teardown | Bulk revoke BioStar visitor users created by Entriss |

No production call site invokes BioStar today. Reception check-in must not be blocked on BioStar until the connector is live and policy says so.

---

## 3. Proposed connector structure

Mirror the Odoo package layout; keep access-control orchestration separate from HID capture.

```
lib/integrations/biostar/
  biostar-config.ts       # env / org config, isBioStarConfigured(), masked summary
  biostar-errors.ts       # typed errors + retryability
  biostar-dto.ts          # wire DTOs (User, Card, Fingerprint status)
  biostar-validate.ts     # response → DTO
  biostar-mapper.ts       # Entriss Visitor/Visit/AccessCard → BioStar payloads
  biostar-client.ts       # session, HTTP, retries — implements BioStarApiClient
  biostar-session.ts      # login, bs-session-id cache, refresh, logout
  biostar-connection.ts   # upsert IntegrationConnection for key "biostar"

lib/rack-centre/access-control/
  interface.ts            # AccessControlConnector (biostar | kantech | hid)
  registry.ts
  biostar.connector.ts    # maps domain ops → BioStarApiClient
  access-control.service.ts  # check-in provision / check-out revoke orchestration

lib/services/biostar-sync.service.ts   # optional reconcile / health probe
app/api/v1/integrations/biostar/       # status, test-connection (later)
components/rack-centre/integrations/biostar-status-panel.tsx
```

**Do not** place BioStar logic inside `hid-fingerprint-client.ts` or rewrite DigitalPersona capture.

### 3.1 Proposed `BioStarApiClient` interface

```ts
/** Architecture contract — not implemented yet. No live calls. */
export interface BioStarApiClient {
  /** POST /api/login — obtain and cache bs-session-id. */
  authenticate(): Promise<BioStarSession>;

  /** Create visitor/user. Prefer idempotent create-or-get by external login_id / user_id scheme. */
  createUser(input: BioStarCreateUserInput): Promise<BioStarUser>;

  /** GET user by BioStar user id (and/or search by login_id). */
  getUser(userId: string): Promise<BioStarUser | null>;

  /** PUT /api/users/{id} — name, validity, groups, credentials. */
  updateUser(userId: string, patch: BioStarUpdateUserInput): Promise<BioStarUser>;

  /** Assign supported non-biometric credentials (card / PIN / etc. as licensed). */
  assignCredentials(
    userId: string,
    credentials: BioStarCredentialAssignment,
  ): Promise<BioStarCredentialResult>;

  /**
   * Enrollment status for a user — fingerprint present or not.
   * Must not return raw templates to Entriss callers.
   */
  getEnrollmentStatus(userId: string): Promise<BioStarEnrollmentStatus>;

  /**
   * Revoke or clear visitor credentials (card / fingerprint / expire user).
   * Prefer explicit revoke APIs; fall back to update that clears credentials + expiry.
   */
  revokeUserCredentials(
    userId: string,
    scope: BioStarRevokeScope,
  ): Promise<BioStarRevokeResult>;

  /** Optional health: authenticated GET that proves session + server reachability. */
  healthCheck(): Promise<{ ok: boolean; message: string }>;
}
```

Supporting types (conceptual):

| Type | Purpose |
|------|---------|
| `BioStarSession` | `{ sessionId, expiresAt?, operatorUserId? }` — session id never logged in full |
| `BioStarCreateUserInput` | name, login_id / external id, start/expiry datetime, user group ids |
| `BioStarUpdateUserInput` | partial user fields + validity window |
| `BioStarCredentialAssignment` | card id/number, PIN (if used), access groups — **no fingerprint blobs from DP** |
| `BioStarEnrollmentStatus` | `{ enrolled: boolean; fingerCount?: number; lastUpdatedAt?: string }` |
| `BioStarRevokeScope` | `"all" \| "cards" \| "biometrics" \| "expire_only"` |

Fingerprint **device scan** helpers (separate from the core client surface above, same package):

```ts
export interface BioStarFingerprintDeviceOps {
  /** POST /api/devices/:dev_id/scan_fingerprint — Suprema device only. */
  scanFingerprint(deviceId: string, options?: { enrollQuality?: number }): Promise<BioStarScanHandle>;
  /** Attach scan result to user via PUT /api/users/:id — templates stay in BioStar. */
  attachFingerprintToUser(userId: string, scan: BioStarScanHandle): Promise<BioStarEnrollmentStatus>;
  /** Optional: POST /api/server_matching/identify_finger — duplicate check. */
  identifyFingerprint(scan: BioStarScanHandle): Promise<{ matchedUserId: string | null }>;
}
```

Entriss must discard any template material returned in API responses after deriving status/refs — never persist `template0` / `template1` in PostgreSQL, settings JSON, or audit metadata.

---

## 4. Required BioStar endpoints (New Local API)

Target: **BioStar 2 New Local API** (built into BioStar **2.7.10+**; preferred over legacy Local API server). Exact paths must be re-confirmed against the installed Swagger UI (`https://<host>:<port>/swagger/index.html`).

| Capability | Method / path (documented) | Notes |
|------------|----------------------------|-------|
| Authenticate | `POST /api/login` | Body `{ "User": { "login_id", "password" } }`; read `bs-session-id` from **response headers** |
| List / search users | `GET /api/users` | Session header required |
| Create user | `POST /api/users` | May include credentials when licensed |
| Get / update user | `GET` / `PUT /api/users/{id}` | Validity, groups, fingerprint_templates attachment |
| Scan fingerprint | `POST /api/devices/{dev_id}/scan_fingerprint` | Requires Suprema-managed device id |
| Verify two scans | `POST /api/devices/{dev_id}/verify_fingerprint` | Same-finger check during enroll UX |
| Identify / duplicate | `POST /api/server_matching/identify_finger` | Server matching |
| Cards / credentials | Via user payload / card APIs in Swagger | Confirm exact card endpoints on installed version |
| Delete / disable user | Version-specific delete or disable | Confirm on lab install; prefer expire + clear credentials if delete restricted |

**Session header on all authenticated calls:** `bs-session-id: <value>`  
**Content-Type:** `application/json`

---

## 5. BioStar configuration required

### 5.1 Environment / config keys (proposed)

| Variable | Purpose |
|----------|---------|
| `BIOSTAR_BASE_URL` | e.g. `https://127.0.0.1:443` or lab host:port — no trailing slash |
| `BIOSTAR_LOGIN_ID` | API operator login |
| `BIOSTAR_PASSWORD` | API operator password (secret) |
| `BIOSTAR_API_PREFIX` | Default `/api` (override if site mounts differently) |
| `BIOSTAR_TLS_INSECURE` | Lab-only escape hatch for self-signed certs; **must be false in production** |
| `BIOSTAR_USER_GROUP_ID` | Default visitor access group |
| `BIOSTAR_ENROLL_DEVICE_ID` | Suprema device id used for `scan_fingerprint` |
| `BIOSTAR_SYNC_ORGANIZATION_ID` | Entriss org binding (mirror Odoo pattern) |
| `BIOSTAR_MODE` | `off` \| `simulated` \| `live` — default `off` |

`isBioStarConfigured()` = base URL + login + password present.  
Configured ≠ Connected. Connection requires a successful authenticated health call and `IMPLEMENTED_ACCESS_CONTROL.biostar === true`.

### 5.2 API version

| Item | Requirement |
|------|-------------|
| Product | BioStar 2 with **New Local API** (2.7.10+) |
| Discovery | Record exact BioStar build from installer; export Swagger for the lab |
| Legacy Local API (`:8795/v2/`) | Do not target unless New Local API is unavailable; document if forced |

### 5.3 Authentication and session handling

| Rule | Detail |
|------|--------|
| Login | `POST {base}{prefix}/login` |
| Session token | Copy `bs-session-id` from login **response headers** |
| Subsequent calls | Send header `bs-session-id` |
| Default timeout | ~1 hour (BioStar Settings → Server → Session Timeout) |
| Client behaviour | Cache session in-process; on `LOGIN REQUIRED` / session expiry → re-login once → retry request |
| Concurrency | Single-flight login; share session across in-flight requests |
| Logout | Optional explicit logout if Swagger exposes it; otherwise let session expire |
| Privileges | Dedicated API operator with least privilege (create/update visitors, not full admin if possible) |

### 5.4 TLS requirements

| Environment | Policy |
|-------------|--------|
| Default BioStar | HTTPS |
| Lab (self-signed) | Allow pinned cert or documented insecure flag **only** for local installer |
| Production / Rack Centre | Valid TLS; verify certificates; no `BIOSTAR_TLS_INSECURE` |
| Network | Kiosk/app server must reach BioStar host; cloud Vercel cannot talk to on-prem BioStar without a site agent/tunnel — plan for on-prem Next.js or a local bridge |

---

## 6. Data mappings

### 6.1 Entriss Visitor → BioStar User

| Entriss | BioStar (proposed) | Notes |
|---------|-------------------|-------|
| `Visitor.id` | External correlation in `login_id` or custom field / name suffix | e.g. `entriss:{visitorId}` as `login_id` for idempotent lookup — confirm allowed charset/length |
| `firstName` + `lastName` | `name` | Single display name field common in BioStar |
| `email` / `phone` / `company` | Optional user fields if present in Swagger | Do not invent fields |
| `odooPartnerId` | Not BioStar user id | Keep separate |
| Opaque store | `BiometricEnrollmentRecord.enrollmentRef` | Store BioStar `user_id` (string) after confirm — not templates |

**Mapping persistence (no migration in this prep phase):** Prefer extending org settings or a future provider-ref table:

```ts
// Conceptual — do not migrate yet
biostarLinks: {
  [visitorId]: {
    biostarUserId: string;
    loginId: string;
    lastSyncedAt: string;
    lastError?: string;
  }
}
```

Until a dedicated table exists, avoid overloading `AccessCard.odooCardId` with BioStar ids.

### 6.2 Entriss Visit → BioStar Access Validity

| Entriss | BioStar (proposed) |
|---------|-------------------|
| `Visit.windowStart` ?? `scheduledAt` | User `start_datetime` |
| `Visit.windowEnd` | User `expiry_datetime` |
| Check-in | Optionally tighten start to check-in time if policy requires |
| Check-out / cancel | Set `expiry_datetime` to now (or revoke credentials) |
| Access groups / doors | From org config `BIOSTAR_USER_GROUP_ID` + future branch/zone map |

Validity updates must be idempotent: re-applying the same window should not create a second user.

### 6.3 Entriss Access Card → BioStar Credential

| Entriss `AccessCard` | BioStar |
|----------------------|---------|
| `cardNumber` | Card credential id/number on user |
| `status` ACTIVE / INACTIVE / UNKNOWN | Active assignment vs cleared/disabled |
| `validFrom` / `validTo` | Align with user validity when card-level dates unsupported |
| `odooCardId` | Remains Odoo correlation — **do not replace** with BioStar card id |
| Future `biostarCredentialId` | Store in provider link blob when implemented |

**Source of truth conflict:** Today cards are **imported from Odoo**. BioStar assignment is a **second write**. Policy for POC:

1. Display Odoo card number in Entriss UI when present.  
2. Push the same number to BioStar as a credential when provisioning.  
3. On mismatch/failure, mark `IntegrationConnection` `DEGRADED` and audit — do not invent a card.

---

## 7. Idempotency and retry behaviour

### 7.1 Idempotency keys

| Operation | Idempotency rule |
|-----------|------------------|
| Create user | Lookup by deterministic `login_id` (`entriss:{visitorId}`) before POST; if exists → update |
| Update validity | PUT with absolute start/expiry from current Visit; safe to replay |
| Assign card | If card already on user → no-op success |
| Enroll fingerprint | Check `getEnrollmentStatus` / identify before attach; refuse duplicate fingers |
| Revoke | Clearing already-cleared credentials → success |
| Health / login | Not idempotent; single-flight |

### 7.2 Retry policy (mirror Odoo client)

| Class | Behaviour |
|-------|-----------|
| Network / 502 / 503 / 504 | Retry up to 3 attempts; exponential backoff (e.g. 250ms × 2^n, cap ~4s); honour `Retry-After` |
| Session expired / LOGIN REQUIRED | Re-authenticate once, retry original request once |
| 401 / 403 after fresh login | Fail; `DISCONNECTED` or `DEGRADED`; no tight retry loop |
| 404 user | Create path or fail with clear code |
| 409 / business rule / duplicate finger | Do not retry; return typed error |
| 4xx validation | Do not retry |

Client should classify errors in `biostar-errors.ts` with `retryable: boolean` (same idea as `OdooApiError`).

### 7.3 Orchestration retries

Outbound provision/revoke jobs (when added) should:

- Persist last attempt result on the visitor/visit link blob.  
- Allow manual retry from Integrations UI.  
- Never retry fingerprint **scan** automatically without operator presence at the device.

---

## 8. Audit logging and integration status tracking

### 8.1 Proposed audit events

Add to `AUDIT_EVENTS` (category `"integration"`) when implementing:

| Event | When |
|-------|------|
| `BIOSTAR_LOGIN_SUCCEEDED` / `BIOSTAR_LOGIN_FAILED` | Session establish (failed may omit frequently — prefer connection row) |
| `BIOSTAR_USER_UPSERTED` | Create/update user succeeded |
| `BIOSTAR_USER_SYNC_FAILED` | Create/update failed |
| `BIOSTAR_CREDENTIAL_ASSIGNED` | Card/credential push succeeded |
| `BIOSTAR_CREDENTIAL_REVOKED` | Revoke/expire succeeded |
| `BIOSTAR_ENROLLMENT_CONFIRMED` | Fingerprint attached and status enrolled (opaque ref only) |
| `BIOSTAR_ENROLLMENT_FAILED` | Scan/attach failed |
| `BIOSTAR_HEALTH_DEGRADED` | Probe failed after prior success |

**Metadata allowed:** visitorId, visitId, biostarUserId, cardNumber (if already non-secret site badge), operation code, HTTP status, message.  
**Metadata forbidden:** passwords, `bs-session-id`, fingerprint templates, Intermediate samples, Base64 biometric payloads.

### 8.2 IntegrationConnection updates

| Outcome | `status` | Fields |
|---------|----------|--------|
| Auth + health OK | `CONNECTED` | `lastSuccessAt = now`, clear `lastError` |
| Transient failure | `DEGRADED` | `lastError` summary |
| Auth failure / unreachable | `DISCONNECTED` | `lastError` summary |
| Mode `off` / not configured | leave or `UNKNOWN` | Do not claim Connected |

Reception UI remains gated by `IMPLEMENTED_ACCESS_CONTROL.biostar` until the connector is proven.

### 8.3 Operator-facing status

| Surface | Behaviour |
|---------|-----------|
| Reception strip | Pending configuration until implemented + live success |
| Integrations page | Future BioStar panel: configured?, last success, last error (masked), test connection |
| Visitor profile | Fingerprint Enrolled only after BioStar (or HID Auth Server) confirms — never on capture alone |

---

## 9. Fingerprint enrollment dependencies

### 9.1 Hard dependencies for BioStar fingerprint enrollment

1. BioStar 2 server installed and licensed (fingerprint + API).  
2. Fingerprint template format locked **before** first enroll (Suprema / ISO 19794-2 Normal / ANSI 378) — cannot mix later.  
3. At least one **Suprema** device managed by BioStar with a known `dev_id` for `scan_fingerprint`.  
4. API operator permission to scan and update users.  
5. Server matching enabled if duplicate checks are required.  
6. Entriss consent gate before any scan.  
7. Network path from the process that calls BioStar to the BioStar host and to the enroll device.

### 9.2 Explicit non-dependencies / non-assumptions

| Item | Rule |
|------|------|
| HID DigitalPersona 4500 Intermediate samples | **Not** inputs to BioStar enrollment |
| Template conversion DP → BioStar | **Out of scope** — do not implement |
| Working HID capture client | **Do not modify** for BioStar |
| Entriss PostgreSQL | Stores opaque refs only |
| Fingerprint-based checkout via BioStar | Requires BioStar enrollment + identify/verify API from kiosk path **or** Suprema reader at checkout — separate from DP4500 Option A checkout |

### 9.3 Dual-track reminder (from biometric strategy)

| Track | Engine | Hardware |
|-------|--------|----------|
| A — Entriss checkout identity (shortest with current DP4500) | DigitalPersona Auth Server | DP4500 + existing capture |
| C — BioStar door / BioStar FP | BioStar device scan | Suprema device |

POC may run **A for Entriss checkout** and **C for BioStar access** as parallel enrollments. Do not collapse them without proven interoperability.

### 9.4 One-time biometric registration (BioStar track)

1. Consent in Entriss.  
2. Ensure BioStar user exists (Visitor mapping).  
3. Set visit validity on user.  
4. `scan_fingerprint` twice → verify same finger → duplicate check → `PUT` user templates.  
5. Persist `{ provider: "suprema-biostar", enrollmentRef: biostarUserId, status: "enrolled", consentAt }`.  
6. Discard all template payloads.  
7. On POC end / checkout policy: revoke biometrics + expire user; confirm via `getEnrollmentStatus` / get user.

---

## 10. Security controls

| Control | Requirement |
|---------|-------------|
| Secrets | Env / secret store only; never commit; never return password or session id to browser |
| Session | Server-side cache only; rotate on logout/expiry |
| TLS | Verify in non-lab; document lab exception |
| Least privilege | Dedicated BioStar API user |
| Biometric privacy | No raw/Intermediate/template persistence in Entriss; no biometric blobs in logs |
| Consent | Required before scan/enroll |
| Tenant isolation | All ops scoped to Rack Centre org; `BIOSTAR_SYNC_ORGANIZATION_ID` check |
| Honest status | No Connected without live success + implementation flag |
| Mode switch | `BIOSTAR_MODE=off` default; `simulated` must not write BioStar or flip Connected |
| Audit | Outcomes only; redact session and biometrics |
| Deletion | Revoke in BioStar then mark Entriss enrollment `revoked` |

---

## 11. Test scenarios (lab — after installer)

Execute only against the local BioStar test environment. Do not mark production Connected from lab results alone.

| # | Scenario | Expected |
|---|----------|----------|
| T1 | Login with valid operator | `bs-session-id` present; health OK |
| T2 | Login with bad password | Typed auth error; no session cache |
| T3 | Create user for Entriss visitor | User id returned; link stored (when implemented) |
| T4 | Replay create with same `login_id` | Update existing; no duplicate user |
| T5 | Set validity from Visit window | Get user shows matching start/expiry |
| T6 | Assign card number from AccessCard | Credential visible on user |
| T7 | Expire on checkout | Expiry ≤ now; card inactive/cleared per policy |
| T8 | Scan fingerprint on Suprema device | Scan handle returned; templates not stored in Entriss |
| T9 | Attach fingerprint + status read | `enrolled: true`; opaque ref only in Entriss |
| T10 | Duplicate finger identify | Matched user returned; second enroll refused |
| T11 | Revoke biometrics / credentials | Status not enrolled; audit without templates |
| T12 | Session expiry mid-call | Re-login + single retry succeeds |
| T13 | BioStar stopped | Health fails; connection `DISCONNECTED`/`DEGRADED`; reception not Connected while unimplemented |
| T14 | DP Intermediate sample posted to BioStar | **Must fail or be rejected by Entriss design** — do not add conversion |
| T15 | `IMPLEMENTED_ACCESS_CONTROL.biostar` still false | UI shows Pending configuration even if lab IntegrationConnection row is CONNECTED |

---

## 12. External dependencies

| Dependency | Owner | Needed for |
|------------|-------|------------|
| BioStar 2 installer + license (API, fingerprint) | Rack Centre / Suprema | All live calls |
| BioStar build ≥ 2.7.10 (New Local API) or documented fallback | Rack Centre | Client path choice |
| API operator account | Rack Centre IT | Auth |
| Network route app → BioStar | IT | Connectivity |
| TLS cert strategy (lab vs prod) | IT | HTTPS |
| Suprema enrollment/reader device + `dev_id` | Rack Centre | Fingerprint enroll (Track C) |
| Template format decision before first enroll | Security | Irreversible server setting |
| Visitor access group / door mapping | Security | Validity meaningful for access |
| Card numbering policy vs Odoo `E0:0####` | Operations | Credential assign |
| POC deletion / retention policy | Legal / security | Revoke confirmation |
| Decision: BioStar FP at doors vs Entriss-only FP checkout | Product | Whether Track C is in POC scope |

---

## 13. Implementation readiness checklist (when coding starts)

1. Install BioStar lab → record version, port, Swagger URL.  
2. Prove Postman login + `GET /api/users` with `bs-session-id`.  
3. Add `lib/integrations/biostar/*` client behind `BIOSTAR_MODE=off`.  
4. Implement health probe → `IntegrationConnection` only; leave `IMPLEMENTED_ACCESS_CONTROL.biostar = false`.  
5. Map Visitor upsert + validity update; still no UI Connected.  
6. Card credential assign from existing `AccessCard.cardNumber`.  
7. Fingerprint device ops **only** with Suprema `BIOSTAR_ENROLL_DEVICE_ID`.  
8. Wire opaque `suprema-biostar` enrollment refs after confirm.  
9. Checkout revoke + audit events.  
10. Flip `IMPLEMENTED_ACCESS_CONTROL.biostar = true` after evidenced live sync on the target environment.

---

## Goal check

| Goal | Preparation status |
|------|--------------------|
| Extension points identified | Yes — reception gate, IntegrationConnection, Odoo-style client package, biometric opaque store, audit catalog |
| API client interface defined | Yes — auth, CRUD user, credentials, enrollment status, revoke |
| Config / session / TLS defined | Yes — env keys, `bs-session-id`, HTTPS defaults |
| Mappings defined | Visitor→User, Visit→validity, AccessCard→credential |
| Idempotency / retry / audit | Defined |
| Fingerprint dependencies | Suprema device + BioStar APIs; **DP templates not assumed compatible** |
| Live integration | **Not started** — await local BioStar installer and proven lab login |

Entriss is structurally ready to add a BioStar connector beside Odoo without rewriting HID capture. Real Connected status remains blocked until the local BioStar environment authenticates and a successful sync is evidenced.
