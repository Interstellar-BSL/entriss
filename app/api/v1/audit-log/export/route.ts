import { withTenant } from "@/lib/api/with-tenant";
import { exportOperationalAudit } from "@/lib/rack-centre/audit-log.service";
import type { AuditLogEntry } from "@/lib/rack-centre/audit-log";
import { formatDisplayDateTime } from "@/lib/datetime/display";

const HEADERS = ["Date", "Event", "Visitor", "Request", "Actor", "Status", "Details"];

function filters(url: URL) {
  return {
    dateFrom: url.searchParams.get("dateFrom"),
    dateTo: url.searchParams.get("dateTo"),
    event: url.searchParams.get("event"),
    visitor: url.searchParams.get("visitor"),
    request: url.searchParams.get("request"),
    actor: url.searchParams.get("actor"),
    status: url.searchParams.get("status"),
    q: url.searchParams.get("q"),
  };
}

function cells(entry: AuditLogEntry): string[] {
  return [
    formatDisplayDateTime(entry.occurredAt) ?? entry.occurredAt,
    entry.eventLabel,
    entry.visitorName ?? "",
    entry.requestReference ?? "",
    entry.actorName,
    entry.status,
    entry.details,
  ];
}

function csvValue(value: string) {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export const GET = withTenant(async (request, ctx) => {
  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const entries = await exportOperationalAudit(ctx, filters(url));
  const rows = entries.map(cells);

  if (format === "xlsx") {
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet([HEADERS, ...rows]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Audit log");
    const body = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="rack-centre-audit-log.xlsx"',
      },
    });
  }

  const csv = [HEADERS, ...rows].map((row) => row.map(csvValue).join(",")).join("\n");
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="rack-centre-audit-log.csv"',
    },
  });
});
