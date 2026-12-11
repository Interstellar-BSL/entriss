import { emptyDraft, type PreCheckInDraft } from "@/components/rack-centre/precheckin/types";

/** Browser cache only. The database draft is the source of truth. */
function storageKey(token: string) {
  return `rack-centre-precheck:${token}`;
}

export function readPreCheckDraft(token: string, reference = ""): PreCheckInDraft {
  if (typeof window === "undefined") {
    return emptyDraft(reference);
  }
  try {
    const raw = window.localStorage.getItem(storageKey(token));
    if (!raw) {
      return emptyDraft(reference);
    }
    const parsed = JSON.parse(raw) as Partial<PreCheckInDraft>;
    return { ...emptyDraft(reference), ...parsed, reference: parsed.reference || reference };
  } catch {
    return emptyDraft(reference);
  }
}

export function writePreCheckDraft(token: string, draft: PreCheckInDraft) {
  window.localStorage.setItem(storageKey(token), JSON.stringify(draft));
}

export function clearPreCheckDraft(token: string) {
  window.localStorage.removeItem(storageKey(token));
}
