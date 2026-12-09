import type { OdooImportIssueCode } from "./odoo-dto";
import type { OdooImportResult } from "./odoo-persist";

const ATTENTION_CODES = new Set<OdooImportIssueCode>([
  "visitor_ambiguous",
  "visitor_absent",
  "card_absent",
  "duplicate_reference",
]);

export function odooImportNeedsAttention(result: OdooImportResult): boolean {
  return result.issues.some((issue) => ATTENTION_CODES.has(issue.code));
}

export function resolveOdooSyncRunStatus(summary: {
  seen: number;
  rejected: number;
  needsAttention: number;
}): "SUCCEEDED" | "PARTIAL" | "FAILED" {
  if (summary.seen > 0 && summary.rejected === summary.seen) {
    return "FAILED";
  }
  if (summary.rejected > 0 || summary.needsAttention > 0) {
    return "PARTIAL";
  }
  return "SUCCEEDED";
}
