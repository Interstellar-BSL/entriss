import { withTenant } from "@/lib/api/with-tenant";
import { success } from "@/lib/api/response";
import { averageCheckInTimeReport } from "@/lib/rack-centre/operational-reports.service";

export const GET = withTenant(async (request, ctx) => {
  const result = await averageCheckInTimeReport(ctx);
  const url = new URL(request.url);
  if (url.searchParams.get("format") === "csv") {
    const lines = [
      "Segment,Count,Average,Median,Min,Max",
      `"Overall",${result.overall.count},"${result.labels.overallAverage ?? ""}","${result.labels.overallMedian ?? ""}","${result.labels.overallMin ?? ""}","${result.labels.overallMax ?? ""}"`,
      `"Fully pre-registered",${result.segments.pre_registered.count},"${result.segments.pre_registered.averageMs ?? ""}","${result.segments.pre_registered.medianMs ?? ""}","${result.segments.pre_registered.minMs ?? ""}","${result.segments.pre_registered.maxMs ?? ""}"`,
      `"Assisted / incomplete",${result.segments.assisted.count},"${result.segments.assisted.averageMs ?? ""}","${result.segments.assisted.medianMs ?? ""}","${result.segments.assisted.minMs ?? ""}","${result.segments.assisted.maxMs ?? ""}"`,
      `"Returning visitors",${result.segments.returning.count},"${result.segments.returning.averageMs ?? ""}","${result.segments.returning.medianMs ?? ""}","${result.segments.returning.minMs ?? ""}","${result.segments.returning.maxMs ?? ""}"`,
    ];
    return new Response(lines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="average-check-in-time.csv"',
      },
    });
  }
  return success(result);
});
