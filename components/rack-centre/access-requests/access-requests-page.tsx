"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, RefreshCw, Search } from "lucide-react";

import { PrototypeBadge, PrototypePager } from "@/components/rack-centre/visual";
import { formatAccessDate } from "@/components/rack-centre/widgets";
import {
  listAccessRequests,
  type AccessRequestSummary,
} from "@/lib/api/access-requests";
import { runOdooSync, type OdooManualSyncResult } from "@/lib/api/odoo-sync";
import { ApiError } from "@/lib/api/client";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;

function toRangeIso(day: string, endOfDay: boolean) {
  if (!day) {
    return undefined;
  }
  const time = endOfDay ? "T23:59:59.999" : "T00:00:00";
  return new Date(`${day}${time}`).toISOString();
}

export function AccessRequestsPage({ canSync = false }: { canSync?: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<AccessRequestSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [referenceInput, setReferenceInput] = useState("");
  const [organizationInput, setOrganizationInput] = useState("");
  const [reference, setReference] = useState("");
  const [organization, setOrganization] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<OdooManualSyncResult | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setReference(referenceInput.trim());
      setOrganization(organizationInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [referenceInput, organizationInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAccessRequests({
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        reference: reference || undefined,
        organization: organization || undefined,
        dateFrom: toRangeIso(dateFrom, false),
        dateTo: toRangeIso(dateTo, true),
      });
      setItems(result.items);
      setTotal(result.pagination.total);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not load access requests.",
      );
    } finally {
      setLoading(false);
    }
  }, [page, reference, organization, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runSync() {
    setSyncing(true);
    setSyncError(null);
    try {
      const result = await runOdooSync();
      setSyncResult(result);
      if (page !== 1) {
        setPage(1);
      } else {
        await load();
      }
    } catch (err) {
      setSyncResult(null);
      setSyncError(
        err instanceof ApiError ? err.message : "Could not sync access requests.",
      );
    } finally {
      setSyncing(false);
    }
  }

  const filtered = Boolean(reference || organization || dateFrom || dateTo);

  function clearFilters() {
    setReferenceInput("");
    setOrganizationInput("");
    setReference("");
    setOrganization("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> VISITOR MANAGEMENT{" "}
            <span className="eyebrow-separator">/</span> ACCESS REQUESTS
          </div>
          <h1>Access requests</h1>
          <p>Review approved requests imported from Rack Centre Odoo.</p>
        </div>
        <div className="heading-actions">
          {canSync ? (
            <button
              type="button"
              className="primary-btn"
              onClick={() => void runSync()}
              disabled={syncing || loading}
            >
              <RefreshCw size={16} aria-hidden />
              {syncing ? "Syncing…" : "Run Sync"}
            </button>
          ) : null}
          <button
            type="button"
            className="outline-btn"
            onClick={() => void load()}
            disabled={loading || syncing}
          >
            Refresh
          </button>
        </div>
      </div>

      {syncError ? (
        <p className="notice alert" role="alert">
          {syncError}
        </p>
      ) : null}
      {syncResult ? (
        <div className="notice" role="status">
          <p>
            Processed {syncResult.processedCount}. Succeeded {syncResult.successCount}. Failed{" "}
            {syncResult.failureCount}.
          </p>
          {syncResult.warnings.length > 0 ? (
            <ul>
              {syncResult.warnings.slice(0, 8).map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <section className="panel">
        <div className="toolbar">
          <div>
            <h2 className="table-title">All requests</h2>
            <p className="table-subtitle">Select a request to review it</p>
          </div>
          <div className="filter-group">
            <label className="search-box">
              <Search size={15} aria-hidden />
              <input
                value={referenceInput}
                onChange={(event) => setReferenceInput(event.target.value)}
                placeholder="Search reference"
                aria-label="Search by reference"
              />
            </label>
            <label className="search-box">
              <Search size={15} aria-hidden />
              <input
                value={organizationInput}
                onChange={(event) => setOrganizationInput(event.target.value)}
                placeholder="Search organization"
                aria-label="Search by organization"
              />
            </label>
            <label className="field">
              From
              <input
                type="date"
                aria-label="Access window from"
                value={dateFrom}
                onChange={(event) => {
                  setDateFrom(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className="field">
              To
              <input
                type="date"
                aria-label="Access window to"
                value={dateTo}
                onChange={(event) => {
                  setDateTo(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            {filtered ? (
              <button type="button" className="outline-btn" onClick={clearFilters}>
                Clear
              </button>
            ) : null}
          </div>
        </div>

        {loading ? <p className="empty">Loading access requests…</p> : null}
        {!loading && error ? (
          <p className="notice alert" role="alert">
            {error}{" "}
            <button type="button" className="text-action" onClick={() => void load()}>
              Retry
            </button>
          </p>
        ) : null}
        {!loading && !error && items.length === 0 ? (
          <p className="empty">
            {filtered
              ? "No access requests match those filters."
              : "Imported Odoo requests will appear here."}
          </p>
        ) : null}
        {!loading && !error && items.length > 0 ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>REQUEST ID</th>
                    <th>COMPANY</th>
                    <th>HOST</th>
                    <th>VISIT DATE</th>
                    <th>LOCATION</th>
                    <th title="Approved in Odoo / on this request">VISITORS</th>
                    <th>STATUS</th>
                    <th>
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr
                      key={item.id}
                      className="clickable"
                      onClick={() => router.push(`/access-requests/${item.id}`)}
                    >
                      <td>
                        <button
                          type="button"
                          className="table-link"
                          onClick={(event) => {
                            event.stopPropagation();
                            router.push(`/access-requests/${item.id}`);
                          }}
                        >
                          {item.reference || item.odooId}
                        </button>
                      </td>
                      <td>
                        <strong>{item.companyName || "—"}</strong>
                      </td>
                      <td>{item.hostLabel || "—"}</td>
                      <td>{formatAccessDate(item.windowStart) ?? "—"}</td>
                      <td>
                        <span className="location-tag">{item.locationCode || "—"}</span>
                      </td>
                      <td>
                        {item.originalVisitorCount} / {item.visitorCount}
                      </td>
                      <td>
                        <PrototypeBadge>{item.sourceStatus || "Imported"}</PrototypeBadge>
                      </td>
                      <td>
                        <span className="text-action">
                          View <ArrowRight size={14} aria-hidden />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PrototypePager
              total={total}
              limit={PAGE_SIZE}
              offset={(page - 1) * PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        ) : null}
      </section>
    </>
  );
}
