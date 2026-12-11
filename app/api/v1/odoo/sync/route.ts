import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { syncOdooAccessRequests } from "@/lib/services/odoo-sync.service";

/** One manual pull of approved Odoo access requests. Does not schedule another pull. */
export const POST = withTenant(async (_request, ctx) => {
  const result = await syncOdooAccessRequests(ctx);
  return success(result);
});
