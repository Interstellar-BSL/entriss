"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { RackCentreScreen } from "@/components/rack-centre/screen";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { RackDataTable, RackTableScroll, RackTableToolbar } from "@/components/rack-centre/table/rack-data-table";
import { RackStatus } from "@/components/rack-centre/table/rack-status";
import { PrototypePager } from "@/components/rack-centre/visual";
import { listAuditLog, type AuditLogEntryView, type AuditLogQuery } from "@/lib/api/audit-log";
import { ApiError } from "@/lib/api/client";
import { formatLagosDisplayDateTime } from "@/lib/datetime/display";
import { emptyAuditCopy } from "@/lib/rack-centre/audit-log";

const PAGE_SIZE = 25;

function toIso(day: string, end: boolean) {
  if (!day) {
    return undefined;
  }
  return new Date(`${day}${end ? "T23:59:59.999" : "T00:00:00"}`).toISOString();
}

export function AuditLogPage() {
  const filterId = useId();
  const filtersRef = useRef<HTMLDivElement>(null);
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [actor, setActor] = useState("");
  const [event, setEvent] = useState("");
  const [module, setModule] = useState("");
  const [status, setStatus] = useState("");
  const [request, setRequest] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [draft, setDraft] = useState({
    actor: "",
    event: "",
    module: "",
    status: "",
    request: "",
    dateFrom: "",
    dateTo: "",
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AuditLogEntryView[]>([]);
  const [total, setTotal] = useState(0);
  const [events, setEvents] = useState<Array<{ code: string; label: string }>>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AuditLogEntryView | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(qInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [qInput]);

  useEffect(() => {
    if (!filtersOpen) {
      return;
    }
    function onPointerDown(event: MouseEvent) {
      if (!filtersRef.current?.contains(event.target as Node)) {
        setFiltersOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setFiltersOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [filtersOpen]);

  const query = useCallback((): AuditLogQuery => {
    return {
      q: q || undefined,
      actor: actor || undefined,
      event: event || undefined,
      module: module || undefined,
      status: status || undefined,
      request: request || undefined,
      dateFrom: toIso(dateFrom, false),
      dateTo: toIso(dateTo, true),
      page,
    };
  }, [q, actor, event, module, status, request, dateFrom, dateTo, page]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAuditLog(query());
      setItems(result.items);
      setTotal(result.total);
      setEvents(result.events);
      setStatuses(result.statuses);
      setModules(result.modules ?? []);
      setTruncated(result.truncated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The audit log could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtersActive = Boolean(q || actor || event || module || status || request || dateFrom || dateTo);
  const empty = emptyAuditCopy({
    q,
    actor,
    event,
    status,
    request,
    dateFrom,
    dateTo,
  });

  function openFilters() {
    setDraft({ actor, event, module, status, request, dateFrom, dateTo });
    setFiltersOpen(true);
  }

  function applyFilters() {
    setActor(draft.actor.trim());
    setEvent(draft.event);
    setModule(draft.module);
    setStatus(draft.status);
    setRequest(draft.request.trim());
    setDateFrom(draft.dateFrom);
    setDateTo(draft.dateTo);
    setPage(1);
    setFiltersOpen(false);
  }

  function clearFilters() {
    setQInput("");
    setQ("");
    setActor("");
    setEvent("");
    setModule("");
    setStatus("");
    setRequest("");
    setDateFrom("");
    setDateTo("");
    setDraft({
      actor: "",
      event: "",
      module: "",
      status: "",
      request: "",
      dateFrom: "",
      dateTo: "",
    });
    setPage(1);
    setFiltersOpen(false);
  }

  function download(format: "csv" | "xlsx") {
    const params = new URLSearchParams();
    const current = query();
    for (const [key, value] of Object.entries(current)) {
      if (key !== "page" && value) {
        params.set(key, String(value));
      }
    }
    params.set("format", format);
    window.location.assign(`/api/v1/audit-log/export?${params.toString()}`);
  }

  return (
    <RackCentreScreen
      section="Insights"
      title="Audit Logs"
      actions={
        <button type="button" className="outline-btn" onClick={() => void load()} disabled={loading}>
          Refresh
        </button>
      }
    >
      <RackDataTable
        toolbar={
          <RackTableToolbar>
            <label className="search">
              <RackIcon name="search" />
              <input
                value={qInput}
                onChange={(input) => setQInput(input.target.value)}
                placeholder="Search user, action or reference"
                aria-label="Search audit logs"
              />
            </label>
            <div className="filter-anchor" ref={filtersRef}>
              <button
                type="button"
                className="btn"
                aria-expanded={filtersOpen}
                aria-controls={filterId}
                aria-haspopup="dialog"
                onClick={() => (filtersOpen ? setFiltersOpen(false) : openFilters())}
              >
                <RackIcon name="filter" size={16} />
                Filters
                {filtersActive ? <span className="filter-dot" aria-hidden /> : null}
              </button>
              {filtersOpen ? (
                <div className="audit-filter-popover" id={filterId} role="dialog" aria-label="Audit filters">
                  <label>
                    <span>Date from</span>
                    <input
                      type="date"
                      value={draft.dateFrom}
                      onChange={(event) => setDraft((value) => ({ ...value, dateFrom: event.target.value }))}
                    />
                  </label>
                  <label>
                    <span>Date to</span>
                    <input
                      type="date"
                      value={draft.dateTo}
                      onChange={(event) => setDraft((value) => ({ ...value, dateTo: event.target.value }))}
                    />
                  </label>
                  <label>
                    <span>User / actor</span>
                    <input
                      value={draft.actor}
                      onChange={(event) => setDraft((value) => ({ ...value, actor: event.target.value }))}
                      placeholder="Who acted"
                    />
                  </label>
                  <label>
                    <span>Action</span>
                    <select
                      value={draft.event}
                      onChange={(event) => setDraft((value) => ({ ...value, event: event.target.value }))}
                    >
                      <option value="">All actions</option>
                      {events.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Module</span>
                    <select
                      value={draft.module}
                      onChange={(event) => setDraft((value) => ({ ...value, module: event.target.value }))}
                    >
                      <option value="">All modules</option>
                      {modules.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Outcome</span>
                    <select
                      value={draft.status}
                      onChange={(event) => setDraft((value) => ({ ...value, status: event.target.value }))}
                    >
                      <option value="">All outcomes</option>
                      {statuses.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Reference</span>
                    <input
                      value={draft.request}
                      onChange={(event) => setDraft((value) => ({ ...value, request: event.target.value }))}
                      placeholder="Request or visit reference"
                    />
                  </label>
                  <div className="audit-filter-actions">
                    <button type="button" className="text-btn" onClick={clearFilters}>
                      Clear
                    </button>
                    <button type="button" className="btn primary" onClick={applyFilters}>
                      Apply filters
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="Download audit log CSV"
              onClick={() => download("csv")}
            >
              <RackIcon name="download" size={16} />
            </button>
          </RackTableToolbar>
        }
        loading={loading ? <p className="empty">Loading audit logs…</p> : null}
        error={
          !loading && error ? (
            <p className="notice alert" role="alert">
              {error}{" "}
              <button type="button" className="text-btn" onClick={() => void load()}>
                Retry
              </button>
            </p>
          ) : null
        }
        empty={
          !loading && !error && items.length === 0 ? (
            <div className="empty">
              <strong>{empty.title}</strong>
              <p>{empty.body}</p>
            </div>
          ) : null
        }
        footer={
          !loading && !error && items.length > 0 ? (
            <PrototypePager
              total={total}
              limit={PAGE_SIZE}
              offset={(page - 1) * PAGE_SIZE}
              onPageChange={setPage}
            />
          ) : null
        }
      >
        {truncated && !loading ? (
          <p className="empty" style={{ paddingBottom: 0 }}>
            Showing the latest 2,000 operational events. Narrow the date range to look further back.
          </p>
        ) : null}
        {!loading && !error && items.length > 0 ? (
          <RackTableScroll>
            <table>
              <thead>
                <tr>
                  <th>Date &amp; time</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Module</th>
                  <th>Reference</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.id}
                    tabIndex={0}
                    role="button"
                    aria-label={`Open audit event ${item.eventLabel}`}
                    onClick={() => setSelected(item)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelected(item);
                      }
                    }}
                  >
                    <td>{formatLagosDisplayDateTime(item.occurredAt) ?? "—"}</td>
                    <td>{item.actorName}</td>
                    <td>{item.eventLabel}</td>
                    <td>{item.moduleLabel}</td>
                    <td>{item.requestReference ?? "—"}</td>
                    <td>
                      <RackStatus tone={item.outcomeTone}>{item.outcomeLabel}</RackStatus>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </RackTableScroll>
        ) : null}
      </RackDataTable>

      {selected ? (
        <div className="overlay" onClick={() => setSelected(null)} role="presentation">
          <aside className="drawer" onClick={(event) => event.stopPropagation()} aria-label="Audit event details">
            <button
              type="button"
              className="icon-btn close-btn"
              aria-label="Close audit details"
              onClick={() => setSelected(null)}
            >
              <RackIcon name="close" />
            </button>
            <div className="eyebrow">Audit event</div>
            <h2>{selected.eventLabel}</h2>
            <RackStatus tone={selected.outcomeTone}>{selected.outcomeLabel}</RackStatus>
            <div className="event-line">
              <span>
                <RackIcon name="history" />
              </span>
              <div>
                <strong>{formatLagosDisplayDateTime(selected.occurredAt) ?? "—"}</strong>
                <small>Recorded by Rack Centre Visitor Operations</small>
              </div>
            </div>
            <dl className="event-details">
              <dt>Actor</dt>
              <dd>{selected.actorName}</dd>
              <dt>Action</dt>
              <dd>{selected.details}</dd>
              <dt>Module</dt>
              <dd>{selected.moduleLabel}</dd>
              <dt>Reference</dt>
              <dd>
                {selected.requestReference ? (
                  selected.links.find((link) => link.label === "Access request") ? (
                    <Link
                      className="link"
                      href={selected.links.find((link) => link.label === "Access request")!.href}
                    >
                      {selected.requestReference}
                    </Link>
                  ) : (
                    selected.requestReference
                  )
                ) : (
                  "Not recorded"
                )}
              </dd>
              <dt>Outcome</dt>
              <dd>{selected.outcomeLabel}</dd>
              {selected.facts.slice(0, 6).map((fact) => (
                <div key={fact.label}>
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
            {selected.links.length > 0 ? (
              <div className="heading-actions" style={{ marginTop: 18 }}>
                {selected.links.map((link) => (
                  <Link key={link.label} href={link.href} className="outline-btn">
                    {link.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}
    </RackCentreScreen>
  );
}
