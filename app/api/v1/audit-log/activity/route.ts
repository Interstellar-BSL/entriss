import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { auditActivityReport } from "@/lib/rack-centre/audit-log.service";

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const result = await auditActivityReport(ctx, {
    dateFrom: url.searchParams.get("dateFrom"),
    dateTo: url.searchParams.get("dateTo"),
  });
  return success(result);
});
