/**
 * Reception assigns an existing test-card identifier to a checked-in visitor.
 * Card numbers are never generated. Odoo-imported rows are not rewritten.
 * A successful assignment is handed to the existing Odoo CARD_ISSUED queue.
 * That queue also checks the visitor in at Odoo, so this path never sends CHECK_IN.
 */

import { cardIssuedKey } from "@/lib/rack-centre/odoo-outbound";

export const RECEPTION_CARD_PREFIX = "reception:";

export type CardInventoryRow = {
  cardNumber: string;
  status: "ACTIVE" | "INACTIVE" | "UNKNOWN";
  visitorId: string;
};

export type AssignableTestCard = {
  cardNumber: string;
};

export function receptionCardKey(cardNumber: string) {
  return `${RECEPTION_CARD_PREFIX}${cardNumber.trim()}`;
}

export function listAssignableTestCards(cards: readonly CardInventoryRow[]): AssignableTestCard[] {
  const activeNumbers = new Set(
    cards.flatMap((card) => {
      const number = card.cardNumber.trim();
      return card.status === "ACTIVE" && number ? [number] : [];
    }),
  );
  const available = new Set<string>();
  for (const card of cards) {
    const number = card.cardNumber.trim();
    if (!number || card.status === "ACTIVE" || activeNumbers.has(number)) {
      continue;
    }
    available.add(number);
  }
  return [...available].sort().map((cardNumber) => ({ cardNumber }));
}

export function planReceptionCardAssignment(input: {
  sameOrganization: boolean;
  checkedIn: boolean;
  requestApproved: boolean;
  visitorId: string;
  cardNumber: string;
  cards: readonly CardInventoryRow[];
}): { ok: true; cardNumber: string; odooCardId: string } | { ok: false; message: string } {
  if (!input.sameOrganization) {
    return { ok: false, message: "Visit was not found in this workspace." };
  }
  if (!input.checkedIn) {
    return { ok: false, message: "Assign a card after the visitor has completed check-in." };
  }
  if (!input.requestApproved) {
    return { ok: false, message: "This visit is not linked to an approved access request." };
  }
  const cardNumber = input.cardNumber.trim();
  if (!cardNumber) {
    return { ok: false, message: "Choose a test card that is already recorded." };
  }
  const available = listAssignableTestCards(input.cards);
  if (!available.some((card) => card.cardNumber === cardNumber)) {
    return {
      ok: false,
      message: "That card is not available. Active cards are not assigned to a second visitor, and new card numbers are not created.",
    };
  }
  const odooCardId = receptionCardKey(cardNumber);
  if (odooCardId.length > 128) {
    return { ok: false, message: "That card identifier cannot be stored." };
  }
  return { ok: true, cardNumber, odooCardId };
}

export type ReceptionCardOdooHandoff = {
  enqueueCardIssued: boolean;
  enqueueCheckIn: false;
  /** True when the Odoo visitor id is absent. The existing publisher still receives the event. */
  missingOdooVisitorId: boolean;
  idempotencyKey: string | null;
  visitId: string;
  visitorId: string;
  cardNumber: string;
  holderName: string;
};

/**
 * Decides the Odoo follow-up after the local card row is stored.
 * A missing Odoo visitor id still enqueues; delivery applies the existing dependency check.
 * A repeated assignment keeps the same idempotency key so a succeeded event is not created again.
 * Check-in is never enqueued here, including when Odoo already acknowledged check-in.
 */
export function planReceptionCardOdooHandoff(input: {
  actorOrganizationId: string;
  visitOrganizationId: string | null;
  visitId: string;
  visitorId: string;
  cardNumber: string;
  holderName: string;
  odooVisitorId: string | null;
}): ReceptionCardOdooHandoff {
  const cardNumber = input.cardNumber.trim();
  const holderName = input.holderName.trim() || cardNumber;
  const missingOdooVisitorId = !input.odooVisitorId?.trim();
  const denied: ReceptionCardOdooHandoff = {
    enqueueCardIssued: false,
    enqueueCheckIn: false,
    missingOdooVisitorId,
    idempotencyKey: null,
    visitId: input.visitId,
    visitorId: input.visitorId,
    cardNumber,
    holderName,
  };
  if (!input.visitOrganizationId || input.visitOrganizationId !== input.actorOrganizationId || !cardNumber) {
    return denied;
  }
  return {
    enqueueCardIssued: true,
    enqueueCheckIn: false,
    missingOdooVisitorId,
    idempotencyKey: cardIssuedKey(input.visitId, cardNumber),
    visitId: input.visitId,
    visitorId: input.visitorId,
    cardNumber,
    holderName,
  };
}

/** Local assignment stays even when the Odoo queue or delivery throws. */
export async function handOffReceptionCardIssue(
  publishCardIssued: () => Promise<void>,
): Promise<"queued" | "retained"> {
  try {
    await publishCardIssued();
    return "queued";
  } catch {
    return "retained";
  }
}
