"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";

import { RackCentreScreen } from "@/components/rack-centre/screen";
import { PrototypePager } from "@/components/rack-centre/visual";
import { Drawer } from "@/components/ui/drawer";
import { listAuditLog, type AuditLogEntryView, type AuditLogQuery } from "@/lib/api/audit-log";
import { ApiError } from "@/lib/api/client";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import { emptyAuditCopy } from "@/lib/rack-centre/audit-log";

const PAGE_SIZE = 25;

function toIso(day: string, end: boolean) {
  if (!day) {
    return undefined;
  }
  return new Date(`${day}${end ? "T23:59:59.999" : "T00:00:00"}`).toISOString();
}

export function AuditLogPage() {
  const [qInput, setQInput] = useState("");
  const [visitorInput, setVisitorInput] = useState("");
  const [requestInput, setRequestInput] = useState("");
  const [actorInput, setActorInput] = useState("");
  const [q, setQ] = useState("");
  const [visitor, setVisitor] = useState("");
  const [request, setRequest] = useState("");
  const [actor, setActor] = useState("");
  const [event, setEvent] = useState("");
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AuditLogEntryView[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({ audit: 0, visitor: 0, hse: 0, identity: 0 });
  const [events, setEvents] = useState<Array<{ code: string; label: string }>>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AuditLogEntryView | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(qInput.trim());
      setVisitor(visitorInput.trim());
      setRequest(requestInput.trim());
      setActor(actorInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [qInput, visitorInput, requestInput, actorInput]);

  const query = useCallback((): AuditLogQuery => {
    return {
      q: q || undefined,
      visitor: visitor || undefined,
      request: request || undefined,
      actor: actor || undefined,
      event: event || undefined,
      status: status || undefined,
      dateFrom: toIso(dateFrom, false),
      dateTo: toIso(dateTo, true),
      page,
    };
  }, [q, visitor, request, actor, event, status, dateFrom, dateTo, page]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAuditLog(query());
      setItems(result.items);
      setTotal(result.total);
      setSummary(result.summary);
      setEvents(result.events);
      setStatuses(result.statuses);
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

  const filtered = Boolean(q || visitor || request || actor || event || status || dateFrom || dateTo);
  const empty = emptyAuditCopy({
    q,
    visitor,
    request,
    actor,
    event,
    status,
    dateFrom,
    dateTo,
  });

  function clearFilters() {
    setQInput("");
    setVisitorInput("");
    setRequestInput("");
    setActorInput("");
    setQ("");
    setVisitor("");
    setRequest("");
    setActor("");
    setEvent("");
    setStatus("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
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
      description="Operational record of visitor, identity, HSE, arrival, departure, approval, and integration activity."
      actions={
        <>
          <button type="button" className="outline-btn" onClick={() => download("csv")}>
            CSV
          </button>
          <button type="button" className="outline-btn" onClick={() => download("xlsx")}>
            Excel
          </button>
          <button type="button" className="outline-btn" onClick={() => void load()} disabled={loading}>
            Refresh
          </button>
        </>
      }
    >
      <div className="page-stack">
        <div className="metrics">
          <SummaryCard label="Audit events today" value={summary.audit} />
          <SummaryCard label="Visitor events today" value={summary.visitor} />
          <SummaryCard label="HSE events today" value={summary.hse} />
          <SummaryCard label="Identity events today" value={summary.identity} />
        </div>

        <section className="panel access-register audit-register">
          <div className="toolbar">
            <div>
              <h2 className="table-title">Audit register</h2>
              <p className="table-subtitle">
                {total === 0 ? "No events in view" : `${total} events`}
              </p>
            </div>
            {filtered ? (
              <button type="button" className="outline-btn" onClick={clearFilters}>
                Clear
              </button>
            ) : null}
          </div>
          <div className="filter-group request-filters audit-filters">
            <label className="search-box">
              <Search size={15} aria-hidden />
              <input
                value={qInput}
                onChange={(input) => setQInput(input.target.value)}
                placeholder="Search visitor, request, actor, or event"
                aria-label="Search the audit log"
              />
            </label>
            <label className="field">
              From
              <input
                type="date"
                aria-label="Date from"
                value={dateFrom}
                onChange={(input) => {
                  setDateFrom(input.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className="field">
              To
              <input
                type="date"
                aria-label="Date to"
                value={dateTo}
                onChange={(input) => {
                  setDateTo(input.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label className="field">
              Event type
              <select
                aria-label="Event type"
                value={event}
                onChange={(input) => {
                  setEvent(input.target.value);
                  setPage(1);
                }}
              >
                <option value="">All events</option>
                {events.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Visitor
              <input
                aria-label="Visitor name"
                value={visitorInput}
                onChange={(input) => setVisitorInput(input.target.value)}
                placeholder="Visitor name"
              />
            </label>
            <label className="field">
              Access request
              <input
                aria-label="Access request reference"
                value={requestInput}
                onChange={(input) => setRequestInput(input.target.value)}
                placeholder="Request reference"
              />
            </label>
            <label className="field">
              Actor
              <input
                aria-label="Actor"
                value={actorInput}
                onChange={(input) => setActorInput(input.target.value)}
                placeholder="Who acted"
              />
            </label>
            <label className="field">
              Status
              <select
                aria-label="Status"
                value={status}
                onChange={(input) => {
                  setStatus(input.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                {statuses.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {truncated ? (
            <p className="table-subtitle">
              Showing the latest 2,000 operational events. Narrow the date range to look further back.
            </p>
          ) : null}
          {loading ? <p className="empty">Loading the audit log…</p> : null}
          {!loading && error ? (
            <p className="notice alert" role="alert">
              {error}{" "}
              <button type="button" className="text-action" onClick={() => void load()}>
                Retry
              </button>
            </p>
          ) : null}
          {!loading && !error && items.length === 0 ? (
            <div className="rc-empty">
              <strong>{empty.title}</strong>
              <p>{empty.body}</p>
            </div>
          ) : null}
          {!loading && !error && items.length > 0 ? (
            <>
              <div className="table-wrap table-fit">
                <table>
                  <thead>
                    <tr>
                      <th>Date / Time</th>
                      <th>Event</th>
                      <th>Visitor</th>
                      <th>Access Request</th>
                      <th>Actor</th>
                      <th>Details</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr
                        key={item.id}
                        className={selected?.id === item.id ? "clickable is-selected" : "clickable"}
                        onClick={() => setSelected(item)}
                      >
                        <td>{formatDisplayDateTime(item.occurredAt) ?? ""}</td>
                        <td>{item.eventLabel}</td>
                        <td>{item.visitorName ?? ""}</td>
                        <td>{item.requestReference ?? ""}</td>
                        <td>{item.actorName}</td>
                        <td>
                          <span className="rc-clamp">{item.details}</span>
                        </td>
                        <td>
                          <span className={`badge ${item.tone}`.trim()}>
                            <span className="badge-dot" />
                            {item.status}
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
      </div>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        overlayClassName="rc-workspace-drawer"
        title={selected?.eventLabel ?? "Audit event"}
        header={
          selected ? (
            <div className="audit-detail rc-detail-head">
              <p className="eyebrow">{selected.categoryLabel}</p>
              <h2>{selected.eventLabel}</h2>
            </div>
          ) : null
        }
      >
        {selected ? (
          <div key={selected.id} className="rc-panel-swap audit-detail">
            <dl className="rc-fields">
              <dt>Event</dt>
              <dd>{selected.eventLabel}</dd>
              <dt>Date / Time</dt>
              <dd>{formatDisplayDateTime(selected.occurredAt) ?? ""}</dd>
              <dt>Visitor</dt>
              <dd>{selected.visitorName ?? "Not recorded"}</dd>
              <dt>Access request reference</dt>
              <dd>{selected.requestReference ?? "Not recorded"}</dd>
              <dt>Actor</dt>
              <dd>{selected.actorName}</dd>
              <dt>Status</dt>
              <dd>
                <span className={`badge ${selected.tone}`.trim()}>
                  <span className="badge-dot" />
                  {selected.status}
                </span>
              </dd>
              <dt>Details</dt>
              <dd>{selected.details}</dd>
            </dl>
            <h3>Metadata</h3>
            {selected.facts.length === 0 ? (
              <p className="table-subtitle">No extra detail was recorded for this event.</p>
            ) : (
              <dl className="rc-fields">
                {selected.facts.map((fact) => (
                  <div key={fact.label}>
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <h3>Related records</h3>
            {selected.links.length === 0 ? (
              <p className="table-subtitle">No related records are available for this event.</p>
            ) : (
              <div className="heading-actions">
                {selected.links.map((link) => (
                  <Link key={link.label} href={link.href} className="outline-btn">
                    {link.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </Drawer>
    </RackCentreScreen>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
      </div>
      <div className="metric-value">{value}</div>
    </article>
  );
}
