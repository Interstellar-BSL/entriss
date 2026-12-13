# Rack Centre Access Request API

Source of truth: Rack Centre Odoo Access Request API Guide, `rc_access_request` 0.1.22, version 1.0, 2 December 2026. This document records that contract and the way Entriss fetches, validates, transforms, and stores it.

> **API v2.0 (13 December 2026)** adds write operations and `updated_since`. See [`Odoo-API-v2.md`](./Odoo-API-v2.md). This v1 document is retained for historical reference.

The API is read-only. It returns approved, active access requests with their visitors and the card issued to each visitor. It cannot create, change, approve, or reject a request.

## Endpoint

```
GET https://<odoo-host>/api/access_request/approved
```

| Environment | Address |
|---|---|
| Staging | `https://rack-centre-limited-staging-v17-<build>.dev.odoo.com` |
| Production | The Rack Centre Odoo host, once module 0.1.22 is released |

Entriss stores the host in `ODOO_BASE_URL` and calls `/api/access_request/approved`. `ODOO_ACCESS_REQUESTS_PATH` overrides that path only when a host mounts the module somewhere else. The client does not invent another resource.

Only GET is accepted. Any other method returns HTTP 405 as an HTML page. A wrong path, or production before the module release, returns HTTP 404 as an HTML page.

## Authentication

One shared token per Odoo database. It does not expire and has no scopes. Send it on every call, over HTTPS:

```
Authorization: Bearer <token>
```

`Bearer` is case-sensitive and is followed by one space. `bearer <token>` is rejected as an invalid token. The API also accepts the raw token with no `Bearer` prefix. Entriss always sends the `Bearer` form.

The token is `ODOO_API_TOKEN`. A Rack Centre administrator reads it in developer mode under Settings, Technical, System Parameters, key `rc_access_request.api_access_token`. Blanking that parameter makes every call fail with HTTP 503 `token_not_configured`.

Entriss never sends this token to the browser. It is not the cron secret and it is not an Entriss user session.

## Query parameters

All parameters are optional. With none, the API returns the first 100 approved requests. Unknown parameters are ignored, so the client cannot ask for draft, pending, or rejected requests. Filters combine with `&`.

| Parameter | Format | Default | Behaviour |
|---|---|---|---|
| `ref` | Text | none | Exact Service Request ID. Case-sensitive. One request or none. Example: `ref=REQ0000058068` |
| `date_from` | UTC date or date-time | none | Access **starts** on or after this time. A date alone means 00:00:00. |
| `date_to` | UTC date or date-time | none | Access **starts** on or before this time. A date alone means 23:59:59 that day. |
| `limit` | Integer | 100 | Page size, 1 to 1,000. Values outside that range are pulled into range. A non-number becomes 100. |
| `offset` | Integer | 0 | Records to skip. A negative value becomes 0. |

Accepted date text: `2026-11-01`, `2026-11-01T08:00:00`, and `2026-11-01 08:00:00`. A trailing `Z` is accepted. Send a space as `%20` or `+`.

There is no end-date filter, no "changed since" filter, and no push notification. A request that started before `date_from` and is still open is not returned. The one approved request with no start date never matches a date filter.

Results are ordered with automatically approved requests first (they have no `approved_date`), newest record first, and then the rest by `approved_date`, newest first. Page 1 is therefore not the latest approvals. Entriss de-duplicates by `reference` while it pages.

## Response envelope

HTTP 200, JSON, UTF-8.

```json
{
  "count": 1,
  "total": 1,
  "limit": 100,
  "offset": 0,
  "results": []
}
```

| Field | Meaning |
|---|---|
| `count` | Requests in this response |
| `total` | Approved requests matching the filters, across every page |
| `limit` | Page size after the 1 to 1,000 rule |
| `offset` | Records skipped |
| `results` | The requests |

`count: 0` is an empty match, not an error. A reference that is not approved, or one typed in lowercase, looks like this.

Entriss rejects a bare JSON array. The previous client accepted one. That shape is not this API.

## Access request

`reference` is the business key: `REQ` plus 10 digits, for example `REQ0000058068`. `id` is the Odoo record id. Entriss stores both. Upsert uses `id` first and falls back to `reference` when the id is new but the reference is already stored.

