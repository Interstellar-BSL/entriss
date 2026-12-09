# Odoo Sync Design

## Purpose

Define how Entriss polls Rack Centre Odoo for approved access requests and imports requests, visitors, and access cards. This document is the technical design. It does not add Prisma models, services, or routes.

## Contract status

`rackcentre/docs/Odoo-API.md` states the purpose of the Odoo contract and does not yet list authentication details beyond what this design was asked to assume, paths, query parameters, or response fields.

This design therefore fixes the Entriss side: tables, upsert rules, services, routes, and the poll job. The HTTP client is a single port. Its URLs and JSON mapping are written only after `Odoo-API.md` is filled from the live API. No endpoint is invented here.

Known requirements for that port:

- Authenticate with a Bearer token.
- Return approved access requests.
- Include the visitors on each request.
- Include access card information.
- Include a stable Odoo id and a last-updated timestamp for each request, visitor, and card, so updates can be detected.

## Place in Entriss

Entriss is one Next.js application on Azure Web App, with PostgreSQL, tenant rows keyed by `organizationId`, and domain services that receive a `TenantContext`. There is no separate worker process. The existing scheduled work is `POST /api/v1/internal/analytics-snapshots`, authorized by `Authorization: Bearer ${ANALYTICS_SNAPSHOT_CRON_SECRET}`.

Odoo sync uses that same shape. A scheduler outside the app calls an internal route. The route runs the import in the request. Results are stored in PostgreSQL. Staff read them through tenant routes. The Odoo token is only used on the outbound call.

```mermaid
sequenceDiagram
    participant Cron as Azure scheduler
    participant Route as POST /api/v1/internal/odoo/sync
    participant Sync as Odoo sync service
    participant Odoo as Odoo API
    participant DB as PostgreSQL

    Cron->>Route: Bearer cron secret
    Route->>Sync: organization id
    Sync->>DB: Open OdooSyncRun
    Sync->>Odoo: Bearer Odoo token, approved requests
    Odoo-->>Sync: Requests, visitors, cards
    Sync->>DB: Upsert by Odoo id
    Sync->>DB: Close OdooSyncRun
    Route-->>Cron: Counts
```

One organization is the Rack Centre tenant, selected by `ODOO_SYNC_ORGANIZATION_ID`. Other tenants do not poll. A feature flag `ODOO_SYNC_ENABLED` on that organization must be true before a run writes data.

## 1. New Prisma tables

All new tables follow the current schema: `cuid` ids, `organizationId`, `onDelete: Cascade` from `Organization`, and `@@map` snake-case names. Odoo ids are stored as strings.

### `OdooSyncRun` → `odoo_sync_runs`

One row per poll. This is the synchronization history.

| Column | Role |
|---|---|
| `id` | Entriss id |
| `organizationId` | Tenant |
| `trigger` | `POLL` or `MANUAL` |
| `status` | `RUNNING`, `SUCCEEDED`, `PARTIAL`, `FAILED` |
| `startedAt`, `finishedAt` | Duration |
| `requestsSeen` | Approved requests returned |
| `requestsCreated`, `requestsUpdated`, `requestsUnchanged` | Request outcomes |
| `visitorsCreated`, `visitorsMatched`, `visitorsUpdated` | Visitor outcomes |
| `cardsCreated`, `cardsUpdated` | Card outcomes |
| `visitsCreated`, `visitsUpdated`, `visitsBlocked` | Visit outcomes. Blocked means host or branch could not be resolved, or the visit was already on site. |
| `errorSummary` | Truncated failure text. No token and no raw payload. |

Indexes: `(organizationId, startedAt)`, `(organizationId, status)`.

### `OdooAccessRequest` → `odoo_access_requests`

The imported request. Source of the Odoo request id.

| Column | Role |
|---|---|
| `id` | Entriss id |
| `organizationId` | Tenant |
| `odooId` | Odoo request id |
| `reference` | Display reference when the API provides one |
| `companyName` | Requesting company |
| `hostLabel` | Host text from Odoo |
| `hostMemberId` | Set when the label or email matches an `OrganizationMember`. Null when it does not. |
| `locationCode` | Site code from Odoo, such as a branch code |
| `branchId` | Set when `locationCode` matches `Branch.code` |
| `windowStart`, `windowEnd` | Approved access window. Null until the API provides both ends. |
| `sourceStatus` | Status string from Odoo |
| `sourceUpdatedAt` | Last update timestamp from Odoo |
| `contentHash` | Hash of the normalized import record |
| `lastSyncRunId` | Run that last wrote this row |
| `rawSnapshot` | Last payload fragment for this request, for support. Omit secrets. |

Unique: `(organizationId, odooId)`.

