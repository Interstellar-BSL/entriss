# Deployment readiness

Date: 11 December 2026

## Typecheck

`npx tsc --noEmit` exits 0.

The four errors from the previous check are fixed:

- HSE visit events pass an empty actor as `undefined`, which is what the visit-event writer accepts.
- The invitation email failure path keeps the pre-check-in id and visit id after the row is confirmed, so the nested failure handler no longer treats the row as missing.
- The tenant test checks the customer flag list as strings, so the Rack Centre flag can be asserted absent without an impossible type comparison.

## Build

`npx next build` exits 0. Next.js 16.2.7 compiled the production build, finished its own TypeScript check, and generated 92 static pages.

## Lint

`npx eslint .` exits 1. It reports 94 errors and 56 warnings. The errors are the existing `react-hooks/set-state-in-effect` findings on data-loading effects across the app, including screens this sprint did not introduce. One warning is marked fixable by `eslint --fix`. This sprint did not clear that backlog.

## Unresolved warnings

- The Postgres driver warns that `sslmode=prefer`, `require`, and `verify-ca` are treated as `verify-full`. The connection still works. A future driver release will change that alias.
- Next.js prints that the `middleware` file convention is deprecated in favor of `proxy`. The build still completes.

## Deployment blockers

- Lint is not clean. A release gate that requires `eslint` to exit 0 will fail until the existing effect findings are resolved or the rule is adjusted for this codebase.
- Three older audit rows still have an empty visitor name. A safe backfill does not exist. See `Audit-Log-Backfill-Review.md`.
- Restart a long-running dev process before relying on the visit-detail database pool. A fresh production start uses the current pool.
