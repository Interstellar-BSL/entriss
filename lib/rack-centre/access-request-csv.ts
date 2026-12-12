import { formatRequestWindow, requestWindowStatus } from "@/lib/rack-centre/request-window-status";

export interface AccessRequestExportRow {
  reference: string | null;
  odooId: string;
  companyName: string | null;
  locationCode: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  sourceStatus: string | null;
  originalVisitorCount: number;
  visitorCount: number;
}

function csvCell(value: string) {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function accessRequestsToCsv(rows: AccessRequestExportRow[]) {
  const header = [
    "Request reference",
    "Company",
    "Location",
    "Access window",
    "Imported visitors",
    "Total visitors",
    "Status",
  ];
  const lines = rows.map((row) => {
    const status = requestWindowStatus(row);
    return [
      row.reference?.trim() || row.odooId,
      row.companyName?.trim() || "Company not specified",
      row.locationCode?.trim() || "Location not specified",
      formatRequestWindow(row.windowStart, row.windowEnd),
      String(row.originalVisitorCount),
      String(row.visitorCount),
      status.label,
    ]
      .map(csvCell)
      .join(",");
  });
  return `\uFEFF${[header.join(","), ...lines].join("\r\n")}\r\n`;
}
