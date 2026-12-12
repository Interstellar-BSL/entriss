"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";

import { PrototypeBadge, PrototypePager } from "@/components/rack-centre/visual";
import { formatAccessDate } from "@/components/rack-centre/widgets";
import {
  listAccessRequests,
  type AccessRequestSummary,
} from "@/lib/api/access-requests";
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

export function AccessRequestsPage({ showIntegrations = false }: { showIntegrations?: boolean }) {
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
  const [phase, setPhase] = useState<"" | "active" | "upcoming" | "expired">("");
  const [locationInput, setLocationInput] = useState("");
  const [location, setLocation] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setReference(referenceInput.trim());
      setOrganization(organizationInput.trim());
      setLocation(locationInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [referenceInput, organizationInput, locationInput]);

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
        phase: phase || undefined,
        location: location || undefined,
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
  }, [page, reference, organization, dateFrom, dateTo, phase, location]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = Boolean(reference || organization || dateFrom || dateTo || phase || location);

  function clearFilters() {
    setReferenceInput("");
    setOrganizationInput("");
    setReference("");
    setOrganization("");
    setDateFrom("");
    setDateTo("");
    setPhase("");
    setLocationInput("");
    setLocation("");
    setPage(1);
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Access requests</h1>
          <p>
            Approved visits for this site. Active windows are listed first, then upcoming, then expired.
          </p>
        </div>
        <div className="heading-actions">
          {showIntegrations ? (
            <Link href="/integrations" className="outline-btn">
              Integrations
            </Link>
          ) : null}
          <button type="button" className="outline-btn" onClick={() => void load()} disabled={loading}>
            Refresh
          </button>
        </div>
      </div>

      <section className="panel access-register">
        <div className="toolbar">
          <div>
            <h2 className="table-title">Request register</h2>
            <p className="table-subtitle">
              {total === 0 ? "No requests in view" : `${total} requests`}
            </p>
          </div>
          <div className="filter-group request-filters">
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
              Window
              <select
                aria-label="Access window"
                value={phase}
                onChange={(event) => {
                  setPhase(event.target.value as "" | "active" | "upcoming" | "expired");
                  setPage(1);
                }}
              >
                <option value="">All windows</option>
                <option value="active">Active</option>
                <option value="upcoming">Upcoming</option>
                <option value="expired">Expired</option>
              </select>
            </label>
            <label className="search-box">
              <Search size={15} aria-hidden />
              <input
                value={locationInput}
                onChange={(event) => setLocationInput(event.target.value)}
                placeholder="Location"
                aria-label="Search by location"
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
              : "Imported requests will appear here."}
          </p>
        ) : null}
        {!loading && !error && items.length > 0 ? (
          <>
            <div className="table-wrap table-fit">
              <table>
                <colgroup>
                  <col style={{ width: "18%" }} />
                  <col style={{ width: "22%" }} />
                  <col style={{ width: "16%" }} />
                  <col style={{ width: "18%" }} />
                  <col style={{ width: "8%" }} />
                  <col style={{ width: "10%" }} />
                  <col style={{ width: "8%" }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Organization</th>
                    <th>Host</th>
                    <th>Visit date</th>
                    <th>Visitors</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const href = `/access-requests/${item.id}`;
                    return (
                      <tr key={item.id} className="clickable" onClick={() => router.push(href)}>
                        <td>
                          <strong>{item.reference || item.odooId}</strong>
                        </td>
                        <td>{item.companyName || "—"}</td>
                        <td>{item.hostLabel || "—"}</td>
                        <td>{formatAccessDate(item.windowStart) ?? "—"}</td>
                        <td>
                          {item.originalVisitorCount} / {item.visitorCount}
                        </td>
                        <td>
                          <PrototypeBadge>{item.sourceStatus || "Imported"}</PrototypeBadge>
                        </td>
                        <td>
                          <Link
                            href={href}
                            className="text-action"
                            onClick={(event) => event.stopPropagation()}
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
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
