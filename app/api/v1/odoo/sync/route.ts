import { withTenant } from "@/lib/api/with-tenant";
import { syncOdooAccessRequests } from "@/lib/services/odoo-sync.service";

export const POST = withTenant(async (_request, ctx) => {
  // Polling stays unimplemented. Persistence of an already fetched payload is recordOdooImportRun.
  return syncOdooAccessRequests(ctx);
});
