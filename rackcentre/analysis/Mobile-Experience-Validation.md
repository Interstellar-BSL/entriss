# Mobile experience validation

Date: 12 December 2026

Checks used a desktop browser with viewport emulation. A physical phone was not used.

## Root cause of the login issue

Credentials sign-in saved the session, then the client refreshed the login route. The login page called `redirect()` as soon as a session existed. During that soft refresh, Next.js removed the form and left the auth layout on screen. The address stayed at `/login?callbackUrl=%2F`. A manual reload worked because it was a full document request, and the same redirect then ran as a normal navigation.

The session cookie was already valid. Middleware, organization resolution, and `SessionProvider` placement were not the failure.

## Root cause of the dropdown issue

Batch Registration used a native `<select>` filled from the first 100 access requests, ordered by creation time, and then dropped any request whose window had ended. Open requests outside that page never appeared. On a phone, that control also sits inside a shell with `overflow: hidden`, which is a known place for the system picker to open empty.

A failed load was stored as an empty list, so an API error looked the same as “no requests”.

## Fixes implemented

Sign-in still uses `redirect: false`, so a wrong password stays on the form. After a successful sign-in, the client reads the session with `getSession()` and then calls `router.replace` for the callback path. The login page no longer throws `redirect()` when a session already exists. It shows “Opening your workspace…” and replaces the route from the client. Password setup and invitation acceptance use the same session-then-replace sequence.

The batch picker is an in-page list. It asks the access-request API for `eligible=open`, which keeps requests whose `windowEnd` is missing or still ahead. That is the same window check the add-visitor service already enforces. Search matches reference, company, or Odoo id. Selecting a request shows the approved count and the current visitor count. An empty result says “No active approved requests available.” A failed load shows the error and a Try again button. Duplicate detection, audit logging, and visitor creation are unchanged. No visitor was created during the check.

## Mobile navigation

Below 1024px the desktop sidebar is hidden and the header shows a menu button, the Rack Centre mark, the page title, notifications, and the profile control. The menu button had been inside a header region that was set to `display: none` below 760px, so it could not be opened.

The button opens a dialog drawer. It lists Overview, Visitors, Visits, Access Requests, Batch Registration, Self Check-In, Reception, HSE Management, Reports & Analytics, Audit Log, Integrations, and Settings, limited to destinations the signed-in user is allowed to open. The drawer closes on a navigation, on Escape, and on a tap outside. Focus moves into the drawer and returns to the menu button.

## Screens improved

The Rack Centre shell now uses the dynamic viewport height, a 44px menu target, tighter page padding below 1024px, wrapping actions, and table scrolling inside the table container. Access Requests keeps its stacked phone rows. The header no longer hides the page title on a phone.

Entriss navigation and the Entriss shell were not restyled. Both products share the login form, so the session handoff applies there as well.

## Tests performed

`npx tsc --noEmit`: exit 0.

`npx tsx --test` for the post-login path and batch window rules: 9 passed, 0 failed.

Browser emulation at 390×844, signed in as a temporary Rack Centre owner that was deleted afterward:

| Check | Result |
|---|---|
| Wrong password | Form stayed on `/login?callbackUrl=%2F` with the invalid-password message. |
| Sign-in with `callbackUrl=/` | Address became `/`. Command Centre rendered. No manual refresh. |
| Sign out, then sign in again | Returned to `/login`, then Command Centre rendered again. |
| Menu at 390px | Button visible. Drawer listed the authorized pages. |
| Access Requests, Batch Registration, Visitors, Overview | Each opened from the drawer, and the drawer closed. |
| Escape and outside tap | Both closed the drawer. Escape returned focus to the menu button. |
| Batch search for WIOCC | Two open requests. Selecting REQ0000057808 showed 1 approved / 1 on request. The visitor form was not submitted. |
| Horizontal overflow | No page-level overflow at 360, 390, 430, 768, or 1280 on Command Centre, Access Requests, request detail, Batch Registration, Visitors, Visits, Reception, Self Check-In, HSE, Reports, Settings, Audit Log, and Integrations. |
| Tablet and desktop | At 768px the menu button is shown. At 1280px the sidebar is shown and the menu button is hidden. |

## Remaining issues

This revision is local. The Vercel deployment still has the previous login navigation until this change is deployed.

The named Rack Centre accounts were not signed in. Their password is not stored in the project. The login form does not vary by role.

A public pre-check-in link was not opened, because this check did not use a live invitation token. Visit detail is reached from a visit row rather than a separate list link; the visits register itself fit at 390px.

The empty-request and failed-load messages were not exercised against live data, because open requests loaded successfully.