### `OdooRequestVisitor` → `odoo_request_visitors`

Link between one Odoo request and one Entriss visitor. Prevents a second visit when the same person is imported again for the same request.

| Column | Role |
|---|---|
| `id` | Entriss id |
| `organizationId` | Tenant |
| `accessRequestId` | `OdooAccessRequest.id` |
| `visitorId` | `Visitor.id` |
| `odooPartnerId` | Odoo person id copied here for the unique key |
| `visitId` | Visit created for this request occurrence. Null while blocked. |
| `sourceUpdatedAt` | Visitor row version inside this request |
| `contentHash` | Hash of the visitor fields imported from this request |

Unique: `(organizationId, accessRequestId, odooPartnerId)`.

### `AccessCard` → `access_cards`

Imported card. Not a door-controller credential and not proof that a panel accepted the card.

| Column | Role |
|---|---|
| `id` | Entriss id |
| `organizationId` | Tenant |
| `odooCardId` | Odoo card id |
| `visitorId` | Holder |
| `accessRequestId` | Request that carried the card, when the payload ties the card to a request |
| `cardNumber` | Value shown to reception |
| `status` | `ACTIVE`, `INACTIVE`, or `UNKNOWN` after mapping |
| `validFrom`, `validTo` | Card window when provided |
| `sourceUpdatedAt` | Odoo update time |
| `contentHash` | Hash of number, status, holder, and window |

Unique: `(organizationId, odooCardId)`.

## 2. Existing tables to extend

| Table | Addition | Why |
|---|---|---|
| `Visitor` | `odooPartnerId String?` | Stable person id from Odoo. Unique `(organizationId, odooPartnerId)`. Null for visitors created in Entriss. PostgreSQL allows many nulls under that unique constraint. |
| `Visit` | `windowStart DateTime?`, `windowEnd DateTime?` | The approved access window. `scheduledAt` stays the expected arrival and is set from `windowStart` on import. Check-in policy can later read the window. This sync design only stores it. |
| `Visit` | `odooAccessRequestId String?` | Points at `OdooAccessRequest.id`. Indexed with `organizationId`. |
| `Organization` | relation fields only | Back-relations for the new tables. No Odoo token on the organization row. |

Do not add a second visitor when `odooPartnerId` matches. Email match is the fallback only when the payload has no partner id: if one active visitor in the organization has that email, attach `odooPartnerId` to that row. If several match, skip the visitor, record `PARTIAL`, and write an audit row. Do not pick one.

`Visit.hostMemberId` and `Visit.branchId` are required. Import still saves the request, the visitor, and the card when the host or branch does not match. It leaves `OdooRequestVisitor.visitId` null until a later run can resolve both. It does not invent a host member.

## 3. Services to create

Place the Odoo port under `lib/integrations/odoo/`. Place tenant writes under `lib/services/`, matching the current split between Microsoft Graph and the notification services.

| Service | Responsibility |
|---|---|
| `lib/integrations/odoo/odoo-config.ts` | Read `ODOO_BASE_URL` and `ODOO_API_TOKEN`. Expose whether the client is configured. Never log the token. |
| `lib/integrations/odoo/odoo-client.ts` | The only module that calls Odoo. Sends `Authorization: Bearer <ODOO_API_TOKEN>`. Exposes one operation for this design: list approved access requests, including visitors and cards. Paths and parsing wait on `Odoo-API.md`. |
| `lib/integrations/odoo/odoo-mapper.ts` | Map a client record into the normalized import shape: request, visitors, cards, source ids, and `sourceUpdatedAt`. |
| `lib/services/odoo-sync.service.ts` | Open a run, call the client, apply each request, close the run, skip when another `RUNNING` run for the organization started within the overlap window. |
| `lib/services/odoo-import.service.ts` | Upsert one request and its visitors and cards in one database transaction. |
| `lib/services/odoo-sync-history.service.ts` | List runs and one run for the staff API. |

`odoo-import.service.ts` applies these rules.

**Requests.** Look up `(organizationId, odooId)`. Insert when missing. When `contentHash` is unchanged, count `requestsUnchanged` and do not write children. When the hash differs, update company, host label, location, window, `sourceStatus`, and `sourceUpdatedAt`.

**Visitors.** Look up `Visitor` by `(organizationId, odooPartnerId)`, then by email as the single-match fallback above. Create a visitor for a new partner id. On update, refresh name, email, phone, and company from Odoo. Do not clear a photo or notes captured in Entriss.

