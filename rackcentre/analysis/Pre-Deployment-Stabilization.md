# Pre-deployment stabilization

Date: 11 December 2026

No request, check-in, induction, or approval workflow was redesigned. The HSE Manager role uses the permissions that already open those screens.

## Fixes completed

**TypeScript.** `npx tsc --noEmit` exits 0. The HSE actor id, the invitation email failure path, and the Rack Centre flag assertion in the tenant test are fixed.

**Build.** `npx next build` exits 0.

**HSE Manager.** The system role `hse-manager` is named HSE Manager. Its permissions are `visitor:read`, `access_request:read`, and `audit:read`. Those are the existing gates for visitor profiles, HSE Management, Reports, access requests, and the audit log. It does not include visitor create or update, check-in, or integrations. New organizations receive the role with their other system roles. This Rack Centre workspace was provisioned, and the existing Rack Centre HSE account is on that role. People can also be invited as HSE Manager.

**Notification routing.** A completion notice goes to active HSE Manager members. When none are active, it goes to Security, which is the previous behaviour. With the Rack Centre HSE account active, the recipient selection returns `hse-manager` only.

**Access requests.** The register is the shared table: Reference, Organization, Host, Visit date, Visitors, Status, and Actions. Desktop rows are a single line at 13px type, 8px 12px cell padding, and a 12px status chip, with Open on the right. At 1440px the page and the table do not scroll sideways. At 390px the same columns stack, the status chip and Open stay on the first line, and nothing scrolls sideways. Adding a visitor, sending an invitation, and batch registration stay available to people who can create visitors. The HSE Manager can open requests and cannot add a visitor.

## Validations completed

Signed in through the HSE Manager membership, without printing credentials:

| Check | Result |
|---|---|
| HSE register | Allowed, 3 records |
| Audit log | Allowed, 8 events |
| Audit activity report | Allowed, 8 events |
| Access requests | Allowed |
| Reports dashboard | Allowed |
| Integrations sync history | Forbidden |
| Add visitor | Forbidden |
| Menu | Overview, Visitors, Access Requests, HSE Management, Reports & Analytics, Audit Log, Settings |

Batch Registration is absent from that menu. Settings remains because visitor read already opens it. Arrival policy toggles and people management still require the existing manage permission, which this role does not have.

The access request register was opened in the browser at 1440px and 390px. Open reaches the request detail. A single-line desktop row matches a single-line audit row.

A new induction completion was not created. Routing was checked with the same recipient query the completion notice uses.

## Remaining deployment blockers

- `npx eslint .` exits 1 with 94 errors and 56 warnings, mostly `react-hooks/set-state-in-effect` on existing load effects. See `Deployment-Readiness.md`.
- The Postgres SSL mode warning and the Next.js middleware deprecation warning still print. The build completes.
- Invitation resent and the two visitor-added audit rows still have no visitor name.
- A dev server that was started before the database pool change still needs a restart. Production starts clean.
