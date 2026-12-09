import { prisma } from "@/lib/db/client";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { FEATURE_FLAGS } from "@/lib/settings/feature-flags";
import { isFeatureEnabledForOrg } from "@/lib/settings/resolver";
import { requirePermission } from "@/lib/tenant/tenant-context";
import type { TenantContext } from "@/lib/tenant/tenant-context";

import { AccessRequestNotFoundError, ServiceError } from "./errors";

export async function assertRackCentreEnabled(ctx: TenantContext) {
  const enabled = await isFeatureEnabledForOrg(
    ctx.organizationId,
    FEATURE_FLAGS.RACK_CENTRE_POC,
  );

  if (!enabled) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }
}

export type AccessRequestSummary = {
  id: string;
  odooId: string;
  reference: string | null;
  companyName: string | null;
  hostLabel: string | null;
  locationCode: string | null;
  sourceStatus: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  visitorCount: number;
  updatedAt: string;
};

export type AccessRequestVisitorSummary = {
  id: string;
  visitorId: string;
  odooPartnerId: string;
  name: string;
  email: string | null;
  visitId: string | null;
};

export type AccessCardSummary = {
  id: string;
  odooCardId: string;
  cardNumber: string;
  status: string;
  visitorId: string;
  validFrom: string | null;
  validTo: string | null;
};

export type AccessRequestDetail = AccessRequestSummary & {
  hostMemberId: string | null;
  branchId: string | null;
  sourceUpdatedAt: string | null;
  visitors: AccessRequestVisitorSummary[];
  cards: AccessCardSummary[];
};

function toIso(value: Date | null) {
  return value ? value.toISOString() : null;
}

export async function listAccessRequests(
  ctx: TenantContext,
): Promise<{ items: AccessRequestSummary[] }> {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  await assertRackCentreEnabled(ctx);

  const rows = await prisma.odooAccessRequest.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: [{ updatedAt: "desc" }],
    include: {
      _count: { select: { requestVisitors: true } },
    },
  });

  return {
    items: rows.map((row) => ({
      id: row.id,
      odooId: row.odooId,
      reference: row.reference,
      companyName: row.companyName,
      hostLabel: row.hostLabel,
      locationCode: row.locationCode,
      sourceStatus: row.sourceStatus,
      windowStart: toIso(row.windowStart),
      windowEnd: toIso(row.windowEnd),
      visitorCount: row._count.requestVisitors,
      updatedAt: row.updatedAt.toISOString(),
    })),
  };
}

export async function getAccessRequest(
  ctx: TenantContext,
  requestId: string,
): Promise<AccessRequestDetail> {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  await assertRackCentreEnabled(ctx);

  const row = await prisma.odooAccessRequest.findFirst({
    where: { id: requestId, organizationId: ctx.organizationId },
    include: {
      requestVisitors: {
        include: {
          visitor: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
        orderBy: [{ createdAt: "asc" }],
      },
      cards: { orderBy: [{ createdAt: "asc" }] },
    },
  });

  if (!row) {
    throw new AccessRequestNotFoundError(requestId);
  }

  return {
    id: row.id,
    odooId: row.odooId,
    reference: row.reference,
    companyName: row.companyName,
    hostLabel: row.hostLabel,
    hostMemberId: row.hostMemberId,
    branchId: row.branchId,
    locationCode: row.locationCode,
    sourceStatus: row.sourceStatus,
    sourceUpdatedAt: toIso(row.sourceUpdatedAt),
    windowStart: toIso(row.windowStart),
    windowEnd: toIso(row.windowEnd),
    visitorCount: row.requestVisitors.length,
    updatedAt: row.updatedAt.toISOString(),
    visitors: row.requestVisitors.map((link) => ({
      id: link.id,
      visitorId: link.visitorId,
      odooPartnerId: link.odooPartnerId,
      name: `${link.visitor.firstName} ${link.visitor.lastName}`.trim(),
      email: link.visitor.email,
      visitId: link.visitId,
    })),
    cards: row.cards.map((card) => ({
      id: card.id,
      odooCardId: card.odooCardId,
      cardNumber: card.cardNumber,
      status: card.status,
      visitorId: card.visitorId,
      validFrom: toIso(card.validFrom),
      validTo: toIso(card.validTo),
    })),
  };
}