**Request link and visit.** Upsert `OdooRequestVisitor` on `(organizationId, accessRequestId, odooPartnerId)`. Create a `Visit` only when `branchId` and `hostMemberId` are both set and `visitId` is still null. Status is `APPROVED`, because the poll accepts approved requests only. `purpose` records the Odoo reference. `scheduledAt`, `windowStart`, and `windowEnd` come from the request window. On a later update, if the visit is `APPROVED` and not yet checked in, update the window and host when the host still resolves. If the visit is `CHECKED_IN`, `CHECKED_OUT`, `CANCELLED`, or `REJECTED`, leave the visit status unchanged and count `visitsBlocked`.

**Cards.** Upsert `AccessCard` on `(organizationId, odooCardId)`. Update number, status, holder, and validity when the hash changes.

**Removal.** A person or card that disappears from a request payload is kept. The run records the absence on the sync run error summary for that request. Cancellation waits until `Odoo-API.md` defines what absence means. An approved-only poll cannot, by itself, prove that Odoo revoked the request.

Each create and each meaningful update writes an `AuditLog` row with `actorId` null and actions `odoo.request_imported`, `odoo.request_updated`, `odoo.visitor_imported`, `odoo.visitor_updated`, `odoo.card_imported`, `odoo.card_updated`. `metadata` carries the Odoo id and the sync run id.

The import service does not send the invitation email. A later step can call the existing invitation flow after a visit is created.

## 4. API routes to create

| Route | Auth | Behaviour |
|---|---|---|
| `POST /api/v1/internal/odoo/sync` | `Authorization: Bearer ${ODOO_SYNC_CRON_SECRET}` | Runs the poll for `ODOO_SYNC_ORGANIZATION_ID`. Same guard style as the analytics snapshot route. Rejects when the secret or the Odoo token is missing. Returns the run id and counts. |
| `POST /api/v1/odoo/sync` | Tenant session, new permission `integration:sync` | Manual poll for the active organization. Allowed only when that organization id equals `ODOO_SYNC_ORGANIZATION_ID`. |
| `GET /api/v1/odoo/sync-runs` | Tenant session, `integration:read` | Synchronization history, newest first. |
| `GET /api/v1/odoo/sync-runs/[runId]` | Tenant session, `integration:read` | One run, including counts and `errorSummary`. |
| `GET /api/v1/odoo/access-requests` | Tenant session, `integration:read` | Imported requests for the access-request screen. |
| `GET /api/v1/odoo/access-requests/[requestId]` | Tenant session, `integration:read` | One request, its visitors, visit links, and cards. |

`integration:read` and `integration:sync` are added to the permission catalog and granted to Owner and Organization Administrator. The internal route does not use `withTenant`. The staff routes do.

The cron Bearer token and the Odoo Bearer token are different secrets.

## 5. Background job

There is one job: **poll approved access requests**.

| Item | Decision |
|---|---|
| Trigger | Azure scheduler, or an equivalent HTTP cron, on an interval agreed with Rack Centre. Five minutes is the default proposal. |
| Entry | `POST /api/v1/internal/odoo/sync` |
| Overlap | If a `RUNNING` run for the organization is younger than the interval, the new call records nothing and returns the existing run id. |
| Work | One client fetch of approved requests, then one transaction per request. |
| Failure | A thrown client or network error marks the run `FAILED` and stores `errorSummary`. A request that cannot be mapped marks the run `PARTIAL` and continues with the next request. |
| Retry | The next scheduled poll is the retry. There is no in-process retry loop. |
| Queue | Do not put this job on the notification queue. That queue is for email and in-app delivery. |

The notification worker's in-process timers die when the Azure instance recycles. The sync run row does not. A run left `RUNNING` with no finish time, older than the overlap window, is marked `FAILED` with the summary `Run did not finish` at the start of the next poll.

## Configuration

| Variable | Use |
|---|---|
| `ODOO_BASE_URL` | Odoo origin. Path suffixes come from `Odoo-API.md`. |
| `ODOO_API_TOKEN` | Outbound Bearer token. |
| `ODOO_SYNC_CRON_SECRET` | Inbound Bearer token for the internal route. |
| `ODOO_SYNC_ORGANIZATION_ID` | Rack Centre organization id. |

## What this design does not do

- It does not call BioStar, HID, or Kantech.
- It does not enroll fingerprints.
- It does not check visitors in or out.
- It does not delete Entriss rows because a poll omitted them.
- It does not choose Odoo paths or field names before `rackcentre/docs/Odoo-API.md` records them.

## Implementation order

1. Record the live list operation, the Bearer header, and the request, visitor, and card fields in `Odoo-API.md`.
2. Add the tables and the two permission slugs.
3. Add the client and mapper against that document.
4. Add the import and sync services, including the audit rows.
5. Add the internal poll route and the staff read routes.
6. Schedule the poll against the Rack Centre organization only.
