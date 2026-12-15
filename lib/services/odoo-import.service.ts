import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db/client";
import {
  dryRunOdooImport,
  type NormalizedOdooAccessRequest,
  type OdooDryRunResult,
} from "@/lib/integrations/odoo/odoo-mapper";
import {
  applyOdooImport,
  type OdooImportRepository,
  type OdooImportResult,
  type OdooStoredCard,
  type OdooStoredRequest,
  type OdooStoredVisitor,
} from "@/lib/integrations/odoo/odoo-persist";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission } from "@/lib/tenant/tenant-context";
import type { TenantContext } from "@/lib/tenant/tenant-context";

import { assertRackCentreEnabled } from "./access-request.service";

export type { OdooDryRunResult, OdooImportResult };

function rejectedResult(
  issues: OdooImportResult["issues"],
  odooId: string | null = null,
  reference: string | null = null,
): OdooImportResult {
  return {
    outcome: "rejected",
    accessRequestId: null,
    odooId,
    reference,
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

function toRequest(row: {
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
  rawSnapshot: Prisma.JsonValue;
}): OdooStoredRequest {
  return { ...row, rawSnapshot: row.rawSnapshot };
}

function toVisitor(row: {
  id: string;
  organizationId: string;
  odooPartnerId: string | null;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
}): OdooStoredVisitor {
  return {
    id: row.id,
    organizationId: row.organizationId,
    odooPartnerId: row.odooPartnerId,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    phone: row.phone,
    company: row.company,
  };
}

function requestData(data: {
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
}) {
  return {
    odooId: data.odooId,
    reference: data.reference ?? null,
    companyName: data.companyName ?? null,
    hostLabel: data.hostLabel ?? null,
    windowStart: data.windowStart ?? null,
    windowEnd: data.windowEnd ?? null,
    sourceStatus: data.sourceStatus ?? null,
    sourceUpdatedAt: data.sourceUpdatedAt ?? null,
    contentHash: data.contentHash,
    lastSyncRunId: data.lastSyncRunId ?? null,
    rawSnapshot: (data.rawSnapshot ?? {}) as Prisma.InputJsonValue,
  };
}

export function createPrismaOdooImportRepository(
  tx: Prisma.TransactionClient,
): OdooImportRepository {
  return {
    async findRequestByOdooId(organizationId, odooId) {
      const row = await tx.odooAccessRequest.findUnique({
        where: { organizationId_odooId: { organizationId, odooId } },
      });
      return row ? toRequest(row) : null;
    },
    async findRequestByReference(organizationId, reference) {
      const row = await tx.odooAccessRequest.findFirst({
        where: { organizationId, reference },
        orderBy: { updatedAt: "desc" },
      });
      return row ? toRequest(row) : null;
    },
    async createRequest(data) {
      const row = await tx.odooAccessRequest.create({
        data: { organizationId: data.organizationId, ...requestData(data) },
      });
      return toRequest(row);
    },
    async updateRequest(id, data) {
      const row = await tx.odooAccessRequest.update({
        where: { id },
        data: requestData(data),
      });
      return toRequest(row);
    },
    async findVisitorByPartnerKey(organizationId, odooPartnerId) {
      const row = await tx.visitor.findUnique({
        where: { organizationId_odooPartnerId: { organizationId, odooPartnerId } },
      });
      return row ? toVisitor(row) : null;
    },
    async findActiveVisitorsByEmail(organizationId, email) {
      const rows = await tx.visitor.findMany({
        where: {
          organizationId,
          deletedAt: null,
          isActive: true,
          email: { equals: email, mode: "insensitive" },
        },
        take: 2,
      });
      return rows.map(toVisitor);
    },
    async createVisitor(organizationId, data) {
      const row = await tx.visitor.create({
        data: {
          organizationId,
          odooPartnerId: data.odooPartnerId,
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phone: data.phone,
          company: data.company,
        },
      });
      return toVisitor(row);
    },
    async updateVisitor(id, data) {
      const row = await tx.visitor.update({
        where: { id },
        data: {
          odooPartnerId: data.odooPartnerId,
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phone: data.phone,
          company: data.company,
        },
      });
      return toVisitor(row);
    },
    async listLinks(organizationId, accessRequestId) {
      return tx.odooRequestVisitor.findMany({
        where: { organizationId, accessRequestId },
      });
    },
    async findLinkByOdooVisitorId(organizationId, odooVisitorId) {
      return tx.odooRequestVisitor.findFirst({
        where: { organizationId, odooVisitorId },
      });
    },
    async findLinkByExternalRef(organizationId, accessRequestId, externalRef) {
      return tx.odooRequestVisitor.findFirst({
        where: { organizationId, accessRequestId, externalRef },
      });
    },
    async createLink(data) {
      return tx.odooRequestVisitor.create({
        data: {
          organizationId: data.organizationId,
          accessRequestId: data.accessRequestId,
          visitorId: data.visitorId,
          odooPartnerId: data.odooPartnerId,
          odooVisitorId: data.odooVisitorId ?? null,
          externalRef: data.externalRef ?? null,
          contentHash: data.contentHash ?? null,
          sourceUpdatedAt: data.sourceUpdatedAt ?? null,
          windowStart: data.windowStart ?? null,
          windowEnd: data.windowEnd ?? null,
          addedLocally: data.addedLocally ?? false,
        },
      });
    },
    async updateLink(id, data) {
      return tx.odooRequestVisitor.update({ where: { id }, data });
    },
    async listCards(organizationId, accessRequestId) {
      const rows = await tx.accessCard.findMany({
        where: { organizationId, accessRequestId },
      });
      return rows.map(toCard);
    },
    async findCard(organizationId, odooCardId) {
      const row = await tx.accessCard.findUnique({
        where: { organizationId_odooCardId: { organizationId, odooCardId } },
      });
      return row ? toCard(row) : null;
    },
    async createCard(data) {
      const row = await tx.accessCard.create({ data });
      return toCard(row);
    },
    async updateCard(id, data) {
      const row = await tx.accessCard.update({ where: { id }, data });
      return toCard(row);
    },
  };
}

function toCard(row: {
  id: string;
  organizationId: string;
  odooCardId: string;
  visitorId: string;
  accessRequestId: string | null;
  cardNumber: string;
  status: OdooStoredCard["status"];
  validFrom: Date | null;
  validTo: Date | null;
  contentHash: string | null;
  sourceUpdatedAt: Date | null;
}): OdooStoredCard {
  return row;
}

/** Transforms one Odoo payload into the import structure. Does not write. */
export function previewOdooImport(payload: unknown): OdooDryRunResult {
  return dryRunOdooImport(payload);
}

async function guard(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);
}

/**
 * Upserts one mapped access request, its visitors, and its cards in one transaction.
 * Does not create visits and does not call Odoo.
 */
export async function importOdooAccessRequest(
  ctx: TenantContext,
  draft: NormalizedOdooAccessRequest,
  options?: { syncRunId?: string | null },
): Promise<OdooImportResult> {
  await guard(ctx);
  return prisma.$transaction(
    (tx) =>
      applyOdooImport(createPrismaOdooImportRepository(tx), {
        organizationId: ctx.organizationId,
        draft,
        syncRunId: options?.syncRunId ?? null,
      }),
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}

/** Validates, maps, and upserts one raw Rack Centre payload. */
export async function importOdooPayload(
  ctx: TenantContext,
  payload: unknown,
  options?: { syncRunId?: string | null },
): Promise<OdooImportResult> {
  const dry = dryRunOdooImport(payload);
  if (!dry.draft) {
    await guard(ctx);
    return rejectedResult(dry.issues);
  }
  const result = await importOdooAccessRequest(ctx, dry.draft, options);
  return { ...result, issues: [...dry.issues, ...result.issues] };
}
