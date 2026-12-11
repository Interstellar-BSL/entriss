import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { listAccessRequests } from "@/lib/services/access-request.service";
import { parseListAccessRequestsQuery } from "@/lib/validations/api";

export const GET = withTenant(async (request, ctx) => {
  const query = parseListAccessRequestsQuery(new URL(request.url));
  const result = await listAccessRequests(ctx, query);
  return success(result);
});
