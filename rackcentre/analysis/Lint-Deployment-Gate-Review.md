# Lint deployment gate review

Date: 11 December 2026

Deployment requires a successful build. That build includes TypeScript. Lint is not required.

## What the deploy path runs

| Check | Required to deploy? | Where it runs |
|---|---|---|
| Build | Yes | GitHub Actions, `npm run build` |
| Typecheck | Yes, inside the build | `next build` prints “Running TypeScript” and fails the build on type errors |
| Lint | No | `npm run lint` is a manual script |

There is no separate `typecheck` script. `npx tsc --noEmit` is not called by CI. The TypeScript pass inside `next build` is the gate, and that pass currently exits 0.

## 1. Vercel

No Vercel project file, `vercel.json`, or Vercel workflow is in this repo. Nothing in Vercel can require lint.

## 2. package.json scripts

- `build` is `next build`.
- `lint` is `eslint`. Nothing calls it.
- `postinstall` is `prisma generate`.
- There is no `prebuild`, `predeploy`, or `prepare` script.

`next.config.ts` sets `output: 'standalone'` and unoptimized images. It has no lint or TypeScript override. Next.js 16 removed `next lint`, and `next build` no longer runs linting.

## 3. CI/CD and GitHub Actions

One workflow: `.github/workflows/main_entriss-visitor-system.yml`.

It runs on push to `main` and on manual dispatch. The build job runs `npm ci` and `npm run build`, then zips the standalone output. The deploy job publishes that zip to the Azure Web App `entriss-visitor-system`, production slot. The workflow does not run `eslint` or `tsc`.

## 4. Pre-deploy hooks

No Husky directory, lint-staged config, Lefthook config, or other pre-commit or pre-deploy hook is in the repo.

## Is lint required for deployment?

No. `npx eslint .` exits 1 today, and that result does not block the Azure workflow. The build that the workflow runs completed successfully after the type fixes.

## Rules behind the 94 errors

`npx eslint .` reports 94 errors and 56 warnings. Exit code 1 comes from the errors. The warnings do not decide the exit code unless `--max-warnings 0` is added. CI does not add that flag.

| Rule | Errors | What it flags |
|---|---:|---|
| `react-hooks/set-state-in-effect` | 54 | `setState` called directly in an effect, including the usual “load on mount” effects |
| `react-hooks/error-boundaries` | 21 | JSX returned from inside `try/catch`. Twenty-one of these are the Import panel in `odoo-operations.tsx` |
| `react-hooks/refs` | 17 | Reading a ref during render, concentrated in the kiosk camera and QR scanner |
| `react-hooks/purity` | 1 | `Date.now()` during render |
| `@typescript-eslint/no-empty-object-type` | 1 | An empty object type |

The 56 warnings are `@typescript-eslint/no-unused-vars` (42), `@next/next/no-img-element` (5), `jsx-a11y/role-has-required-aria-props` (4), `react-hooks/exhaustive-deps` (3), one unused `eslint-disable` for that deps rule, and `react-hooks/incompatible-library` (1).

## Are the 94 errors pre-existing?

Yes, as technical debt against the Next.js 16 React hook rules. Blame on the 94 error lines puts 86 on commits already in the tree. Six of the remaining lines are edits inside the Import panel `try/catch` that already returned JSX, so that `error-boundaries` finding was already there. One line is new: the visits page effect that copies the `q` search param into state (`components/visits/visits-page.tsx`). One line could not be blamed. The other 93 errors are the existing load-effect, kiosk-ref, and try/catch patterns, not a new set of defects from this stabilization pass.

## Effort to clear them

Clearing them means changing the code so the rules pass. Turning the rules off would make `eslint` exit 0 and would leave the findings in place.

| Group | Effort | Notes |
|---|---|---|
| 21 `error-boundaries` | Small, a few hours | Move the data fetch out of the `try` that also returns the Import panel, then check any other `try` that returns JSX |
| 1 `purity` and 1 empty object type | Small, under an hour | Local edits |
| 17 `refs` | About a day | The kiosk camera and scanner need their ref reads moved out of render, then a check on a device |
| 54 `set-state-in-effect` | Several days | Spread across staff screens. Each effect needs a different load or sync structure, then the screen needs a regression pass |

A careful clear of all 94 errors is on the order of three to five days, mostly the 54 effect findings. It is not required before the current Azure deploy.
