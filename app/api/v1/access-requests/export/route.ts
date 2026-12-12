import { withTenant } from "@/lib/api/with-tenant";
import { exportAccessRequestsCsv } from "@/lib/services/access-request.service";
import { parseListAccessRequestsQuery } from "@/lib/validations/api";

export const GET = withTenant(async (request, ctx) => {
  const query = parseListAccessRequestsQuery(new URL(request.url));
  const csv = await exportAccessRequestsCsv(ctx, query);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="rack-centre-access-requests.csv"',
      "Cache-Control": "no-store",
    },
  });
});
