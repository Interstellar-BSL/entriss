import type {
  BioStarCreateUserInput,
  BioStarUpdateUserInput,
  BioStarVisitorMapInput,
} from "./biostar-dto";

/**
 * Stable BioStar login_id — no NIN, email, or biometric material.
 * BioStar rejects oversized login IDs (error 131082: Invalid length of Login ID).
 * Keep well under the common 32-character operator login limit.
 */
export function biostarLoginIdForVisitor(visitorId: string): string {
  // e_<deterministic numeric user id> — unique, short, ASCII-safe.
  return `e_${biostarUserIdForVisitor(visitorId)}`.slice(0, 32);
}

/**
 * Deterministic numeric-ish BioStar user_id in a high range to reduce
 * collision with manually created admin/operator accounts.
 */
export function biostarUserIdForVisitor(visitorId: string): string {
  let hash = 2166136261;
  for (let i = 0; i < visitorId.length; i += 1) {
    hash ^= visitorId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = hash >>> 0;
  const id = 900_000_000 + (positive % 99_000_000);
  return String(id);
}

export function formatBioStarDateTime(value: Date): string {
  const iso = value.toISOString();
  // BioStar examples use fractional seconds with two digits: .00Z
  return iso.replace(/\.\d{3}Z$/, ".00Z");
}

function resolveValidityWindow(input: BioStarVisitorMapInput): {
  start: Date;
  end: Date;
} {
  const start =
    input.windowStart ??
    input.scheduledAt ??
    new Date(Date.UTC(2001, 0, 1, 0, 0, 0));
  const end =
    input.windowEnd ??
    (input.scheduledAt
      ? new Date(input.scheduledAt.getTime() + 8 * 60 * 60 * 1000)
      : new Date(Date.UTC(2030, 11, 31, 23, 59, 0)));
  if (end.getTime() <= start.getTime()) {
    return { start, end: new Date(start.getTime() + 60 * 60 * 1000) };
  }
  return { start, end };
}

export function mapVisitorToBioStarCreate(
  input: BioStarVisitorMapInput,
): BioStarCreateUserInput {
  const { start, end } = resolveValidityWindow(input);
  const name = `${input.firstName} ${input.lastName}`.trim() || "Visitor";
  return {
    userId: biostarUserIdForVisitor(input.visitorId),
    loginId: biostarLoginIdForVisitor(input.visitorId),
    name: name.slice(0, 120),
    startDatetime: formatBioStarDateTime(start),
    expiryDatetime: formatBioStarDateTime(end),
    userGroupId: input.userGroupId,
    disabled: false,
  };
}

export function mapVisitorToBioStarUpdate(
  input: BioStarVisitorMapInput,
): BioStarUpdateUserInput {
  const created = mapVisitorToBioStarCreate(input);
  return {
    name: created.name,
    startDatetime: created.startDatetime,
    expiryDatetime: created.expiryDatetime,
    disabled: false,
    userGroupId: created.userGroupId,
  };
}

/**
 * Normalize Entriss AccessCard.cardNumber for BioStar CSN assignment.
 * Preserves the operator-facing display value; never invents a number.
 */
export function mapAccessCardNumberForBioStar(cardNumber: string): {
  cardId: string;
  displayCardId: string;
} {
  const trimmed = cardNumber.trim();
  if (!trimmed) {
    throw new Error("Access card number is empty");
  }
  // Prefer digit-only CSN when the stored value embeds punctuation (e.g. E0:05744).
  const digits = trimmed.replace(/\D+/g, "");
  return {
    cardId: digits || trimmed,
    displayCardId: trimmed,
  };
}

export function cardNumbersMatch(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  if (!left || !right) return false;
  const a = mapAccessCardNumberForBioStar(left);
  const b = mapAccessCardNumberForBioStar(right);
  return (
    a.cardId === b.cardId ||
    a.displayCardId === b.displayCardId ||
    left.trim() === right.trim()
  );
}
