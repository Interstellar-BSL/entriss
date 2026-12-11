import type { AccessCardStatus } from "@prisma/client";

import type { OdooImportIssue } from "./odoo-dto";
import { hashOdooImport } from "./odoo-identity";
import type {
  MappedAccessCard,
  MappedOdooRequestVisitor,
  NormalizedOdooAccessRequest,
} from "./odoo-mapper";

export type OdooImportOutcome = "created" | "updated" | "unchanged" | "rejected";

export type OdooImportResult = {
  outcome: OdooImportOutcome;
  accessRequestId: string | null;
  odooId: string | null;
  reference: string | null;
  visitorsCreated: number;
  visitorsMatched: number;
  visitorsUpdated: number;
  visitorsSkipped: number;
  cardsCreated: number;
  cardsUpdated: number;
  cardsUnchanged: number;
  issues: OdooImportIssue[];
};

export type OdooStoredRequest = {
  id: string;
  organizationId: string;
  odooId: string;
  reference: string | null;
  companyName: string | null;
  hostLabel: string | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  sourceStatus: string | null;
  sourceUpdatedAt: Date | null;
  contentHash: string | null;
  lastSyncRunId: string | null;
  rawSnapshot: unknown;
};

export type OdooVisitorWrite = {
  odooPartnerId: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
};

export type OdooStoredVisitor = Omit<OdooVisitorWrite, "odooPartnerId"> & {
  id: string;
  organizationId: string;
  odooPartnerId: string | null;
};

export type OdooStoredLink = {
  id: string;
  organizationId: string;
  accessRequestId: string;
  visitorId: string;
  odooPartnerId: string;
  contentHash: string | null;
  sourceUpdatedAt: Date | null;
  windowStart: Date | null;
  windowEnd: Date | null;
};

export type OdooStoredCard = {
  id: string;
  organizationId: string;
  odooCardId: string;
  visitorId: string;
  accessRequestId: string | null;
  cardNumber: string;
  status: AccessCardStatus;
  validFrom: Date | null;
  validTo: Date | null;
  contentHash: string | null;
  sourceUpdatedAt: Date | null;
};

export type OdooRequestWrite = {
  organizationId: string;
  odooId: string;
  reference: string | null;
  companyName: string | null;
  hostLabel: string | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  sourceStatus: string | null;
  sourceUpdatedAt: Date | null;
  contentHash: string;
  lastSyncRunId: string | null;
  rawSnapshot: unknown;
};

export interface OdooImportRepository {
  findRequestByOdooId(
    organizationId: string,
    odooId: string,
  ): Promise<OdooStoredRequest | null>;
  findRequestByReference(
    organizationId: string,
    reference: string,
  ): Promise<OdooStoredRequest | null>;
  createRequest(data: OdooRequestWrite): Promise<OdooStoredRequest>;
  updateRequest(id: string, data: OdooRequestWrite): Promise<OdooStoredRequest>;
  findVisitorByPartnerKey(
    organizationId: string,
    odooPartnerId: string,
  ): Promise<OdooStoredVisitor | null>;
  findActiveVisitorsByEmail(
    organizationId: string,
    email: string,
  ): Promise<OdooStoredVisitor[]>;
  createVisitor(
    organizationId: string,
    data: OdooVisitorWrite,
  ): Promise<OdooStoredVisitor>;
  updateVisitor(id: string, data: OdooVisitorWrite): Promise<OdooStoredVisitor>;
  listLinks(organizationId: string, accessRequestId: string): Promise<OdooStoredLink[]>;
  createLink(data: Omit<OdooStoredLink, "id">): Promise<OdooStoredLink>;
  updateLink(
    id: string,
    data: Partial<
      Pick<
        OdooStoredLink,
        "visitorId" | "contentHash" | "sourceUpdatedAt" | "windowStart" | "windowEnd"
      >
    >,
  ): Promise<OdooStoredLink>;
  listCards(organizationId: string, accessRequestId: string): Promise<OdooStoredCard[]>;
  findCard(organizationId: string, odooCardId: string): Promise<OdooStoredCard | null>;
  createCard(data: Omit<OdooStoredCard, "id">): Promise<OdooStoredCard>;
  updateCard(
    id: string,
    data: Partial<
      Omit<OdooStoredCard, "id" | "organizationId" | "odooCardId">
    >,
  ): Promise<OdooStoredCard>;
}

function emptyResult(
  draft: NormalizedOdooAccessRequest | null,
  outcome: OdooImportOutcome,
  issues: OdooImportIssue[],
): OdooImportResult {
  return {
    outcome,
    accessRequestId: null,
    odooId: draft?.request.odooId ?? null,
    reference: draft?.request.reference ?? null,
    visitorsCreated: 0,
    visitorsMatched: 0,
    visitorsUpdated: 0,
    visitorsSkipped: 0,
    cardsCreated: 0,
    cardsUpdated: 0,
    cardsUnchanged: 0,
    issues,
  };
}

