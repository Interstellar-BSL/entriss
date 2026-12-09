import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { listOdooSyncRuns } from "@/lib/services/odoo-sync.service";

export const GET = withTenant(async (_request, ctx) => {
  const result = await listOdooSyncRuns(ctx);
  return success(result);
});
