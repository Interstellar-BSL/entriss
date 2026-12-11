# Deployment build fix

Date: 11 December 2026

## Root cause

The three modules exist on disk, with the paths and casing the imports use. They were never created under a different name.

They were left out of commit `1f6f1ea` (`test: verify rackcentre deployment`). That commit was made with `git commit -am`, which records changes to tracked files and skips untracked files. The commit did include the files that import them:

- `components/analytics/analytics-page.tsx` imports `AuditActivityReport` and `HseCompletionReport`
- `lib/services/visit.service.ts` imports `withTransientRetry` from `@/lib/db/transient`

Vercel built that commit, so those imports pointed at files that were not in the tree. The local build already had the files and did not fail for this reason.

`audit-activity-report.tsx` also imports `@/lib/api/audit-log`, which imports `@/lib/rack-centre/audit-log`. Those two files were untracked as well. Adding only the three named files would have failed the next compile on that chain.

## Files corrected

No import path was rewritten. The missing modules were added to the branch:

- `components/rack-centre/audit/audit-activity-report.tsx`
- `components/rack-centre/hse/hse-completion-report.tsx`
- `lib/db/transient.ts`
- `lib/api/audit-log.ts`
- `lib/rack-centre/audit-log.ts`

The audit page, audit API routes, audit service, and Integrations page were untracked in the same way and are included so the deployed app matches the local routes.

## Final build result

`npm run build` exits 0. Next.js 16.2.7 compiled the production build and completed its TypeScript pass.
