# Production login fix

Date: 11 December 2026

## Root cause

Credentials sign-in kept `redirect: false`, then called `router.push(callbackUrl)` and `router.refresh()`.

`signIn` writes the session cookie before it resolves. `router.refresh()` then asked the server for the login page again. That page redirects when a session already exists. During the soft refresh the redirect removed the form and left the auth layout, so only the login background remained. The address stayed at `/login?callbackUrl=%2F`.

A manual refresh loaded the login page as a full document request. The same redirect then sent the browser into the workspace, which is why a reload appeared to fix it.

The cookie was already valid. `NEXTAUTH_URL`, middleware, role checks, and `SessionProvider` were not the failure. The form was still mounted in the "Signing in…" state until the refresh replaced the page segment.

## Fix

After a successful credentials sign-in, the browser loads the destination with `window.location.assign`. That request carries the new session cookie. Middleware and the application layout read the session, and the workspace renders on the first response.

The form stays on "Signing in…" until the document is replaced.

`redirect: false` is unchanged. An incorrect password still shows the inline error and stays on the login page.

A callback that is not a same-origin path is replaced with `/`. Absolute URLs and protocol-relative values are not followed.

Password setup and invitation acceptance used the same `router.push` plus `router.refresh` sequence after credentials sign-in. They now use a full navigation as well.

Middleware, the JWT session callbacks, and role permissions are unchanged. Entriss and Rack Centre share this login form. The home page still chooses Command Centre only when the Rack Centre flag is on.

## Files changed

- `components/auth/login-form.tsx`
- `components/auth/setup-password-page.tsx`
- `components/auth/accept-invite-page.tsx`
- `lib/auth/post-login-path.ts`
- `lib/auth/post-login-path.test.ts`

## Tests performed

`npx tsx --test lib/auth/post-login-path.test.ts`: 3 passed, 0 failed.

`npx tsc --noEmit`: exit 0.

`npm run build`: exit 0. Next.js printed the existing middleware deprecation warning and compiled successfully.

Browser, local dev server:

| Check | Result |
|---|---|
| Incorrect password | Stayed on `/login?callbackUrl=%2F`. The form remained and showed "Invalid email or password. Please try again." |
| Direct visit to `/reception` while signed out | Redirected to `/login?callbackUrl=%2Freception` with the form visible. |
| Sign-in with `callbackUrl=/` | Address became `/` without a manual refresh. Command Centre rendered. The button read "Signing in…" until the page changed. |
| Sign out, then sign-in with `callbackUrl=/reception` | Address became `/reception`. The Reception floor rendered. |
| Sign out again | Returned to `/login`. |
| External callback | Unit test: `https://evil.example/phish`, `//evil.example`, and a backslash path all resolve to `/`. |

The named Rack Centre accounts were not signed in. Their password is not stored in the project, and the login form does not vary by role. A temporary Rack Centre owner was created for the success checks and deleted afterward.

The seeded platform admin password no longer matches the stored hash, so that Entriss account was not signed in. It uses this same form.

## Remaining issues

This revision is local. `https://rackcentre-poc.vercel.app` still runs the previous client navigation until this change is deployed.

No redirect loop was observed. The session was present on Command Centre and on Reception after navigation.
