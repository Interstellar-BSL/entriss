"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";

import { ApiError } from "@/lib/api/client";
import { runOdooSync, type OdooManualSyncResult } from "@/lib/api/odoo-sync";

export function OdooImportControl({ canSync }: { canSync: boolean }) {
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OdooManualSyncResult | null>(null);

  async function runSync() {
    setSyncing(true);
    setError(null);
    try {
      setResult(await runOdooSync());
    } catch (err) {
      setResult(null);
      setError(err instanceof ApiError ? err.message : "Could not sync access requests.");
    } finally {
      setSyncing(false);
    }
  }

  if (!canSync && !error && !result) {
    return null;
  }

  return (
    <div className="integration-import">
      {canSync ? (
        <button type="button" className="primary-btn" onClick={() => void runSync()} disabled={syncing}>
          <RefreshCw size={16} aria-hidden />
          {syncing ? "Syncing…" : "Run sync"}
        </button>
      ) : null}
      {error ? (
        <p className="notice alert" role="alert">
          {error}
        </p>
      ) : null}
      {result ? (
        <div className="notice" role="status">
          <p>
            Processed {result.processedCount}. Succeeded {result.successCount}. Failed{" "}
            {result.failureCount}.
          </p>
          {result.warnings.length > 0 ? (
            <ul>
              {result.warnings.slice(0, 8).map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
