import { apiFetch } from "@/lib/api/client";

export type OdooManualSyncResult = {
  processedCount: number;
  successCount: number;
  failureCount: number;
  warnings: string[];
  status: string;
  syncRunId: string;
};

export function runOdooSync() {
  return apiFetch<OdooManualSyncResult>("/api/v1/odoo/sync", {
    method: "POST",
  });
}
