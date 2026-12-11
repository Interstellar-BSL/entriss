# HSE notification validation

Date: 11 December 2026

Completing a site induction now notifies the HSE Manager, writes an audit event, and writes an activity event. Each record carries the visitor name, the access-request reference, the completion time, and the expiry date. Reports has an Induction completions view of the same facts.

## What runs on completion

`syncPreCheckInHse` completes the induction when the visitor acknowledges it and the current induction is no longer valid. A still-valid induction is left as it is, and no second notice is sent.

The completion then does three things:

1. Writes an in-app notification, type `HSE_COMPLETED`, titled “Induction completed”.
2. Writes audit action `HSE_COMPLETED` on resource `hse_completion`.
3. Writes visit event `hse.completed`. That event is the activity entry and the visit Record line.

Recipients are active members whose role name is “HSE Manager” or whose role slug is `hse-manager` or `hse`. This workspace has no HSE Manager role, so the notice goes to active members in the Security role. When an HSE Manager role is assigned, those members are the only recipients.

The notice body is:

`{visitor name} · {request reference} · Completed {time} · Expires {time}`

## Executed completion

A visitor with no induction was completed against their visit.

| Field | Value |
|---|---|
| Visitor | Omosemba Michael |
| Request | REQ0000032581 |
| Completed | 11 December 2026, 3:02 PM (`2026-12-11T14:02:49.197Z`) |
| Expires | 11 December 2027, 3:02 PM (`2027-12-11T14:02:49.197Z`) |
| Completion | `cmxj22rrr0000qgnofqeomqse` |
| Visit | `4fb3ff8c-895a-4b4b-8ecd-7c7a661d61f3` |

Stored results:

| Record | Result |
|---|---|
| Notification | 1 row. Recipient role: Security. Title: Induction completed. Body includes the visitor, REQ0000032581, the completion time, and the expiry. |
| Audit | 1 `HSE_COMPLETED` row. Metadata includes `visitorName`, `requestReference`, `completedAt`, and `expiresAt` with the values above. |
| Activity | 1 `hse.completed` visit event. Payload includes the same four facts. |

The unit check for the notice text passed (`hseCompletionNotice` in `lib/rack-centre/hse.test.ts`).

## What the screens show

Signed in as the Rack Centre owner.

| Screen | Result |
|---|---|
| Safety inductions | The register has a Request column. Omosemba Michael, REQ0000032581, Completed 11 December 2026, 3:02 PM, valid until 11 December 2027, 3:02 PM. |
| Reports → Induction completions | Columns are Visitor, Request, Completed, and Expires. The same row is present. Three completed inductions are listed. |
| Visit Activity | “Omosemba Michael · REQ0000032581 · Completed Dec 11, 2026, 3:02 PM · Expires Dec 11, 2027, 3:02 PM” |
| Visit Record | “HSE completed” at the same time, with that same line under it. |

The signed-in owner is not the Security recipient, so the notice is on the Security member’s notification list.
