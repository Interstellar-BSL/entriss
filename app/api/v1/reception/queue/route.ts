import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { listReceptionQueue } from "@/lib/rack-centre/reception-queue.service";
import { parseReceptionQueueQuery } from "@/lib/validations/api";

export const GET = withTenant(async (request, ctx) => {
  const query = parseReceptionQueueQuery(new URL(request.url));
  return success(await listReceptionQueue(ctx, query));
});