function toDate(value: string | null): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function visitorChanged(existing: OdooStoredVisitor, next: OdooVisitorWrite): boolean {
  return (
    existing.firstName !== next.firstName ||
    existing.lastName !== next.lastName ||
    existing.email !== next.email ||
    existing.phone !== next.phone ||
    existing.company !== next.company ||
    existing.odooPartnerId !== next.odooPartnerId
  );
}

function cardChanged(existing: OdooStoredCard, next: Omit<OdooStoredCard, "id">): boolean {
  return (
    existing.visitorId !== next.visitorId ||
    existing.accessRequestId !== next.accessRequestId ||
    existing.cardNumber !== next.cardNumber ||
    existing.status !== next.status ||
    existing.contentHash !== next.contentHash ||
    existing.validFrom?.getTime() !== next.validFrom?.getTime() ||
    existing.validTo?.getTime() !== next.validTo?.getTime()
  );
}

function requestWrite(
  organizationId: string,
  draft: NormalizedOdooAccessRequest,
  contentHash: string,
  syncRunId: string | null,
  reference: string | null,
): OdooRequestWrite {
  return {
    organizationId,
    odooId: draft.request.odooId,
    reference,
    companyName: draft.request.companyName,
    hostLabel: draft.request.hostLabel,
    windowStart: toDate(draft.request.windowStart),
    windowEnd: toDate(draft.request.windowEnd),
    sourceStatus: draft.request.sourceStatus,
    sourceUpdatedAt: toDate(draft.request.sourceUpdatedAt),
    contentHash,
    lastSyncRunId: syncRunId,
    rawSnapshot: draft.snapshot,
  };
}

async function saveVisitor(
  repo: OdooImportRepository,
  organizationId: string,
  visitor: MappedOdooRequestVisitor,
  issues: OdooImportIssue[],
): Promise<{ visitor: OdooStoredVisitor; created: boolean; updated: boolean } | null> {
  const write: OdooVisitorWrite = {
    odooPartnerId: visitor.partnerKey,
    firstName: visitor.firstName,
    lastName: visitor.lastName,
    email: visitor.email,
    phone: visitor.phone,
    company: visitor.company,
  };

  const byKey = await repo.findVisitorByPartnerKey(organizationId, visitor.partnerKey);
  if (byKey) {
    if (!visitorChanged(byKey, { ...write, odooPartnerId: byKey.odooPartnerId ?? write.odooPartnerId })) {
      return { visitor: byKey, created: false, updated: false };
    }
    const nextKey = byKey.odooPartnerId ?? write.odooPartnerId;
    const updated = await repo.updateVisitor(byKey.id, { ...write, odooPartnerId: nextKey });
    return { visitor: updated, created: false, updated: true };
  }

  if (visitor.email) {
    const matches = await repo.findActiveVisitorsByEmail(organizationId, visitor.email);
    if (matches.length > 1) {
      issues.push({
        severity: "warning",
        code: "visitor_ambiguous",
        path: "visitors",
        message: `More than one active visitor uses ${visitor.email}`,
      });
      return null;
    }
    if (matches.length === 1) {
      const match = matches[0];
      const next: OdooVisitorWrite = {
        ...write,
        odooPartnerId: match.odooPartnerId ?? write.odooPartnerId,
      };
      if (!visitorChanged(match, next)) {
        return { visitor: match, created: false, updated: false };
      }
      const updated = await repo.updateVisitor(match.id, next);
      return { visitor: updated, created: false, updated: true };
    }
  }

  const created = await repo.createVisitor(organizationId, write);
  return { visitor: created, created: true, updated: false };
}

/**
 * Upserts one approved request, its visitors, and its cards.
 * The caller owns the transaction. People and cards that leave a later payload are kept.
 * Visit rows are not created here.
 */
