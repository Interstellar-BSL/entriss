import type { NormalizedOdooAccessRequest } from "@/lib/integrations/odoo/odoo-mapper";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission } from "@/lib/tenant/tenant-context";
import type { TenantContext } from "@/lib/tenant/tenant-context";

import { assertRackCentreEnabled } from "./access-request.service";
import { ServiceError } from "./errors";

/**
 * Upserts one approved Odoo access request, its visitors, cards, and visit link.
 * TODO: match branch and host, reuse Visitor by odooPartnerId, and skip unchanged content hashes.
 */
export async function importOdooAccessRequest(
  ctx: TenantContext,
  record: NormalizedOdooAccessRequest,
): Promise<never> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);
  void record;

  throw new ServiceError(
    "NOT_IMPLEMENTED",
    "Odoo access request import is not implemented yet",
  );
}
