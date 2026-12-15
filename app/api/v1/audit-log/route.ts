import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { listOperationalAudit } from "@/lib/rack-centre/audit-log.service";

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") ?? "1");
  const result = await listOperationalAudit(ctx, {
    dateFrom: url.searchParams.get("dateFrom"),
    dateTo: url.searchParams.get("dateTo"),
    event: url.searchParams.get("event"),
    visitor: url.searchParams.get("visitor"),
    request: url.searchParams.get("request"),
    actor: url.searchParams.get("actor"),
    status: url.searchParams.get("status"),
    module: url.searchParams.get("module"),
    q: url.searchParams.get("q"),
    page: Number.isFinite(page) ? page : 1,
  });
  return success(result);
});
