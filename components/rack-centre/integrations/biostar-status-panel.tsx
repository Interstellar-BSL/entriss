"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import { ApiError } from "@/lib/api/client";
import {
  getBioStarStatus,
  testBioStarConnection,
  type BioStarIntegrationStatus,
  type BioStarTestResult,
} from "@/lib/api/biostar";
import {
  bioStarReadiness,
  readinessLabel,
} from "@/lib/rack-centre/integrations-board-model";

function formatStamp(value: string | null) {
  if (!value) {
    return "Never";
  }
  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Lagos",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export function BioStarStatusPanel({ canTest }: { canTest: boolean }) {
  const [status, setStatus] = useState<BioStarIntegrationStatus | null>(null);
  const [testResult, setTestResult] = useState<BioStarTestResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStatus(await getBioStarStatus());
    } catch (err) {
      setStatus(null);
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not load BioStar integration status.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function runTest() {
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const result = await testBioStarConnection();
      setTestResult(result);
      await load();
    } catch (err) {
      setTestResult(null);
      setError(
        err instanceof ApiError
          ? err.message
          : "BioStar connection test failed.",
      );
      await load();
    } finally {
      setTesting(false);
    }
  }

  const health = status
    ? bioStarReadiness({
        configured: status.configured,
        mode: status.mode,
        storedStatus: status.storedStatus,
        lastSuccessAt: testResult?.ok ? testResult.lastSuccessAt : status.lastSuccessAt,
        nowMs: Date.now(),
      })
    : null;
  const badge = loading && !status
    ? "Loading"
    : testResult
      ? testResult.ok
        ? "Connected"
        : "Disconnected"
      : health
        ? readinessLabel(health.readiness)
        : "Unavailable";

  return (
    <section className="panel" aria-labelledby="biostar-status-title">
      <div className="panel-head">
        <div>
          <h2 id="biostar-status-title">BioStar 2</h2>
          <p>Local API connection for the Rack Centre access-control lab.</p>
        </div>
        <span
          className="status-chip"
          data-tone={badge === "Connected" ? "success" : badge === "Disconnected" || badge === "Unavailable" ? "danger" : "warning"}
        >
          {badge}
        </span>
      </div>

      <div className="page-stack" style={{ gap: "0.75rem" }}>
        {loading && !status ? <p className="muted">Loading BioStar status…</p> : null}

        {status ? (
          <dl className="info-grid">
            <div>
              <dt>Configured</dt>
              <dd>{status.configured ? "Yes" : "No"}</dd>
            </div>
            <div>
              <dt>Mode</dt>
              <dd>{status.mode}</dd>
            </div>
            <div>
              <dt>Connection</dt>
              <dd>{badge}</dd>
            </div>
            <div>
              <dt>Base URL</dt>
              <dd>{status.baseUrl}</dd>
            </div>
            <div>
              <dt>Last successful connection</dt>
              <dd>{formatStamp(status.lastSuccessAt)}</dd>
            </div>
            <div>
              <dt>Last error</dt>
              <dd>{status.lastError || "None"}</dd>
            </div>
          </dl>
        ) : null}

        {!status?.configured ? (
          <p className="notice" role="status">
            Set BIOSTAR_BASE_URL, BIOSTAR_LOGIN_ID, BIOSTAR_PASSWORD, and BIOSTAR_MODE=live
            in the server environment. Credentials are never sent to the browser.
          </p>
        ) : null}

        {health?.stale && !testResult ? (
          <p className="notice" role="status">
            The stored health check is older than one hour, so this panel is not shown as
            Connected. Run Test connection to verify the server now.
          </p>
        ) : null}

        {status?.configured && status.mode !== "live" ? (
          <p className="notice" role="status">
            BioStar is configured but mode is “{status.mode}”. Live API calls require
            BIOSTAR_MODE=live.
          </p>
        ) : null}

        {status?.tlsInsecure ? (
          <p className="notice" role="status">
            TLS certificate verification is disabled for this lab host
            (BIOSTAR_TLS_INSECURE). Do not use that setting against production BioStar.
          </p>
        ) : null}

        {canTest ? (
          <div className="integration-import">
            <button
              type="button"
              className="primary-btn"
              onClick={() => void runTest()}
              disabled={testing || !status?.configured || status.mode !== "live"}
            >
              <RefreshCw size={16} aria-hidden />
              {testing ? "Testing…" : "Test connection"}
            </button>
          </div>
        ) : null}

        {error ? (
          <p className="notice alert" role="alert">
            {error}
          </p>
        ) : null}

        {testResult ? (
          <div className="notice" role="status">
            <p>
              <strong>{testResult.ok ? "Connected" : "Disconnected"}.</strong>{" "}
              {testResult.message}
            </p>
            <p>Tested at {formatStamp(testResult.testedAt)} (Africa/Lagos).</p>
          </div>
        ) : null}

        <p className="muted">
          Reception still shows BioStar as pending until the access-control connector
          flag is enabled after a proven sync. This panel only reports the live API
          health probe.
        </p>
      </div>
    </section>
  );
}
