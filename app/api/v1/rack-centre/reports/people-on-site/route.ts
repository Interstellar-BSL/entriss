import { withTenant } from "@/lib/api/with-tenant";
import { success } from "@/lib/api/response";
import {
  listPeopleOnSite,
  peopleOnSiteToCsv,
} from "@/lib/rack-centre/operational-reports.service";

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? undefined;
  const format = url.searchParams.get("format");
  const result = await listPeopleOnSite(ctx, { q });
  if (format === "csv") {
    const csv = peopleOnSiteToCsv(result.items);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="people-on-site.csv"',
      },
    });
  }
  return success(result);
});
