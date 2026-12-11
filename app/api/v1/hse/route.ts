import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { listHseRecords } from "@/lib/rack-centre/hse.service";

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const result = await listHseRecords(ctx, {
    visitor: url.searchParams.get("visitor") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    dateFrom: url.searchParams.get("dateFrom") ?? undefined,
    dateTo: url.searchParams.get("dateTo") ?? undefined,
    visitorId: url.searchParams.get("visitorId") ?? undefined,
  });
  return success(result);
});
