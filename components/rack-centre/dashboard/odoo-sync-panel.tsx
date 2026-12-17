"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { apiFetch } from "@/lib/api/client";
import { PrototypeBadge } from "@/components/rack-centre/visual";
import type { OutboundSyncSummary } from "@/lib/rack-centre/odoo-outbound.service";

export function OdooSyncPanel({
  outbound,
  note,
  canChangeMode = false,
  canRetry = false,
  variant = "full",
}: {
  outbound: OutboundSyncSummary;
  note: string | null;
  canChangeMode?: boolean;
  canRetry?: boolean;
  variant?: "full" | "events" | "settings";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"mode" | "retry" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function setMode(mode: "SIMULATED" | "LIVE") {
    if (!canChangeMode) {
      return;
    }
    const confirmed =
      mode === "SIMULATED"
        ? window.confirm(
            "Switch outbound mode to Simulated? New events stay local and are not sent to Odoo. Historical simulated successes are not replayed.",
          )
        : window.confirm(
            outbound.writeConfigured
              ? "Switch outbound mode to Live? New events will be delivered to Odoo with the write token. Historical simulated successes are not replayed."
              : "Switch outbound mode to Live? ODOO_WRITE_TOKEN is not configured, so live writes will fail clearly instead of simulating. Historical simulated successes are not replayed.",
          );
    if (!confirmed) {
      return;
    }
    setBusy("mode");
    setMessage(null);
    try {
      await apiFetch("/api/v1/odoo/outbound", {
        method: "PATCH",
        body: JSON.stringify({ mode }),
      });
      setMessage(mode === "SIMULATED" ? "Outbound mode is now Simulated." : "Outbound mode is now Live.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The mode could not be changed.");
    } finally {
      setBusy(null);
    }
  }

  async function retry() {
    if (!canRetry) {
      return;
    }
    setBusy("retry");
    setMessage(null);
    try {
      const result = await apiFetch<{ attempted: number; succeeded: number; failed: number }>(
        "/api/v1/odoo/outbound/retry",
        { method: "POST" },
      );
      setMessage(
        result.attempted === 0
          ? "No events are waiting."
          : `Retried ${result.attempted}. ${result.succeeded} succeeded, ${result.failed} failed.`,
      );
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pending events could not be retried.");
    } finally {
      setBusy(null);
    }
  }

  const currentMode = outbound.mode === "LIVE" ? "Live" : "Simulated";
  const liveWithoutToken = outbound.mode === "LIVE" && !outbound.writeConfigured;
  const showSettings = variant !== "events";
  const showEvents = variant !== "settings";

  return (
    <section className="panel odoo-outbound-panel">
      <div className="panel-header odoo-panel-header">
        <div>
          <h2>{variant === "settings" ? "Outbound mode" : "Outbound events"}</h2>
          <p>{note}</p>
        </div>
        <div className="sync-actions" role="group" aria-label="Outbound mode">
          {showSettings ? <PrototypeBadge>{currentMode}</PrototypeBadge> : null}
          {showSettings && canChangeMode ? (
            <>
              <button
                type="button"
                className={outbound.mode === "SIMULATED" ? "primary-btn is-current" : "outline-btn"}
                aria-pressed={outbound.mode === "SIMULATED"}
                disabled={busy !== null}
                onClick={() => setMode("SIMULATED")}
              >
                Simulated
              </button>
              <button
                type="button"
                className={outbound.mode === "LIVE" ? "primary-btn is-current" : "outline-btn"}
                aria-pressed={outbound.mode === "LIVE"}
                disabled={busy !== null}
                onClick={() => setMode("LIVE")}
              >
                Live
              </button>
            </>
          ) : null}
          {showSettings && !canChangeMode ? (
            <span className="muted-copy">Mode can be changed by Owner or Admin.</span>
          ) : null}
          {showEvents && canRetry ? (
            <button type="button" className="outline-btn" disabled={busy !== null} onClick={retry}>
              {busy === "retry" ? "Retrying" : "Retry pending"}
            </button>
          ) : null}
        </div>
      </div>

      {showSettings && liveWithoutToken ? (
        <p className="notice alert" role="status">
          Database mode is Live, but a write token is not configured. Live writes will not be sent
          to Odoo. Authorized users can switch to Simulated.
        </p>
      ) : null}

      {showSettings || showEvents ? (
      <div className="sync-counts">
        <div>
          <small>Outbound mode</small>
          <strong>{currentMode}</strong>
        </div>
        <div>
          <small>Write token</small>
          <strong>{outbound.writeConfigured ? "Configured" : "Not configured"}</strong>
        </div>
        <div>
          <small>Pending outbound</small>
          <strong>{outbound.pending}</strong>
        </div>
        <div>
          <small>Live successful</small>
          <strong>{outbound.liveSucceeded}</strong>
        </div>
        <div>
          <small>Simulated successful</small>
          <strong>{outbound.simulatedSucceeded}</strong>
        </div>
        <div>
          <small>Failed</small>
          <strong>{outbound.failed}</strong>
        </div>
        <div>
          <small>Retrying</small>
          <strong>{outbound.retrying}</strong>
        </div>
        <div>
          <small>Last outbound</small>
          <strong>{outbound.lastOutboundAt ?? "None yet"}</strong>
        </div>
      </div>
      ) : null}

      {message ? <p className="notice">{message}</p> : null}

      {showEvents && outbound.recent.length === 0 ? (
        <div className="rc-empty">
          <strong>No outbound events yet</strong>
          <p>Adding a visitor, checking in, or checking out records one here.</p>
        </div>
      ) : null}
      {showEvents && outbound.recent.length > 0 ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Event</th>
                <th>Reference</th>
                <th>Visitor</th>
                <th>Status</th>
                <th>Mode</th>
                <th>Attempts</th>
                <th>Attempted</th>
                <th>HTTP</th>
                <th>Ack</th>
                <th>Correlation</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {outbound.recent.map((row) => (
                <tr key={row.id}>
                  <td>{row.eventType}</td>
                  <td>{row.reference ?? ""}</td>
                  <td>{row.visitorReference ?? ""}</td>
                  <td>
                    <PrototypeBadge>{row.status}</PrototypeBadge>
                  </td>
                  <td>{row.mode}</td>
                  <td>{row.attemptCount}</td>
                  <td>{row.attemptedAt ?? ""}</td>
                  <td>{row.responseStatus ?? ""}</td>
                  <td>{row.odooAcknowledgment ?? ""}</td>
                  <td>{row.correlationId ?? ""}</td>
                  <td>{row.detail ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
