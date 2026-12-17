import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import { publishCardIssued } from "@/lib/rack-centre/odoo-outbound.service";
import {
  handOffReceptionCardIssue,
  listAssignableTestCards,
  planReceptionCardAssignment,
  planReceptionCardOdooHandoff,
  type AssignableTestCard,
  type CardInventoryRow,
} from "@/lib/rack-centre/reception-card-assignment";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { hasPermission, type TenantContext } from "@/lib/tenant/tenant-context";

export function canAssignReceptionCard(ctx: TenantContext) {
  return (
    hasPermission(ctx, PERMISSIONS.VISIT_CHECK_IN) ||
    hasPermission(ctx, PERMISSIONS.INTEGRATION_SYNC)
  );
}

function inventoryStatus(status: string): CardInventoryRow["status"] | null {
  if (status === "ACTIVE" || status === "INACTIVE" || status === "UNKNOWN") {
    return status;
  }
  return null;
}

async function loadInventory(organizationId: string): Promise<CardInventoryRow[]> {
  const rows = await prisma.accessCard.findMany({
    where: { organizationId },
    select: { cardNumber: true, status: true, visitorId: true },
  });
  return rows.flatMap((row) => {
    const status = inventoryStatus(row.status);
    return status ? [{ cardNumber: row.cardNumber, status, visitorId: row.visitorId }] : [];
  });
}

export async function listReceptionTestCards(ctx: TenantContext): Promise<AssignableTestCard[]> {
  if (!canAssignReceptionCard(ctx)) {
    return [];
  }
  return listAssignableTestCards(await loadInventory(ctx.organizationId));
}

export async function assignReceptionTestCard(
  ctx: TenantContext,
  visitId: string,
  cardNumber: string,
): Promise<{ ok: boolean; message: string }> {
  if (!canAssignReceptionCard(ctx)) {
    return { ok: false, message: "You do not have permission to assign a test card." };
  }
  if (!visitId || visitId.length > 64) {
    return { ok: false, message: "Visit was not found in this workspace." };
  }

  const visit = await prisma.visit.findFirst({
    where: { id: visitId, organizationId: ctx.organizationId },
    select: {
      id: true,
      visitorId: true,
      status: true,
      checkedInAt: true,
      checkedOutAt: true,
      organizationId: true,
      visitor: { select: { firstName: true, lastName: true } },
      odooAccessRequest: { select: { id: true, sourceStatus: true } },
      odooRequestVisitor: { select: { odooVisitorId: true } },
    },
  });
  const request = visit?.odooAccessRequest ?? null;
  const cards = await loadInventory(ctx.organizationId);
  const plan = planReceptionCardAssignment({
    sameOrganization: Boolean(visit),
    checkedIn: visit?.status === "CHECKED_IN" && visit.checkedInAt !== null && visit.checkedOutAt === null,
    requestApproved: (request?.sourceStatus ?? "").trim().toLowerCase() === "approved",
    visitorId: visit?.visitorId ?? "",
    cardNumber,
    cards,
  });
  if (!plan.ok || !visit || !request) {
    return { ok: false, message: plan.ok ? "Visit was not found in this workspace." : plan.message };
  }

  const clash = await prisma.accessCard.findFirst({
    where: {
      organizationId: ctx.organizationId,
      cardNumber: plan.cardNumber,
      status: "ACTIVE",
      visitorId: { not: visit.visitorId },
    },
    select: { id: true },
  });
  if (clash) {
    return { ok: false, message: "That card is already assigned to another visitor." };
  }

  const existing = await prisma.accessCard.findUnique({
    where: {
      organizationId_odooCardId: {
        organizationId: ctx.organizationId,
        odooCardId: plan.odooCardId,
      },
    },
    select: { id: true, status: true, visitorId: true },
  });
  if (existing?.status === "ACTIVE" && existing.visitorId !== visit.visitorId) {
    return {
      ok: false,
      message: "That card is already assigned to another visitor.",
    };
  }

  const data = {
    visitorId: visit.visitorId,
    accessRequestId: request.id,
    cardNumber: plan.cardNumber,
    status: "ACTIVE" as const,
    sourceUpdatedAt: new Date(),
  };
  if (existing) {
    await prisma.accessCard.update({ where: { id: existing.id }, data });
  } else {
    await prisma.accessCard.create({
      data: {
        organizationId: ctx.organizationId,
        odooCardId: plan.odooCardId,
        ...data,
      },
    });
  }

  try {
    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "access_card.assigned",
      resourceType: "visit",
      resourceId: visit.id,
      metadata: {
        visitorId: visit.visitorId,
        accessRequestId: request.id,
        cardNumber: plan.cardNumber,
        source: "reception-test-card",
      },
    });
  } catch {
    // The card row is already stored. Audit failure does not undo a recorded assignment.
  }

  const holderName = `${visit.visitor.firstName} ${visit.visitor.lastName}`.trim();
  const handoff = planReceptionCardOdooHandoff({
    actorOrganizationId: ctx.organizationId,
    visitOrganizationId: visit.organizationId,
    visitId: visit.id,
    visitorId: visit.visitorId,
    cardNumber: plan.cardNumber,
    holderName,
    odooVisitorId: visit.odooRequestVisitor?.odooVisitorId ?? null,
  });
  if (handoff.enqueueCardIssued) {
    await handOffReceptionCardIssue(() =>
      publishCardIssued(ctx, {
        visitId: handoff.visitId,
        cardNumber: handoff.cardNumber,
        holderName: handoff.holderName,
      }),
    );
  }

  return { ok: true, message: `Card ${plan.cardNumber} is assigned. Physical access was not changed.` };
}
