import { z } from "zod";

import { prisma } from "@/lib/db/client";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { AccessRequestNotFoundError, ServiceError, VisitorIdentityConflictError } from "@/lib/services/errors";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

const emailSchema = z.email("Enter a valid email address.").transform((value) => value.trim().toLowerCase());

/**
 * Fills a missing Rack Centre visitor email. An address already stored on this
 * profile, or on another visitor in the organization, is not overwritten.
 * The Odoo request snapshot is left unchanged.
 */
export async function saveRequestVisitorEmail(
  ctx: TenantContext,
  requestId: string,
  requestVisitorId: string,
  rawEmail: string,
) {
  requirePermission(ctx, PERMISSIONS.ACCESS_REQUEST_READ);
  requirePermission(ctx, PERMISSIONS.VISITOR_CREATE);
  const enabled = await isRackCentrePocEnabled(ctx.organizationId);
  if (!enabled) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }

  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) {
    throw new ServiceError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Enter a valid email address.");
  }
  const email = parsed.data;

  const link = await prisma.odooRequestVisitor.findFirst({
    where: {
      id: requestVisitorId,
      accessRequestId: requestId,
      organizationId: ctx.organizationId,
    },
    select: {
      visitorId: true,
      visitor: { select: { id: true, email: true } },
    },
  });
  if (!link) {
    throw new AccessRequestNotFoundError(requestId);
  }

  const current = link.visitor.email?.trim().toLowerCase() ?? "";
  if (current && current !== email) {
    throw new ServiceError(
      "VISITOR_EMAIL_PROTECTED",
      "This visitor already has an email address. It was not changed.",
    );
  }
  if (current === email) {
    return { email: current, unchanged: true };
  }

  const other = await prisma.visitor.findFirst({
    where: {
      organizationId: ctx.organizationId,
      email,
      deletedAt: null,
      NOT: { id: link.visitorId },
    },
  });
  if (other) {
    throw new VisitorIdentityConflictError(other);
  }

  await prisma.visitor.update({
    where: { id: link.visitorId, organizationId: ctx.organizationId },
    data: { email },
  });
  return { email, unchanged: false };
}