| Field | Type | Entriss |
|---|---|---|
| `id` | Number | `OdooAccessRequest.odooId` |
| `reference` | Text | `OdooAccessRequest.reference` |
| `description` | Text | Snapshot. Visit purpose is not written yet. |
| `state` | Text | Always `approved`. Stored as `sourceStatus`. |
| `organization` | Text | `companyName`, or `client.name` when organization is empty |
| `client` | Link | Snapshot |
| `designation` | Text | Snapshot. Requester's job title. |
| `legend` | Text | Snapshot. `operational`, `meeting`, `tour_access`, or `other`. |
| `purpose_of_access` | Text | Snapshot |
| `access_category` | Link | Snapshot |
| `requested_by` | Link | First choice for `hostLabel` when no employee is set |
| `requested_for` | Link | Last choice for `hostLabel` |
| `employee`, `department` | Link | Employee name is the first choice for `hostLabel` |
| `request_date` | Date-time | Used as `sourceUpdatedAt` when `approved_date` is null |
| `start_date`, `end_date` | Date-time | `windowStart`, `windowEnd` |
| `reason_for_visit`, `additional_info` | Text | Snapshot |
| `requires_rams` | Text | `yes` or `no`. A string, not a boolean. Snapshot. |
| `from_portal` | Boolean | Snapshot. `false` means the request was not raised on the website. |
| `approved_by`, `approved_date` | Link, date-time | Both null when approval was automatic. `approved_date` is `sourceUpdatedAt` when present. |
| `areas_accessed` | List of text | Snapshot. Not copied into `locationCode`. |
| `visitors` | List | One entry per visitor |

Low-risk requests raised by Rack Centre staff are approved on save and have no approver. Other requests wait for the DC Manager, and for HSE first when a RAMS document is required.

## Visitor

Visitors have no Odoo id in this API.

| Field | Type | Empty | Entriss |
|---|---|---|---|
| `name` | Text | `false` | Split into `Visitor.firstName` and `Visitor.lastName` |
| `designation` | Text | `false` | Snapshot |
| `company` | Text | `false` | `Visitor.company` |
| `phone` | Text | `false` | `Visitor.phone` |
| `email` | Text | `false` | `Visitor.email` |
| `tag_number`, `laptop_model`, `serial_number` | Text | `false` | Snapshot |
| `check_in_status` | Text | `null` | `checked_in`, `checked_out`, or null. Snapshot and the mapped visitor. Not written to `Visit`. |
| `checked_in`, `checked_out` | Date-time | `null` | Snapshot. Not written to `Visit`. |
| `access_card` | Object | — | Mapped to `AccessCard` when `number` is present |

A single name token is stored as both first and last name because `Visitor.lastName` is required.

## Access card

The card hangs off the visitor. There is no request-level `access_cards` array and no separate card id.

| Field | Type | Empty | Entriss |
|---|---|---|---|
| `number` | Text | `null` | `AccessCard.cardNumber`. Always `E0:0` plus four digits when issued, for example `E0:05744`. |
| `holder_name` | Text | `null` | Snapshot. The card is linked by the visitor row, not by this label. |
| `status` | Text | Never null | `none`, `issued`, or `returned` |
| `valid_from`, `valid_until` | Date-time | `null` | `validFrom`, `validTo`. This is the request access window. |
| `issued_by`, `issued_on` | Link, date-time | `null` | Snapshot. `issued_on` feeds `sourceUpdatedAt` when present. |
| `returned_by`, `returned_on` | Link, date-time | `null` | Snapshot |

Status mapping:

| API | `AccessCard.status` |
|---|---|
| `issued` | `ACTIVE` |
| `returned` | `INACTIVE` |
| `none`, missing, or anything else | `UNKNOWN` |

A null `number` is not stored. `none` means no card was issued. Entriss records a warning and continues.

After approval, the desk updates this object: issuing a card checks the visitor in, returning it checks them out. A scheduled Odoo job releases expired cards and checks those visitors out. A change to `start_date` or `end_date` moves the validity of every card still held. Entriss sees those changes only on the next fetch.

## Links, empty values, and dates

Links are `{"id": 12, "name": "..."}`, or `null`. They are not `[id, "name"]` pairs.

Empty text is `false`, not `null` and not `""`. Empty links and dates are `null`. `check_in_status`, card `number`, and card `holder_name` are `null` when empty. Entriss treats `false`, `null`, and `""` as no text. `from_portal: false` stays false, because that boolean is a real value.

