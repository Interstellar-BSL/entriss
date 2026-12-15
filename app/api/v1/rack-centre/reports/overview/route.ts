import { withTenant } from "@/lib/api/with-tenant";
import { success } from "@/lib/api/response";
import {
  companiesToCsv,
  getReportsDashboard,
  movementsToCsv,
  returningToCsv,
} from "@/lib/rack-centre/reports-dashboard.service";

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const query = {
    dateFrom: url.searchParams.get("dateFrom") ?? undefined,
    dateTo: url.searchParams.get("dateTo") ?? undefined,
    branchId: url.searchParams.get("branchId") ?? undefined,
  };
  const format = url.searchParams.get("format");
  const exportKind = url.searchParams.get("export");
  const result = await getReportsDashboard(ctx, query);

  if (format === "csv") {
    let csv = "";
    let filename = "rack-centre-report.csv";
    if (exportKind === "movements") {
      csv = movementsToCsv(result.movements);
      filename = "check-in-check-out.csv";
    } else if (exportKind === "returning") {
      csv = returningToCsv(result.returning.items);
      filename = "returning-visitors.csv";
    } else {
      csv = companiesToCsv(result.companies);
      filename = "company-visits.csv";
    }
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  }

  return success(result);
});
