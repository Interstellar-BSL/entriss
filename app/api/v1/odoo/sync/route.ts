import { withTenant } from "@/lib/api/with-tenant";
import { syncOdooAccessRequests } from "@/lib/services/odoo-sync.service";

export const POST = withTenant(async (_request, ctx) => {
  // TODO: return the OdooSyncRun once synchronization writes rows.
  return syncOdooAccessRequests(ctx);
});
