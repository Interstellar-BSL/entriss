import type { AccessCardStatus } from "@prisma/client";

import type {
  OdooAccessCardDto,
  OdooAccessRequestDto,
  OdooImportIssue,
  OdooVisitorDto,
} from "./odoo-dto";
import {
  ODOO_FIELD_LIMITS,
  accessCardKey,
  assignPartnerKeys,
  clipText,
} from "./odoo-identity";
import { parseOdooAccessRequest } from "./odoo-validate";

export type MappedOdooAccessRequest = {
  odooId: string;
  reference: string | null;
  companyName: string | null;
  hostLabel: string | null;
  locationCode: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  sourceStatus: string | null;
  sourceUpdatedAt: string | null;
  description: string | null;
  purposeOfAccess: string | null;
  areasAccessed: string[];
};

export type MappedOdooRequestVisitor = {
  partnerKey: string;
  odooVisitorId: string | null;
  externalRef: string | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  designation: string | null;
  checkInStatus: string | null;
  checkedIn: string | null;
  checkedOut: string | null;
  sourceUpdatedAt: string | null;
};

export type MappedAccessCard = {
  odooCardId: string;
  partnerKey: string;
  cardNumber: string;
  holderName: string | null;
  status: AccessCardStatus;
  validFrom: string | null;
  validTo: string | null;
  sourceUpdatedAt: string | null;
};

/** Internal import structure. Persistence is a separate step. */
export type NormalizedOdooAccessRequest = {
  request: MappedOdooAccessRequest;
  visitors: MappedOdooRequestVisitor[];
  cards: MappedAccessCard[];
  snapshot: OdooAccessRequestDto;
  issues: OdooImportIssue[];
};

export type OdooDryRunResult = {
  draft: NormalizedOdooAccessRequest | null;
  issues: OdooImportIssue[];
};

export function splitVisitorName(
  name: string | null,
): { firstName: string; lastName: string } | null {
  if (!name) {
    return null;
  }
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return null;
  }
  const firstName = clipText(parts[0], ODOO_FIELD_LIMITS.name);
  const lastName = clipText(
    parts.length === 1 ? parts[0] : parts.slice(1).join(" "),
    ODOO_FIELD_LIMITS.name,
  );
  if (!firstName || !lastName) {
    return null;
  }
  return { firstName, lastName };
}

/** `issued` is active, `returned` is inactive, `none` and anything else are unknown. */
export function mapCardStatus(status: string | null): AccessCardStatus {
  if (status === "issued") {
    return "ACTIVE";
  }
  if (status === "returned") {
    return "INACTIVE";
  }
  return "UNKNOWN";
}

export function mapOdooAccessCard(
  card: OdooAccessCardDto,
  partnerKey: string,
  sourceUpdatedAt: string | null,
): MappedAccessCard | null {
  const cardNumber = clipText(card.number, ODOO_FIELD_LIMITS.cardNumber);
  if (!cardNumber) {
    return null;
  }
  return {
    odooCardId: accessCardKey(cardNumber),
    partnerKey,
    cardNumber,
    holderName: clipText(card.holderName, ODOO_FIELD_LIMITS.name),
    status: mapCardStatus(card.status),
    validFrom: card.validFrom,
    validTo: card.validUntil,
    sourceUpdatedAt: card.issuedOn ?? card.returnedOn ?? sourceUpdatedAt,
  };
}

function hostLabel(dto: OdooAccessRequestDto): string | null {
  return (
    clipText(dto.employee?.name ?? null, ODOO_FIELD_LIMITS.host) ??
    clipText(dto.requestedBy?.name ?? null, ODOO_FIELD_LIMITS.host) ??
    clipText(dto.requestedFor?.name ?? null, ODOO_FIELD_LIMITS.host)
  );
}

export function mapOdooAccessRequest(
  dto: OdooAccessRequestDto,
  issues: OdooImportIssue[] = [],
): NormalizedOdooAccessRequest {
  const sourceUpdatedAt =
    dto.updatedAt ?? dto.approvedDate ?? dto.requestDate;
  const pending = dto.visitors.flatMap((visitor, index) => {
    const name = splitVisitorName(visitor.name);
    if (!name) {
      issues.push({
        severity: "warning",
        code: "visitor_skipped",
        path: `visitors[${index}].name`,
        message: "Visitor has no name and was skipped",
      });
      return [];
    }
    const visitorUpdatedAt =
      visitor.updatedAt ?? visitor.checkedIn ?? visitor.checkedOut ?? sourceUpdatedAt;
    return [
      {
        odooVisitorId: visitor.id,
        externalRef: clipText(visitor.externalRef, 128),
        firstName: name.firstName,
        lastName: name.lastName,
        email: clipText(visitor.email, ODOO_FIELD_LIMITS.email),
        phone: clipText(visitor.phone, ODOO_FIELD_LIMITS.phone),
        company: clipText(visitor.company, ODOO_FIELD_LIMITS.company),
        designation: clipText(visitor.designation, 120),
        checkInStatus: visitor.checkInStatus,
        checkedIn: visitor.checkedIn,
        checkedOut: visitor.checkedOut,
        sourceUpdatedAt: visitorUpdatedAt,
        accessCard: visitor.accessCard,
        sourceIndex: index,
      },
    ];
  });

  const visitors = assignPartnerKeys(pending);
  const cards: MappedAccessCard[] = [];
  for (const visitor of visitors) {
    if (!visitor.accessCard) {
      continue;
    }
    const card = mapOdooAccessCard(
      visitor.accessCard,
      visitor.partnerKey,
      visitor.sourceUpdatedAt ?? sourceUpdatedAt,
    );
    if (!card) {
      issues.push({
        severity: "warning",
        code: "card_not_issued",
        path: `visitors[${visitor.sourceIndex}].access_card.number`,
        message: "No access card number was issued",
      });
      continue;
    }
    cards.push(card);
  }

  return {
    request: {
      odooId: dto.id,
      reference: clipText(dto.reference, ODOO_FIELD_LIMITS.reference),
      companyName:
        clipText(dto.organization, ODOO_FIELD_LIMITS.company) ??
        clipText(dto.client?.name ?? null, ODOO_FIELD_LIMITS.company),
      hostLabel: hostLabel(dto),
      locationCode: null,
      windowStart: dto.startDate,
      windowEnd: dto.endDate,
      sourceStatus: clipText(dto.state, ODOO_FIELD_LIMITS.status),
      sourceUpdatedAt,
      description: dto.description,
      purposeOfAccess: dto.purposeOfAccess,
      areasAccessed: dto.areasAccessed,
    },
    visitors: visitors.map((visitor) => ({
      partnerKey: visitor.partnerKey,
      odooVisitorId: visitor.odooVisitorId,
      externalRef: visitor.externalRef,
      firstName: visitor.firstName,
      lastName: visitor.lastName,
      email: visitor.email,
      phone: visitor.phone,
      company: visitor.company,
      designation: visitor.designation,
      checkInStatus: visitor.checkInStatus,
      checkedIn: visitor.checkedIn,
      checkedOut: visitor.checkedOut,
      sourceUpdatedAt: visitor.sourceUpdatedAt,
    })),
    cards,
    snapshot: dto,
    issues,
  };
}

/** Validates and maps one payload. Does not write to the database. */
export function dryRunOdooImport(payload: unknown): OdooDryRunResult {
  const parsed = parseOdooAccessRequest(payload);
  if (!parsed.dto) {
    return { draft: null, issues: parsed.issues };
  }
  const draft = mapOdooAccessRequest(parsed.dto, [...parsed.issues]);
  return { draft, issues: draft.issues };
}
