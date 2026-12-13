import type { BioStarLinkRecord } from "./biostar-dto";

/** Bound how long a local BioStar mapping may be trusted without reconciliation. */
export const BIOSTAR_SYNC_FRESHNESS_MS = 6 * 60 * 60 * 1000;

function windowsMatch(
  leftStart: string | null | undefined,
  leftEnd: string | null | undefined,
  rightStart: string | null | undefined,
  rightEnd: string | null | undefined,
): boolean {
  return (leftStart ?? null) === (rightStart ?? null) && (leftEnd ?? null) === (rightEnd ?? null);
}

/**
 * Decide whether an existing confirmed BioStar mapping can be reused without
 * another create/update write. Stale, revoked, or window-changed mappings must
 * not skip.
 */
export function canSkipBioStarUserWrite(input: {
  link: BioStarLinkRecord;
  visitId: string;
  windowStart: string | null;
  windowEnd: string | null;
  name: string;
  nowMs: number;
}): { skip: boolean; reason: string | null } {
  const { link } = input;
  if (!link.biostarUserId || !link.loginId) {
    return { skip: false, reason: null };
  }
  if (link.lastError) {
    return { skip: false, reason: null };
  }
  if (
    link.accessStatus === "revoked" ||
    link.accessStatus === "revocation_pending"
  ) {
    return { skip: false, reason: null };
  }
  const syncedAt = Date.parse(link.lastSyncedAt);
  if (!Number.isFinite(syncedAt) || input.nowMs - syncedAt > BIOSTAR_SYNC_FRESHNESS_MS) {
    return { skip: false, reason: null };
  }
  if (link.lastVisitId !== input.visitId) {
    return { skip: false, reason: null };
  }
  if (
    !windowsMatch(
      link.lastSyncedWindowStart,
      link.lastSyncedWindowEnd,
      input.windowStart,
      input.windowEnd,
    )
  ) {
    return { skip: false, reason: null };
  }
  if (link.lastSyncedName && link.lastSyncedName !== input.name) {
    return { skip: false, reason: null };
  }
  return { skip: true, reason: "unchanged_confirmed_mapping" };
}
