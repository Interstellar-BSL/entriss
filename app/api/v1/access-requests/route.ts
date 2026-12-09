import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { listAccessRequests } from "@/lib/services/access-request.service";

export const GET = withTenant(async (_request, ctx) => {
  const result = await listAccessRequests(ctx);
  return success(result);
});
