import { createHash } from "node:crypto";

type HashVisitor = { partnerKey: string };

type HashCard = {
  odooCardId: string;
  partnerKey: string;
  cardNumber: string;
  holderName: string | null;
  status: string;
  validFrom: string | null;
  validTo: string | null;
};

type HashDraft = {
  snapshot: unknown;
  visitors: readonly HashVisitor[];
  cards: readonly HashCard[];
};

export const ODOO_FIELD_LIMITS = {
  reference: 100,
  company: 255,
  host: 255,
  name: 100,
  email: 320,
  phone: 30,
  cardNumber: 100,
  status: 50,
} as const;

export function clipText(value: string | null, max: number): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.length <= max ? trimmed : trimmed.slice(0, max);
}

type PartnerIdentity = {
  email: string | null;
  phone: string | null;
  firstName: string;
  lastName: string;
  company: string | null;
  disambiguator?: number;
};

/** Stable partner key when Odoo supplies visitors[].id (API v2.0). */
export function odooVisitorPartnerKey(odooVisitorId: string): string {
  return `odoo:${odooVisitorId.trim()}`;
}

/**
 * Stable person key when Odoo does not supply a visitor id.
 * Email wins, then phone digits, then name and company.
 */
export function visitorPartnerKey(identity: PartnerIdentity): string {
  const email = identity.email?.trim().toLowerCase() || null;
  const phone = identity.phone?.replace(/\D/g, "") || null;
  const base = email
    ? `email\n${email}`
    : phone
      ? `phone\n${phone}`
      : `name\n${identity.firstName.trim().toLowerCase()}|${identity.lastName.trim().toLowerCase()}|${(identity.company ?? "").trim().toLowerCase()}`;
  const material =
    identity.disambiguator && identity.disambiguator > 1
      ? `${base}\n#${identity.disambiguator}`
      : base;
  return `rc:${createHash("sha256").update(material).digest("hex")}`;
}

type PartnerIdentityWithOdooId = PartnerIdentity & {
  odooVisitorId?: string | null;
};

export function assignPartnerKeys<T extends PartnerIdentityWithOdooId>(
  visitors: readonly T[],
): Array<T & { partnerKey: string }> {
  const seen = new Map<string, number>();
  return visitors.map((visitor) => {
    if (visitor.odooVisitorId?.trim()) {
      const partnerKey = odooVisitorPartnerKey(visitor.odooVisitorId);
      const count = seen.get(partnerKey) ?? 0;
      seen.set(partnerKey, count + 1);
      return { ...visitor, partnerKey };
    }
    const base = visitorPartnerKey(visitor);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    const partnerKey =
      count === 0
        ? base
        : visitorPartnerKey({ ...visitor, disambiguator: count + 1 });
    return { ...visitor, partnerKey };
  });
}

export function accessCardKey(cardNumber: string): string {
  const number = cardNumber.trim();
  const prefixed = `card:${number}`;
  if (prefixed.length <= 128) {
    return prefixed;
  }
  return `card:${createHash("sha256").update(number).digest("hex")}`;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(",")}}`;
}

/** Hash of the import draft. Skipped partner keys keep a later run from looking unchanged. */
export function hashOdooImport(
  draft: HashDraft,
  skippedPartnerKeys: readonly string[] = [],
): string {
  const body = {
    snapshot: draft.snapshot,
    partnerKeys: draft.visitors.map((visitor) => visitor.partnerKey).sort(),
    skippedPartnerKeys: [...skippedPartnerKeys].sort(),
    cards: draft.cards
      .map((card) => ({
        odooCardId: card.odooCardId,
        partnerKey: card.partnerKey,
        cardNumber: card.cardNumber,
        holderName: card.holderName,
        status: card.status,
        validFrom: card.validFrom,
        validTo: card.validTo,
      }))
      .sort((left, right) => left.odooCardId.localeCompare(right.odooCardId)),
  };
  return createHash("sha256").update(canonicalJson(body)).digest("hex");
}
