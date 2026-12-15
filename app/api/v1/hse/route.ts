import { success } from "@/lib/api/response";
import { withTenant } from "@/lib/api/with-tenant";
import { hseRecordsToCsv, listHseRecords } from "@/lib/rack-centre/hse.service";

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const query = {
    visitor: url.searchParams.get("visitor") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    dateFrom: url.searchParams.get("dateFrom") ?? undefined,
    dateTo: url.searchParams.get("dateTo") ?? undefined,
    visitorId: url.searchParams.get("visitorId") ?? undefined,
  };
  const result = await listHseRecords(ctx, query);
  if (url.searchParams.get("format") === "csv") {
    return new Response(hseRecordsToCsv(result.items), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="hse-inductions.csv"',
      },
    });
  }
  return success(result);
});
