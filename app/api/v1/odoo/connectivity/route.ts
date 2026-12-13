import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import {
  getOdooConnectivity,
  probeOdooConnectivity,
  getOdooConnectivityView,
} from "@/lib/rack-centre/odoo-connectivity.service";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission } from "@/lib/tenant/tenant-context";

export const GET = withTenant(async (_request, ctx) => {
  return success(await getOdooConnectivity(ctx));
});

export const POST = withTenant(async (_request, ctx) => {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await probeOdooConnectivity(ctx.organizationId);
  return success(await getOdooConnectivityView(ctx.organizationId));
});
