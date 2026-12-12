import { withTenant } from "@/lib/api/with-tenant";
import { exportVisitRegisterCsv } from "@/lib/rack-centre/visit-register.service";
import { parseVisitRegisterQuery } from "@/lib/validations/api";

export const GET = withTenant(async (request, ctx) => {
  const query = parseVisitRegisterQuery(new URL(request.url));
  const csv = await exportVisitRegisterCsv(ctx, query);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="rack-centre-visits.csv"',
      "Cache-Control": "no-store",
    },
  });
});