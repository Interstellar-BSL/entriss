import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { retryOutboundEvents } from "@/lib/rack-centre/odoo-outbound.service";

export const POST = withTenant(async (_request, ctx) => {
  return success(await retryOutboundEvents(ctx));
});
