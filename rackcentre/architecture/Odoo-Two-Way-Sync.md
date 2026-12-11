# Odoo two-way synchronisation

Rack Centre approved requests continue to arrive through the live read API. Changes made in Entriss are queued as outbound events. The published Odoo contract cannot accept those changes, so delivery is simulated unless the workspace is switched to live mode. Live mode records the rejection. It does not call a write URL.

## Contract

`rackcentre/docs/Odoo-API.md` is the contract (rc_access_request 0.1.22). The only operation is:

`GET /api/access_request/approved`

Any other method returns HTTP 405. A wrong path returns HTTP 404. The API cannot create a visitor, amend a request, or update check-in or check-out. `check_in_status`, `checked_in`, and `checked_out` are snapshot fields seen on the next read. Visitors have no Odoo id. After approval, the desk updates the access card inside Odoo, and Entriss sees that only on the next GET.

| Outbound need | Supported by the published API |
| --- | --- |
| Approved requests into Entriss | Yes. Existing import. |
| Visitor additions | No |
| Request amendments | No |
| Check-in updates | No |
| Check-out updates | No |

No live POST path is invented.

## Modes

The workspace setting is `organization_settings.odooOutboundMode`.

| Mode | What happens |
| --- | --- |
| SIMULATED | Default. The local adapter accepts the payload and stores a 200 response. `sent` is false. The Odoo record is not changed. |
| LIVE | The adapter returns 405 with the message that only `GET /api/access_request/approved` is accepted. The event is failed and is not retried. Nothing is sent to Odoo. |

The Command Centre panel switches the mode. The switch requires `integration:sync`. Reading the log requires `integration:read`. `RACK_CENTRE_POC` still gates the module. When the flag is off, check-in and check-out do not enqueue an event.

## Events

| Event | When it is queued | Idempotency key |
| --- | --- | --- |
| Visitor added | A visitor is added to an approved request in Batch Registration | `visitor-added:{requestVisitorId}` |
| Check-in | Check-in, QR check-in, or force check-in succeeds for a visit linked to an access request | `check-in:{visitId}` |
| Check-out | Check-out, QR check-out, or force check-out succeeds for a visit linked to an access request | `check-out:{visitId}` |

Ordinary Entriss visits, which have no access-request link, are not queued. A failure to record the outbound event does not roll back the visitor, the check-in, or the check-out.

The payload stores the event name, time, request reference, Odoo request id, visitor name, email, company, and, for an addition, the reason and designation. It does not store the Odoo token or an invitation token.

## Event log

Each business event is one row in `odoo_outbound_events`.

- Status is Pending, Success, or Failed.
- `payload` is the outbound body. `response` is the adapter status and body.
- `attemptCount`, `lastAttemptAt`, `nextAttemptAt`, and `errorSummary` are the history of that event.
- A succeeded event is not delivered again.
- A live contract rejection is permanent (`retryable` false).
- A thrown delivery is retryable. The next attempt waits 30 seconds, then 120 seconds. The third failure is final.
- Retry pending on the Command Centre panel delivers due pending rows and retryable failures, up to 20 at a time. There is no timer and no poll.

Audit actions on `odoo_outbound_event` are `ODOO_OUTBOUND_QUEUED`, `ODOO_OUTBOUND_SUCCEEDED`, and `ODOO_OUTBOUND_FAILED`. A linked visit also gets an `odoo.outbound` timeline entry.

## Command Centre

The Odoo synchronisation panel shows:

- Last sync, with the latest outbound attempt and the latest inbound import
- Outbound events, success, failed, and pending
- The current mode
- The latest events, including reference, status, mode, and the recorded detail

Success in simulated mode means the local adapter accepted the payload. It does not mean Odoo was updated.

## What stays live

The existing approved-request import is unchanged. It still reads `GET /api/access_request/approved` and does not write the local visitor, check-in, or check-out back onto the Odoo snapshot. `rawSnapshot` and `contentHash` are not rewritten by an outbound event. A locally added visitor still uses a `local:` partner key and `addedLocally`.

## Remaining limits

- Odoo cannot be updated until it publishes a write API. Switching to live demonstrates that gap. It does not create one.
- Desk check-in and check-out inside Odoo are still visible only on the next approved-request read.
- A locally added visitor has no Odoo partner id.
- Request amendments other than a visitor addition are not queued.
- Outbound delivery runs when the business action succeeds, and again when someone retries. It does not run on a schedule.
