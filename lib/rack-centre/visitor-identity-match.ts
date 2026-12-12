/**
 * Identity matching for Rack Centre batch registration and related flows.
 * Email or phone alone is never enough to reuse a profile when names disagree.
 */

export type IdentityMatchOutcome =
  | "no_match"
  | "same_person"
  | "name_conflict";

export type IdentityMatchChannel = "email" | "phone" | "none";

export interface IdentityMatchResult {
  outcome: IdentityMatchOutcome;
  channel: IdentityMatchChannel;
  existingName: string | null;
  enteredName: string;
}

/** Collapse whitespace and case for a stable display-name comparison. */
export function normalizePersonName(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function personDisplayName(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`.replace(/\s+/g, " ").trim();
}

export function namesMatch(left: string, right: string): boolean {
  const a = normalizePersonName(left);
  const b = normalizePersonName(right);
  if (!a || !b) {
    return false;
  }
  return a === b;
}

export function assessIdentityMatch(input: {
  enteredName: string;
  existing: { firstName: string; lastName: string } | null;
  matchedBy: IdentityMatchChannel;
}): IdentityMatchResult {
  const enteredName = input.enteredName.trim().replace(/\s+/g, " ");
  if (!input.existing || input.matchedBy === "none") {
    return {
      outcome: "no_match",
      channel: "none",
      existingName: null,
      enteredName,
    };
  }

  const existingName = personDisplayName(input.existing.firstName, input.existing.lastName);
  if (namesMatch(enteredName, existingName)) {
    return {
      outcome: "same_person",
      channel: input.matchedBy,
      existingName,
      enteredName,
    };
  }

  return {
    outcome: "name_conflict",
    channel: input.matchedBy,
    existingName,
    enteredName,
  };
}
