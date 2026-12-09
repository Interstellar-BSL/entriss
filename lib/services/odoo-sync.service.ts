import { prisma } from "@/lib/db/client";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission } from "@/lib/tenant/tenant-context";
import type { TenantContext } from "@/lib/tenant/tenant-context";

import { assertRackCentreEnabled } from "./access-request.service";
import { ServiceError } from "./errors";

export type OdooSyncRunSummary = {
  id: string;
  trigger: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  requestsSeen: number;
  requestsCreated: number;
  requestsUpdated: number;
  requestsUnchanged: number;
  errorSummary: string | null;
};

/**
 * Polls Odoo and imports approved access requests for the active organization.
 * TODO: open an OdooSyncRun, call listApprovedAccessRequests, map and import each
 * record, then close the run. Do not call Odoo from this skeleton.
 */
export async function syncOdooAccessRequests(
  ctx: TenantContext,
): Promise<never> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);

  throw new ServiceError(
    "NOT_IMPLEMENTED",
    "Odoo synchronization is not implemented yet",
  );
}

export async function listOdooSyncRuns(
  ctx: TenantContext,
): Promise<{ items: OdooSyncRunSummary[] }> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertRackCentreEnabled(ctx);

  const rows = await prisma.odooSyncRun.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: [{ startedAt: "desc" }],
    take: 50,
  });

  return {
    items: rows.map((row) => ({
      id: row.id,
      trigger: row.trigger,
      status: row.status,
      startedAt: row.startedAt.toISOString(),
      finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
      requestsSeen: row.requestsSeen,
      requestsCreated: row.requestsCreated,
      requestsUpdated: row.requestsUpdated,
      requestsUnchanged: row.requestsUnchanged,
      errorSummary: row.errorSummary,
    })),
  };
}
