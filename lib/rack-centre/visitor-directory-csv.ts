import type { DirectoryVisitor } from "@/lib/rack-centre/visitor-directory.service";

/** Prefix a spreadsheet formula so Excel does not execute it. */
export function csvCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function visitorsToCsv(rows: Pick<
  DirectoryVisitor,
  "firstName" | "lastName" | "company" | "identityStatus" | "hseStatus" | "lastVisit" | "visitCount"
>[]) {
  const header = [
    "Visitor Name",
    "Company",
    "Identity Status",
    "HSE Status",
    "Last Visit",
    "Visit Count",
  ];
  const lines = rows.map((row) =>
    [
      `${row.firstName} ${row.lastName}`.trim(),
      row.company?.trim() || "Company not specified",
      row.identityStatus,
      row.hseStatus,
      row.lastVisit,
      String(row.visitCount),
    ]
      .map(csvCell)
      .join(","),
  );
  return `\uFEFF${[header.join(","), ...lines].join("\r\n")}\r\n`;
}
