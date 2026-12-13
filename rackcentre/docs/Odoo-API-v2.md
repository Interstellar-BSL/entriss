# Rack Centre Access Request API v2.0

Source of truth: *Rack Centre Access Request API — Quick guide for vendors*, Version 2.0, 13 December 2026.

This document records the v2.0 contract. The v1.0 read-only guide remains in [`Odoo-API.md`](./Odoo-API.md) for historical reference.

The API returns approved access requests with each visitor and access card. Vendors may also write back to an approved request: add visitors, update supported visitor details, issue and return access cards, and check visitors in and out. Vendors cannot create, approve, reject, or reschedule a request.

## Base URL

```
https://<address>/api/access_request
```

Entriss stores the host in `ODOO_BASE_URL`. The approved-list path remains `/api/access_request/approved` (override with `ODOO_ACCESS_REQUESTS_PATH` only when a host mounts the module elsewhere). Write paths are relative to `/api/access_request`.

Call over HTTPS only.

## Authentication

Rack Centre issues two secrets:

| Token | Env (Entriss) | Capabilities |
|---|---|---|
| Read token | `ODOO_READ_TOKEN` (falls back to legacy `ODOO_API_TOKEN`) | Reads approved requests |
| Write token | `ODOO_WRITE_TOKEN` | Reads and performs every write in section Write operations |

Send on every call:

```
Authorization: Bearer <token>
```

`Bearer` is case-sensitive and is followed by one space. Keep both tokens server-side. Never place them in a browser, mobile app, email, or ticket. If a token may have leaked, contact Rack Centre immediately.

A missing or invalid write token must fail clearly. Entriss must not silently fall back to simulated success when LIVE mode is enabled.

## Read: approved requests

```
GET /api/access_request/approved
```

Both the read token and the write token work.

### Query parameters

| Parameter | Meaning | Example |
|---|---|---|
| `ref` | Exact Service Request ID (case-sensitive) | `ref=REQ0000058068` |
| `date_from` | Access starts on or after this date/time | `date_from=2026-11-24` |
| `date_to` | Access starts on or before this date/time | `date_to=2026-11-30` |
| `updated_since` | Request or visitor changed at or after this time | `updated_since=2026-12-11T08:00:00Z` |
| `limit` | Page size (default 100, max 1,000) | `limit=500` |
| `offset` | Records to skip | `offset=500` |

### Date and time handling

- A date alone covers the whole day.
- A date-time such as `2026-11-24T08:00:00` is UTC unless it carries a zone (`2026-11-24T09:00:00+01:00` means 08:00 UTC).
- Write `+` as `%2B` in a URL.
- Response times are UTC without a zone suffix. Lagos is UTC+1.
- Every empty value is `null`.

### Pagination and sync rules

- Results come newest approval first.
- Raise `offset` by `count` until `offset >= total` (or `count == 0`). Keep each `reference` once.
- For incremental sync, set `updated_since` a few minutes before the previous sync started, then skip records already applied by comparing `updated_at`.
- Background recovery: `POST /api/v1/internal/odoo/resilience` probes reachability, drains pending LIVE outbound events, and resumes inbound sync (one poll per minute). See [`P10-Offline-Resilience-Validation.md`](../analysis/P10-Offline-Resilience-Validation.md).
- Poll no more than once per minute.
- Approved only: a request that stops being approved drops out of the list. Writes to its visitors are refused with `request_not_approved`.
- Absence from an incremental page does **not** mean cancellation by itself; only a confirmed non-approved state (for example via `ref` lookup or explicit error) should be treated as such.
- HTTP 200 with `"count": 0` means nothing matched.

### Response envelope

```json
{
  "count": 1,
  "total": 1,
  "limit": 100,
  "offset": 0,
  "results": []
}
```

### Request fields (documented)

| Field | Meaning |
|---|---|
| `reference` | Service Request ID (`REQ` + 10 digits). Unique key for a request |
| `start_date`, `end_date` | Access window |
| `areas_accessed` | Areas the visitors may enter |
| `visitors` | Everyone on the request |
| `visitors[].id` | Visitor number in Odoo; required for write paths |
| `visitors[].external_ref` | Vendor’s own visitor id, if provided on add/update |
| `check_in_status` | `checked_in`, `checked_out`, or `null` before arrival |
| `access_card` | Card number (`E0:0` + four digits) and status: `none`, `issued`, or `returned` |
| `updated_at` | When the request, or a visitor on it, last changed |
| `approved_date` | When approved; `null` if approved automatically |

Each request also carries description, client, purpose, requester and approval details; each visitor carries designation, equipment and check-in times; each card carries validity and who issued/returned it. Entriss must not invent fields beyond the published contract.

### Sample (shortened)

```json
{
  "count": 1,
  "total": 1,
  "limit": 100,
  "offset": 0,
  "results": [{
    "reference": "REQ0000058068",
    "organization": "Example Telecom Ltd",
    "start_date": "2026-11-23T16:30:00",
    "end_date": "2026-11-28T16:00:00",
    "areas_accessed": ["Office Building", "Data Centre (LGS1)"],
    "approved_date": "2026-11-23T18:11:29.964947",
    "updated_at": "2026-11-24T08:02:11.120934",
    "visitors": [{
      "id": 63218,
      "external_ref": "GATE-5521",
      "name": "Tunde Bello",
      "company": "Example Telecom Ltd",
      "phone": "08000000000",
      "email": null,
      "check_in_status": "checked_in",
      "access_card": {"number": "E0:05744", "status": "issued"},
      "updated_at": "2026-11-24T08:02:11.120934"
    }]
  }]
}
```

