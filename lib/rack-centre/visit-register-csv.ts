export interface VisitExportRow {
  visitor: string;
  reference: string;
  company: string;
  window: string;
  location: string;
  status: string;
  checkedIn: string;
  checkedOut: string;
}

export function csvCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function visitsToCsv(rows: VisitExportRow[]) {
  const header = [
    "Visitor",
    "Request reference",
    "Company",
    "Access window",
    "Location",
    "Visit status",
    "Check-in time",
    "Check-out time",
  ];
  const lines = rows.map((row) =>
    [row.visitor, row.reference, row.company, row.window, row.location, row.status, row.checkedIn, row.checkedOut]
      .map(csvCell)
      .join(","),
  );
  return `\uFEFF${[header.join(","), ...lines].join("\r\n")}\r\n`;
}
