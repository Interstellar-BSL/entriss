# Odoo two-way synchronisation (API v2.0)

Rack Centre approved requests arrive through the live read API. Changes made in Entriss are queued as outbound events and delivered with the write token when the workspace is in LIVE mode.

Contract: [`rackcentre/docs/Odoo-API-v2.md`](../docs/Odoo-API-v2.md). Historical v1 read-only notes remain in [`Odoo-API.md`](../docs/Odoo-API.md).

## Modes

| Mode | Behaviour |
| --- | --- |
| SIMULATED | Default. Local adapter accepts the payload. `sent` is false. UI labels **Simulated success**. Odoo is not changed. |
| LIVE | Real HTTP writes to documented v2.0 endpoints using `ODOO_WRITE_TOKEN`. Missing write token fails clearly (no silent simulated success). |

## Authentication

| Env | Use |
| --- | --- |
| `ODOO_READ_TOKEN` (fallback `ODOO_API_TOKEN`) | Inbound GET |
| `ODOO_WRITE_TOKEN` | Outbound writes (required in LIVE) |

Tokens stay server-side. Never logged in Authorization headers. Never returned to the browser.

## Inbound

`GET /api/access_request/approved` with optional `updated_since`, watermark overlap (5 minutes), pagination, and a one-per-minute poll ceiling. Visitor `id`, `external_ref`, and `updated_at` are persisted. Stale Odoo snapshots do not overwrite newer local source timestamps. Locally added visitors are kept.

## Outbound events

| Event | Endpoint | Notes |
| --- | --- | --- |
| Visitor added | `POST /{reference}/visitors` | Stable `external_ref` = request-visitor id |
| Visitor updated | `PATCH /visitors/{id}` | Supported fields only |
| Check-in | `POST /visitors/{id}/check_in` | After Entriss check-in; waits for Odoo visitor id |
| Check-out | `POST /visitors/{id}/check_out` | Does not return a card |
| Card issued | `POST /visitors/{id}/card` | Auto check-in in Odoo — skip redundant check-in |
| Card returned | `POST /visitors/{id}/card/return` | Auto check-out in Odoo — skip redundant check-out |

Dependency order for locally added visitors: Visitor Added → Odoo visitor id confirmed → Check-In / Card / Check-Out.

## Offline resilience (P10)

When Odoo is unreachable, Entriss continues with the last synchronized projections. Check-in, checkout, QR validation, access windows, identity, and HSE stay enforced on Entriss records. LIVE outbound events are deferred (attempts not burned) and drained by `POST /api/v1/internal/odoo/resilience` when connectivity returns. Inbound recovery resumes with `updated_since` + overlap and the one-minute poll ceiling. On Vercel Hobby, invoke that route from an external HTTP scheduler with `Authorization: Bearer ${ODOO_SYNC_CRON_SECRET}` — native minute cron is not available.

Connectivity states: `ONLINE` | `UNAVAILABLE` | `UNKNOWN`. Command Centre shows a compact strip; Integrations holds probe diagnostics. Kiosk offline / Entriss unreachable is distinct from an Odoo outage and does **not** enable unsafe offline check-in.

## Remaining limits

- Live mutations require a configured write token and an explicitly confirmed staging environment.
- Historical simulated events are never bulk-replayed to Odoo.
- Absence from an incremental approved feed is not treated as cancellation.
- Full kiosk offline check-in is not supported on the current hosted deployment.