Date-times are UTC with no zone suffix, for example `2026-11-23T16:30:00`. `request_date` and `approved_date` can include microseconds. Entriss keeps millisecond precision and stores a UTC `Date`. Add one hour to display Lagos time. Lagos is UTC+1 and does not observe daylight saving.

A zone offset on input is ignored by Odoo: `2026-11-24T09:00:00+01:00` is read as 09:00 UTC, not 08:00 UTC. Entriss applies that same rule when it parses a value, and it does not convert a caller's filter from Lagos to UTC. Pass UTC. `lagosCalendarDayToUtcRange("2026-11-24")` returns `2026-11-23 23:00:00` through `2026-11-24 22:59:59` for callers who start from a Lagos civil day.

Archived requests are never returned, even when they were approved. The form has no button to undo an approval. An approved request leaves the API only if it is archived.

Area labels can be renamed in Odoo. Entriss does not match them to a branch. `locationCode`, `branchId`, and `hostMemberId` stay unset by this import.

## Errors and retries

API errors are JSON: `{"error": "invalid_token", "message": "Invalid access token"}`. HTTP 404 and 405 are HTML pages with no error code.

| HTTP | Code | Entriss |
|---|---|---|
| 401 | `missing_token` | Stop. The `Authorization` header was absent. |
| 401 | `invalid_token` | Stop. Wrong token, lowercase `bearer`, or extra characters. |
| 503 | `token_not_configured` | Stop. The server parameter is blank. This 503 is not retried. |
| 500 | `server_error` | An unreadable date such as `date_from=foo`, or a database fault. Entriss retries up to 3 times, then stops. The client rejects an unreadable date before the call so it does not cause this. |
| 405 | none | Stop. Use GET. |
| 404 | none | Stop. Check the host and path. |

The client also retries 408, 429, 502, and 504, and a failure that never produced a response. Those are transport failures. The guide does not define them. `Retry-After` is honored and capped at 10 seconds. The token is not written into the error.

## How Entriss pages

`listAllApprovedAccessRequests` starts at `offset` 0 and adds `count` after each page. It stops when `count` is 0, when `offset >= total`, or after 1,000 pages. Default `limit` is 100 (`ODOO_PAGE_SIZE`, clamped to 1–1,000). References already seen are skipped so a row that moves between pages is stored once.

`getAccessRequestByReference` sends `ref` and returns the row only when `reference` matches exactly.

## Validation

A payload without `id` is rejected. Everything else is imported with warnings.

| Condition | Result |
|---|---|
| `visitors` is `false`, `null`, or not a list | Empty visitor list, warning `no_visitors` |
| Visitor is not an object, or `name` is empty | Visitor skipped, warning `visitor_skipped` |
| `access_card` is missing or not an object | Warning `card_missing` |
| `access_card.number` is null | No card row, warning `card_not_issued` |
| `reference` is not `REQ` plus 10 digits | Warning `reference_format`. The value is still stored. |
| Date text is not a real UTC date | Field becomes null, warning `invalid_date` |
| `state` is present and not `approved` | Warning. The row is still stored. |
| More than one active Entriss visitor has the same email | That visitor is skipped, warning `visitor_ambiguous` |
| A later payload no longer includes a stored visitor or card | The row is kept, warning `visitor_absent` or `card_absent` |

`previewOdooImport` and `dryRunOdooImport` stop after this transform. They do not write.

## Persistence

`importOdooPayload` validates, maps, and writes one request in a single database transaction. `recordOdooImportRun` does that for a list of payloads that the caller has already fetched, and writes one `OdooSyncRun` with trigger `MANUAL`.

| Model | Identity | Write |
|---|---|---|
| `OdooAccessRequest` | `(organizationId, odooId)`, then `reference` | Insert, or update when the content hash changes |
| `Visitor` | Synthetic `odooPartnerId`, then a single active email match | Insert, or refresh name, email, phone, and company. Photos and notes are left alone. |
| `OdooRequestVisitor` | `(organizationId, accessRequestId, odooPartnerId)` | Insert or update the link. `visitId` stays null. |
| `AccessCard` | `(organizationId, odooCardId)` where the key is `card:` plus the card number | Insert or update number, status, holder link, and validity |
| `OdooSyncRun` | New row per `recordOdooImportRun` call | `RUNNING`, then `SUCCEEDED`, `PARTIAL`, or `FAILED` |