export async function applyOdooImport(
  repo: OdooImportRepository,
  input: {
    organizationId: string;
    draft: NormalizedOdooAccessRequest;
    syncRunId?: string | null;
  },
): Promise<OdooImportResult> {
  const { organizationId, draft } = input;
  const syncRunId = input.syncRunId ?? null;
  const issues: OdooImportIssue[] = [];

  const byId = await repo.findRequestByOdooId(organizationId, draft.request.odooId);
  const byReference = draft.request.reference
    ? await repo.findRequestByReference(organizationId, draft.request.reference)
    : null;

  let existing = byId;
  let reference = draft.request.reference;
  if (byId && byReference && byId.id !== byReference.id) {
    reference = byId.reference;
    issues.push({
      severity: "warning",
      code: "duplicate_reference",
      path: "reference",
      message: `Reference ${draft.request.reference} is already stored on another request`,
    });
  } else if (!byId && byReference) {
    existing = byReference;
  }

  const unchangedHash = hashOdooImport(draft);
  if (existing?.contentHash === unchangedHash) {
    if (syncRunId && existing.lastSyncRunId !== syncRunId) {
      await repo.updateRequest(
        existing.id,
        requestWrite(organizationId, draft, unchangedHash, syncRunId, reference),
      );
    }
    const result = emptyResult(draft, "unchanged", issues);
    result.accessRequestId = existing.id;
    return result;
  }

  const savedVisitors: Array<{
    mapped: MappedOdooRequestVisitor;
    stored: OdooStoredVisitor;
    created: boolean;
    updated: boolean;
  }> = [];
  const skippedKeys: string[] = [];

  for (const visitor of draft.visitors) {
    const saved = await saveVisitor(repo, organizationId, visitor, issues);
    if (!saved) {
      skippedKeys.push(visitor.partnerKey);
      continue;
    }
    savedVisitors.push({
      mapped: visitor,
      stored: saved.visitor,
      created: saved.created,
      updated: saved.updated,
    });
  }

  const contentHash = hashOdooImport(draft, skippedKeys);
  const write = requestWrite(organizationId, draft, contentHash, syncRunId, reference);
  const request = existing
    ? await repo.updateRequest(existing.id, write)
    : await repo.createRequest(write);

  const partnerToVisitor = new Map(
    savedVisitors.map((entry) => [entry.mapped.partnerKey, entry.stored.id]),
  );
  const links = existing ? await repo.listLinks(organizationId, request.id) : [];
  const linksByKey = new Map(links.map((link) => [link.odooPartnerId, link]));

  for (const entry of savedVisitors) {
    const linkHash = hashOdooImport({
      snapshot: entry.mapped,
      visitors: [entry.mapped],
      cards: [],
    });
    const current = linksByKey.get(entry.mapped.partnerKey);
    const sourceUpdatedAt = toDate(entry.mapped.sourceUpdatedAt);
    const windowStart = write.windowStart;
    const windowEnd = write.windowEnd;
    if (!current) {
      await repo.createLink({
        organizationId,
        accessRequestId: request.id,
        visitorId: entry.stored.id,
        odooPartnerId: entry.mapped.partnerKey,
        contentHash: linkHash,
        sourceUpdatedAt,
        windowStart,
        windowEnd,
      });
      continue;
    }
    if (
      current.visitorId !== entry.stored.id ||
      current.contentHash !== linkHash ||
      current.sourceUpdatedAt?.getTime() !== sourceUpdatedAt?.getTime() ||
      current.windowStart?.getTime() !== windowStart?.getTime() ||
      current.windowEnd?.getTime() !== windowEnd?.getTime()
    ) {
      await repo.updateLink(current.id, {
        visitorId: entry.stored.id,
        contentHash: linkHash,
        sourceUpdatedAt,
        windowStart,
        windowEnd,
      });
    }
  }

  const incomingKeys = new Set(draft.visitors.map((visitor) => visitor.partnerKey));
  for (const link of links) {
    if (!incomingKeys.has(link.odooPartnerId)) {
      issues.push({
        severity: "warning",
        code: "visitor_absent",
        path: "visitors",
        message: `Visitor ${link.odooPartnerId} is no longer on the request and was kept`,
      });
    }
  }

  let cardsCreated = 0;
  let cardsUpdated = 0;
  let cardsUnchanged = 0;
  const incomingCardIds = new Set<string>();
  const storedCards = existing ? await repo.listCards(organizationId, request.id) : [];

  for (const card of draft.cards) {
    incomingCardIds.add(card.odooCardId);
    const visitorId = partnerToVisitor.get(card.partnerKey);
    if (!visitorId) {
      continue;
    }
    const next = cardWrite(organizationId, request.id, visitorId, card);
    const current = await repo.findCard(organizationId, card.odooCardId);
    if (!current) {
      await repo.createCard(next);
      cardsCreated += 1;
      continue;
    }
    if (!cardChanged(current, next)) {
      cardsUnchanged += 1;
      continue;
    }
    await repo.updateCard(current.id, next);
    cardsUpdated += 1;
  }

  for (const card of storedCards) {
    if (!incomingCardIds.has(card.odooCardId)) {
      issues.push({
        severity: "warning",
        code: "card_absent",
        path: "access_card",
        message: `Card ${card.cardNumber} is no longer on the request and was kept`,
      });
    }
  }

  return {
    outcome: existing ? "updated" : "created",
    accessRequestId: request.id,
    odooId: request.odooId,
    reference: request.reference,
    visitorsCreated: savedVisitors.filter((entry) => entry.created).length,
    visitorsMatched: savedVisitors.filter((entry) => !entry.created && !entry.updated).length,
    visitorsUpdated: savedVisitors.filter((entry) => entry.updated).length,
    visitorsSkipped: skippedKeys.length,
    cardsCreated,
    cardsUpdated,
    cardsUnchanged,
    issues,
  };
}

function cardWrite(
  organizationId: string,
  accessRequestId: string,
  visitorId: string,
  card: MappedAccessCard,
): Omit<OdooStoredCard, "id"> {
  return {
    organizationId,
    odooCardId: card.odooCardId,
    visitorId,
    accessRequestId,
    cardNumber: card.cardNumber,
    status: card.status,
    validFrom: toDate(card.validFrom),
    validTo: toDate(card.validTo),
    contentHash: hashOdooImport({
      snapshot: card,
      visitors: [],
      cards: [card],
    }),
    sourceUpdatedAt: toDate(card.sourceUpdatedAt),
  };
}
