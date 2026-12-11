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

export function formatSyncStatus(status: string | null | undefined): string {
  switch (status) {
    case "RUNNING":
      return "Running";
    case "SUCCEEDED":
      return "Completed";
    case "PARTIAL":
      return "Partial";
    case "FAILED":
      return "Failed";
    case "ABANDONED":
      return "Abandoned";
    default:
      return status ? status : "No sync run";
  }
}

/** Command Centre headline. Abandoned and failed runs are not a successful import. */
export function selectCommandCentreImport(input: {
  successfulRun: {
    finishedAt: Date | null;
    requestsSeen: number;
    requestsCreated: number;
    requestsUpdated: number;
    requestsUnchanged: number;
  } | null;
  importedRequestCount: number;
  latestRequestAt: Date | null;
}): { lastSuccessfulAt: string | null; requestsImported: number } {
  const run = input.successfulRun;
  if (run) {
    const changed = run.requestsCreated + run.requestsUpdated + run.requestsUnchanged;
    return {
      lastSuccessfulAt: (run.finishedAt ?? input.latestRequestAt)?.toISOString() ?? null,
      requestsImported: changed > 0 ? changed : run.requestsSeen,
    };
  }
  if (input.importedRequestCount > 0) {
    return {
      lastSuccessfulAt: input.latestRequestAt?.toISOString() ?? null,
      requestsImported: input.importedRequestCount,
    };
  }
  return { lastSuccessfulAt: null, requestsImported: 0 };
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