The person key is `rc:` plus a SHA-256 of the email, or of the phone digits when there is no email, or of the name and company when there is neither. Two visitors on the same request who collapse to the same key get a second key. Re-importing the same payload in the same order is idempotent.

The content hash covers the normalized request, the partner keys, and the cards. An unchanged hash does not rewrite visitors or cards. The run still counts `requestsUnchanged`. If this run's id differs, only `lastSyncRunId` is updated.

A skipped visitor is left out of the stored hash so the next run tries the email match again.

People and cards that disappear from a later payload are not deleted. Archiving is the only way a request leaves the API, and a missing child is not proof that Odoo revoked the card. The run records the absence. Status is `PARTIAL` when any record was rejected or an absence, ambiguous email, or duplicate reference was recorded. Status is `FAILED` only when every record was rejected. `card_not_issued` is normal and does not mark the run partial.

The same reference on two different Odoo ids is not merged. Entriss keeps the row found by id and warns `duplicate_reference`.

`rawSnapshot` stores the normalized request, including fields that have no column: description, areas, RAMS, equipment, and check-in times. It does not store the token.

## Configuration

| Variable | Required | Use |
|---|---|---|
| `ODOO_BASE_URL` | Yes | Odoo origin, for example `https://<staging-host>` |
| `ODOO_API_TOKEN` | Yes | Raw token. Do not include the word `Bearer`. |
| `ODOO_ACCESS_REQUESTS_PATH` | No | Defaults to `/api/access_request/approved` |
| `ODOO_PAGE_SIZE` | No | Defaults to 100. Clamped to 1–1,000. |
| `ODOO_SYNC_ORGANIZATION_ID` | No | Reserved for a future poll. This layer does not read it. |

`isOdooConfigured` is true when the base URL and token are set.

## Examples

Check the token. Expect HTTP 200 and one request.

```bash
curl -i -H "Authorization: Bearer $TOKEN" \
  "https://<odoo-host>/api/access_request/approved?limit=1"
```

One request:

```bash
curl -H "Authorization: Bearer $TOKEN" \
  "https://<odoo-host>/api/access_request/approved?ref=REQ0000058068"
```

Visitors whose access starts on 24 November 2026 in Lagos. That Lagos day is 23:00 on 23 November through 22:59:59 on 24 November, UTC.

```bash
curl -G -H "Authorization: Bearer $TOKEN" \
  --data-urlencode "date_from=2026-11-23 23:00:00" \
  --data-urlencode "date_to=2026-11-24 22:59:59" \
  "https://<odoo-host>/api/access_request/approved"
```

A successful body has the envelope above and, inside `results`, objects shaped like the guide: `id`, `reference`, `visitors[].access_card`, and so on. Names and numbers in the guide's sample are illustrative. The field names are not.

## Known limitations

- Entriss does not poll, schedule, or retry a failed import on a timer. `POST /api/v1/odoo/sync` still returns not implemented. Call `recordOdooImportRun` with payloads already fetched.
- Import does not create `Visit` rows, send invitation mail, match a host member, or match a branch. `locationCode` stays null because the API sends area names, not a branch code.
- Check-in and check-out on the payload are stored on the snapshot only. They do not change an Entriss visit.
- There is no write endpoint. Visitor additions, check-in, and check-out leave Entriss as outbound events. Live mode records that the update was not sent. See `rackcentre/architecture/Odoo-Two-Way-Sync.md`.
- There is no visitor id. People with no email are matched by phone, then by name and company. Two different people who share that fallback can be stored as one visitor. Two active visitors with the same email are not guessed between.
- A card is identified by its number. The same number on a later request updates the existing card and points it at the latest request.
- Designation, laptop details, tag number, RAMS, and area names have no columns of their own. They live in `rawSnapshot`.
- The guide asks callers to poll at most once a minute. This layer does not enforce that, because it does not poll.
- The payload contains names, phone numbers, and email addresses. Store only what this import writes, and handle it under the Nigeria Data Protection Act 2023.
- To list everyone allowed on site on a day, page through requests whose access starts on or before that day, then keep those whose `end_date` is still open. `date_from` and `date_to` filter the start only.