## Write operations

Require the write token, `Content-Type: application/json`, and a JSON body. Address a visitor by the Odoo `id` returned from the read API. Every path below is under `https://<address>/api/access_request`.

| Method | Path | Body | Effect |
|---|---|---|---|
| `POST` | `/{reference}/visitors` | `name` (required), `company`, and supported details | Adds a visitor to an approved request whose access has not ended. HTTP 201 |
| `PATCH` | `/visitors/{id}` | Any of `designation`, `phone`, `email`, `tag_number`, `laptop_model`, `serial_number`, `external_ref` | Changes only sent fields; `null` or `""` clears one. `POST` also works |
| `POST` | `/visitors/{id}/card` | `card_number`, `holder_name`, `at` | Issues or replaces the card **and checks the visitor in** |
| `POST` | `/visitors/{id}/card/return` | `at` | Returns the card **and checks the visitor out** |
| `POST` | `/visitors/{id}/check_in` | `at` | Checks the visitor in |
| `POST` | `/visitors/{id}/check_out` | `at` | Checks the visitor out. An assigned card stays assigned until returned |

### Write response

Every write returns:

```json
{
  "changed": true,
  "visitor": { }
}
```

`visitor` is the visitor as it now is, including the request it belongs to.

### Idempotency

- A call that changes nothing (same card again, second check-in, card already returned) answers HTTP 200 with `"changed": false` and writes nothing.
- Adding a visitor with an `external_ref` already on the request returns that visitor instead of adding a duplicate. Always send a stable `external_ref` with every new visitor so retries are safe.

### Timestamp field `at`

- `at` is when the event happened at the gate, as a date-time with its zone, for example `2026-12-11T09:28:00+01:00`.
- Omit `at` to mean now.
- It cannot be in the future.
- A return or check-out cannot be before the issue or check-in.

### Card handling

- `card_number` is `E0:0` followed by four digits (spaces and lower case are tidied).
- A card is in one person’s hands at a time.
- No card is issued once access has ended.
- `holder_name` defaults to the visitor’s name.
- Card issuance automatically checks the visitor in — do not also call `check_in` for the same physical handover.
- Card return automatically checks the visitor out — do not also call `check_out` for the same physical return.
- Check-out without card return leaves the card assigned; return it separately to free it.

### What needs an approved request

Adding a visitor, updating details, issuing a card, and checking in require an approved request. Returning a card and checking out work regardless of what has happened to the request since.

### What cannot be changed

- An existing visitor’s name
- Request dates, areas, or status

Any other unsupported field is refused with `unknown_field`, never silently ignored.

### Traceability

Rack Centre sees every change in Odoo, attributed to “Access Request API”.

### Example: card issued at 09:28 Lagos

```bash
curl -X POST \
  -H "Authorization: Bearer <write token>" \
  -H "Content-Type: application/json" \
  -d '{"card_number": "E0:05744", "at": "2026-12-11T09:28:00+01:00"}' \
  "https://<address>/api/access_request/visitors/63218/card"
```

## Error codes

Errors return JSON, for example:

```json
{"error": "card_in_use", "message": "Access card E0:05744 is ..."}
```

A refused write changes nothing.

| HTTP | `error` values | Guidance |
|---|---|---|
| 400 | `invalid_parameter`, `invalid_json`, `unknown_field` | Fix the named date, card, email, or field |
| 401 | `missing_token`, `invalid_token` | Send `Authorization: Bearer <token>` correctly |
| 403 | `read_only_token` | Write was sent with the read token |
| 404 | `not_found` | Unknown request reference or visitor id |
| 409 | `request_not_approved`, `access_ended` | Re-read the request |
| 409 | `card_in_use`, `no_card`, `not_checked_in`, `duplicate_external_ref` | Operator / reconciliation action |
| 422 | `rejected` | Odoo refused; message explains why |
| 503 | `token_not_configured`, `write_not_enabled` | Contact Rack Centre |
| 500 | `server_error` | Retry later; if persistent, report time and URL |

### Entriss classification

| Class | Examples | Behaviour |
|---|---|---|
| Retryable | `server_error`, network, 408/429/502/503/504 (except permanent token/config codes) | Back off and retry |
| Permanent | `invalid_parameter`, `invalid_json`, `unknown_field`, `missing_token`, `invalid_token`, `read_only_token`, `not_found`, `request_not_approved`, `access_ended`, `card_in_use`, `no_card`, `not_checked_in`, `duplicate_external_ref`, `rejected`, `write_not_enabled` | Do not retry indefinitely; surface to staff |
| Requires reconciliation | `card_in_use`, `duplicate_external_ref`, `request_not_approved`, uncertain outcomes after timeout | Query authoritative Odoo state before retrying; preserve the original operation reference |

## API limitations

- Only approved requests appear on the read feed.
- Vendors cannot create, approve, reject, or reschedule a request.
- Visitor name and request structural fields are not writable.
- Maximum polling frequency: once per minute.
- Write capabilities require the write token and that writing is enabled on the Odoo server.

## Entriss mapping notes

| Odoo field | Entriss persistence |
|---|---|
| `reference` | `OdooAccessRequest.reference` |
| request `updated_at` | `OdooAccessRequest.sourceUpdatedAt` |
| `visitors[].id` | `OdooRequestVisitor.odooVisitorId` |
| `visitors[].external_ref` | `OdooRequestVisitor.externalRef` |
| visitor `updated_at` | `OdooRequestVisitor.sourceUpdatedAt` |

Locally added visitors always send a stable `external_ref` (the local request-visitor id) so retries do not create duplicates.
