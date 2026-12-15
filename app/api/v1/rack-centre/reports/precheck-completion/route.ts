import { withTenant } from "@/lib/api/with-tenant";
import { success } from "@/lib/api/response";
import { preCheckInCompletionReport } from "@/lib/rack-centre/operational-reports.service";

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const result = await preCheckInCompletionReport(ctx, {
    dateFrom: url.searchParams.get("dateFrom") ?? undefined,
    dateTo: url.searchParams.get("dateTo") ?? undefined,
  });
  if (url.searchParams.get("format") === "csv") {
    const csv = [
      "Metric,Value",
      `"Eligible invited",${result.eligibleInvited}`,
      `"Completed",${result.completedPreCheckIns}`,
      `"Incomplete",${result.incomplete}`,
      `"Completion rate","${result.completionRateLabel}"`,
      `"Denominator","${result.denominatorDefinition.replace(/"/g, '""')}"`,
    ].join("\n");
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="precheck-completion.csv"',
      },
    });
  }
  return success(result);
});
