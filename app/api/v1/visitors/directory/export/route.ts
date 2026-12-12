import { withTenant } from "@/lib/api/with-tenant";
import { exportVisitorDirectoryCsv } from "@/lib/rack-centre/visitor-directory.service";
import { parseVisitorDirectoryQuery } from "@/lib/validations/api";

export const GET = withTenant(async (request, ctx) => {
  const query = parseVisitorDirectoryQuery(new URL(request.url));
  const csv = await exportVisitorDirectoryCsv(ctx, query);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="rack-centre-visitors.csv"',
      "Cache-Control": "no-store",
    },
  });
});
