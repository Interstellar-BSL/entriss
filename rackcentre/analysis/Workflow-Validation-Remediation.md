# Workflow Validation Remediation

Visit projection is in place. This note records the follow-up fixes for the workflow validation findings.

## Fixes implemented

### Sync status lifecycle

`OdooSyncStatus` now includes `ABANDONED`. Each run stores `lastProgressAt`.

A new run starts as Running and stamps `lastProgressAt`. During import, the run updates `requestsSeen` and `lastProgressAt` as requests are processed. When the import finishes, the run is written as Completed (`SUCCEEDED`), Partial, or Failed, with `finishedAt` set. A finished import is no longer left on Running.

Any Running run that has not reported progress for 30 minutes is marked Abandoned. The cutoff uses `lastProgressAt`, or `startedAt` when progress was never recorded. This check runs before a new sync, when sync history is listed, and when the Command Centre or an access-request detail page is loaded. Existing stuck runs are abandoned the next time one of those screens loads.

Staff labels are Running, Completed, Partial, Failed, and Abandoned. The Command Centre integration card and the access-request sync badge use those labels. Completed is the label for `SUCCEEDED`.

### Command Centre request list

The list and the active-request count use the same rule: the access window has not ended (`windowEnd` is empty or still in the future).

The five rows are the active requests that end soonest (`windowEnd` ascending, empty windows last). Each row shows the reference, visitor count, access window, and request status. When nothing is inside its window, the card says so.

### Pending pre-check-in

The metric counts request visitors on an access request that is still inside its window, whose latest invitation is not Completed and not Revoked.

Excluded:

- Requests whose window has ended
- Visitors whose latest invitation is Completed
- Visitors whose latest invitation is Revoked

Included:

- No invitation yet (Not started)
- In progress
- Expired invitation on a request that is still inside its window

The latest invitation is used, so a reissued link is not hidden by an older revoked row. The card note reads “Active requests still waiting on pre-check-in”.

### Dates

Access windows, access-request dates, Command Centre sync times, visitor lists and profiles, visit lists, reception activity, and kiosk scheduled times use one formatter: day, month, year, and time.

Arrival denial sentences stay time-only (`Access permitted after 10:00 AM.` and `Access window expired at 4:00 PM.`).

### Invitation status

Staff status is derived in one place:

| Condition | Status |
| --- | --- |
| No invitation | Not started |
| Revoked, including when the window has also passed | Revoked |
| Past the usable time, including a completed invitation whose QR has expired | Expired |
| Completed and still usable | Completed |
| Otherwise | In progress |

Revoked rows are read even after their active key is cleared. Access request detail, the visitor profile, and the pending metric all use this status. Revoked is not pending and is not completed.

## Metrics adjusted

- Pending pre-check-in is an operational count of visitors on active requests, not the historical imported total.
- Onsite, pending check-out, and the weekday chart still read projected visits. The weekday chart counts visits scheduled in the current Lagos week.
- Early arrival and expired access attempts still count today's audit events on those visits.
- The Command Centre request card counts and lists only requests still inside their window.

## Status changes

- Sync runs: Running, Completed (`SUCCEEDED`), Partial, Failed, Abandoned.
- Invitations: Not started, In progress, Completed, Expired, Revoked. Expired is derived from the invitation clock. It is not a stored enum value.

## Remaining gaps

- Reports and Analytics do not list invitation status. Audit timestamps already include the date and time. A future invitation report should use the same status function.
- Receptionist, Security, Host, and Viewer still cannot open access requests, because that screen requires access-request read. The status labels are consistent on the screens those roles can open.
- Help still opens Settings, and Command Centre “Add visitor” still opens the new-visit form.
- A failed historical sync can show a finish time a fraction of a second before its start. New runs set finish time when they end.
- Ambiguous branch or host mapping still blocks visit projection until a unique match or a fallback is set. Entriss Demo resolved through its single active branch and host.
