# Visit detail stability

Date: 11 December 2026

Opening a visit once showed “A database error occurred while processing the request”. The next open of the same visit loaded. That message is the API’s wrapper for a Prisma database error.

## Root cause

Connection handling. The Postgres pool was keeping idle clients until the remote server closed them. The next Visit Detail query then checked out a dead connection and failed. A later request checked out a live connection and succeeded. The failure is intermittent because it only happens after the connection has been idle long enough for the server to drop it.

## Affected query

`getVisitDetailById` in `lib/services/visit.service.ts`, served by `GET /api/v1/visits/[visitId]`.

```ts
prisma.visit.findFirst({
  where: tenantVisitWhere(ctx, visitId),
  include: visitDetailInclude,
})
```

`visitDetailInclude` loads visitor, branch, host and host user, organization, approvals with approver user, and events with actor. The drawer calls this through `getVisit`. The visits list and the activity stream are separate queries.

## What was checked

| Possibility | Result |
|---|---|
| Relation loading | The include is the same on every open. A warm connection returns the visit every time. |
| Lazy loading | These relations are loaded in the include. Prisma is not issuing a later lazy query for them. |
| Connection handling | This matches the report. One open failed, and the retry of the same visit succeeded. Idle pooled connections are closed by the server; the first use of that socket fails. |
| Null data | Required links (visitor, branch, host, host user, approval approver, approval user) have no dangling foreign keys in this database. Event actor is optional and may be null without failing the query. |
| Stale id references | The same foreign-key check returned zero orphans. A stale required id would fail on every open, including the retry that succeeded. |

A direct repeat of that include, 20 times in sequence and 12 times in parallel, returned the visit with zero failures. Six sequential and six parallel API reads of visit `ab6d052c-c0b0-4746-94c0-1d28f848f41d` also returned 200 while the connection was already warm. The error does not reproduce on a live connection.

## Fix

The shared pool now keeps sockets alive, drops them after 20 seconds of idle time, waits up to 10 seconds for a connection, and caps the pool at 10. An idle-client error is logged as `[db] idle connection closed`.

`getVisitDetailById` retries that `findFirst` once when the error is a dropped or saturated connection (`P1001`, `P1002`, `P1008`, `P1017`, `P2024`, `P2034`, or a closed-connection message). A missing visit, a validation error, and an inconsistent relation still fail immediately.

The pool settings apply when the server process creates the Prisma client. A dev process that was already running keeps the pool it created at startup until that process restarts. The retry is in the visit service and is used by requests after that module reloads.

## Open and close tests

Signed in as the Rack Centre owner, after the retry was in the request path.

| Check | Result |
|---|---|
| First open of Adeyemi Tugbobo (`ab6d052c-c0b0-4746-94c0-1d28f848f41d`) | Drawer showed the visitor, host, site, and request. No database error. |
| Six close-and-open cycles across Ngozi Batch, Adeyemi Tugbobo, and Samuel Adebanji | 6 loaded, 0 database errors. Each open issued `GET /api/v1/visits/:id` and received 200. |
| Eight more sequential reads of the Adeyemi visit | 8 of 8 returned 200. |
| Six parallel reads of the same visit | 6 of 6 returned 200. |

The dev server log for those reads is 200 throughout. No database error was shown in the drawer.
