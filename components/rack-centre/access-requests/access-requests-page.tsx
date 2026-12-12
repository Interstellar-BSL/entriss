"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { LagosDateField } from "@/components/rack-centre/access-requests/lagos-date-field";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { calendarRangeError, lagosDayBoundIso } from "@/lib/rack-centre/lagos-calendar-day";
import { formatRequestWindow, requestWindowStatus } from "@/lib/rack-centre/request-window-status";
import {
  downloadAccessRequests,
  listAccessRequests,
  type AccessRequestSummary,
} from "@/lib/api/access-requests";
import { ApiError } from "@/lib/api/client";

import "./access-requests.css";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 300;
const LIST_MEMORY_KEY = "rack-centre.access-requests.list";

type ListMemory = {
  searchInput: string;
  query: string;
  phase: Phase;
  location: string;
  dateFrom: string;
  dateTo: string;
  page: number;
};

function readListMemory(): ListMemory | null {
  try {
    const raw = sessionStorage.getItem(LIST_MEMORY_KEY);
    if (!raw) {
      return null;
    }
    const value = JSON.parse(raw) as Partial<ListMemory>;
    const phase = value.phase === "active" || value.phase === "upcoming" || value.phase === "expired" ? value.phase : "";
    const page = Number(value.page);
    return {
      searchInput: typeof value.searchInput === "string" ? value.searchInput : "",
      query: typeof value.query === "string" ? value.query : "",
      phase,
      location: typeof value.location === "string" ? value.location : "",
      dateFrom: typeof value.dateFrom === "string" ? value.dateFrom : "",
      dateTo: typeof value.dateTo === "string" ? value.dateTo : "",
      page: Number.isInteger(page) && page > 0 ? page : 1,
    };
  } catch {
    return null;
  }
}

type Phase = "" | "active" | "upcoming" | "expired";

const PHASES = [
  ["active", "Active"],
  ["upcoming", "Upcoming"],
  ["expired", "Expired"],
  ["", "All requests"],
] as const;

export function AccessRequestsPage() {
  const router = useRouter();
  const filterId = useId();
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const startDateRef = useRef<HTMLButtonElement>(null);
  const requestId = useRef(0);
  const queryRef = useRef("");
  const [items, setItems] = useState<AccessRequestSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [phase, setPhase] = useState<Phase>("");
  const [location, setLocation] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draftPhase, setDraftPhase] = useState<Phase>("");
  const [draftLocation, setDraftLocation] = useState("");
  const [draftFrom, setDraftFrom] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const [openPicker, setOpenPicker] = useState<"from" | "to" | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [listReady, setListReady] = useState(false);

  useEffect(() => {
    const saved = readListMemory();
    if (saved) {
      queryRef.current = saved.query;
      setSearchInput(saved.searchInput);
      setQuery(saved.query);
      setPhase(saved.phase);
      setLocation(saved.location);
      setDateFrom(saved.dateFrom);
      setDateTo(saved.dateTo);
      setPage(saved.page);
    }
    setListReady(true);
  }, []);

  useEffect(() => {
    if (!listReady) {
      return;
    }
    sessionStorage.setItem(
      LIST_MEMORY_KEY,
      JSON.stringify({
        searchInput,
        query,
        phase,
        location,
        dateFrom,
        dateTo,
        page,
      }),
    );
  }, [listReady, searchInput, query, phase, location, dateFrom, dateTo, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      if (queryRef.current === next) {
        return;
      }
      queryRef.current = next;
      setQuery(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    const id = requestId.current + 1;
    requestId.current = id;
    setLoading(true);
    setError(null);
    try {
      const result = await listAccessRequests({
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        q: query || undefined,
        dateFrom: lagosDayBoundIso(dateFrom, false),
        dateTo: lagosDayBoundIso(dateTo, true),
        phase: phase || undefined,
        location: location || undefined,
      });
      if (requestId.current !== id) {
        return;
      }
      setItems(result.items);
      setTotal(result.pagination.total);
    } catch (err) {
      if (requestId.current !== id) {
        return;
      }
      setError(err instanceof ApiError ? err.message : "Could not load access requests.");
    } finally {
      if (requestId.current === id) {
        setLoading(false);
      }
    }
  }, [page, query, dateFrom, dateTo, phase, location]);

  useEffect(() => {
    if (!listReady) {
      return;
    }
    void load();
  }, [listReady, load]);

  useEffect(() => {
    if (!filtersOpen) {
      return;
    }
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () =>
      dialog
        ? [
            ...dialog.querySelectorAll<HTMLElement>(
              "button:not([disabled]), select, input, [href], [tabindex]:not([tabindex='-1'])",
            ),
          ].filter((element) => element.tabIndex !== -1)
        : [];
    focusable()[0]?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpenPicker(null);
        setDateError(null);
        setFiltersOpen(false);
        return;
      }
      if (event.key !== "Tab" || !dialog) {
        return;
      }
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      filtersButtonRef.current?.focus();
    };
  }, [filtersOpen]);

  const filtersActive = Boolean(phase || location || dateFrom || dateTo);
  const currentPage = page;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  function openFilters() {
    setDraftPhase(phase);
    setDraftLocation(location);
    setDraftFrom(dateFrom);
    setDraftTo(dateTo);
    setDateError(null);
    setOpenPicker(null);
    setFiltersOpen(true);
  }

  function closeFilters() {
    setDateError(null);
    setOpenPicker(null);
    setFiltersOpen(false);
  }

  function applyFilters() {
    const rangeError = calendarRangeError(draftFrom, draftTo);
    if (rangeError) {
      setDateError(rangeError);
      setOpenPicker(null);
      startDateRef.current?.focus();
      return;
    }
    setDateError(null);
    setPhase(draftPhase);
    setLocation(draftLocation.trim());
    setDateFrom(draftFrom);
    setDateTo(draftTo);
    setOpenPicker(null);
    setPage(1);
    setFiltersOpen(false);
  }

  function clearFilters() {
    setDraftPhase("");
    setDraftLocation("");
    setDraftFrom("");
    setDraftTo("");
    setPhase("");
    setLocation("");
    setDateFrom("");
    setDateTo("");
    setDateError(null);
    setOpenPicker(null);
    setPage(1);
    setFiltersOpen(false);
  }

  async function download() {
    if (exporting) {
      return;
    }
    setExporting(true);
    setExportError(null);
    try {
      await downloadAccessRequests({
        q: query || undefined,
        dateFrom: lagosDayBoundIso(dateFrom, false),
        dateTo: lagosDayBoundIso(dateTo, true),
        phase: phase || undefined,
        location: location || undefined,
      });
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : "Could not export access requests.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="access-requests">
      <div className="page-head">
        <div>
          <div className="eyebrow">Visitor Operations</div>
          <h1>Access Requests</h1>
        </div>
        <button type="button" className="btn primary" onClick={() => void load()} aria-busy={loading}>
          <RackIcon name="refresh" />
          Refresh
        </button>
      </div>

      <div className="segmented" role="tablist" aria-label="Request window">
        {PHASES.map(([value, label]) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={phase === value}
            className={phase === value ? "active" : undefined}
            onClick={() => {
              setPhase(value);
              setDraftPhase(value);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="panel table-panel">
        <div className="toolbar">
          <label className="search">
            <RackIcon name="search" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search request or company"
              aria-label="Search by request reference or company"
            />
          </label>
          <div className="filter-anchor">
            <button
              type="button"
              className="btn"
              ref={filtersButtonRef}
              aria-expanded={filtersOpen}
              aria-controls={filterId}
              aria-haspopup="dialog"
              onClick={openFilters}
            >
              <RackIcon name="filter" size={16} />
              Filters
              {filtersActive ? <span className="filter-dot" aria-hidden /> : null}
            </button>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Download access requests"
            aria-busy={exporting}
            onClick={() => void download()}
          >
            <RackIcon name="download" size={16} />
          </button>
        </div>

        {exportError ? (
          <p className="notice alert" role="alert">
            {exportError}
          </p>
        ) : null}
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
            {query || filtersActive
              ? "No access requests match those filters."
              : "Imported requests will appear here."}
          </p>
        ) : null}
        {!loading && !error && items.length > 0 ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Request reference</th>
                    <th>Company</th>
                    <th>Location</th>
                    <th>Access window</th>
                    <th>Visitors</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const href = `/access-requests/${item.id}`;
                    const reference = item.reference?.trim() || item.odooId;
                    const status = requestWindowStatus(item);
                    return (
                      <tr key={item.id} onClick={() => router.push(href)}>
                        <td>
                          <Link href={href} onClick={(event) => event.stopPropagation()}>
                            <strong className="link">{reference}</strong>
                          </Link>
                        </td>
                        <td>{item.companyName?.trim() || "Company not specified"}</td>
                        <td>{item.locationCode?.trim() || "Location not specified"}</td>
                        <td>{formatRequestWindow(item.windowStart, item.windowEnd)}</td>
                        <td>
                          {item.originalVisitorCount} / {item.visitorCount} registered
                        </td>
                        <td>
                          <span className={`status ${status.tone}`.trim()}>
                            <i />
                            {status.label}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="more"
                            aria-label={`Open ${reference}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              router.push(href);
                            }}
                          >
                            •••
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-pager">
              <span className="pager-summary">
                <span className="pager-full">
                  Page {currentPage} of {totalPages} · {from}–{to} of {total}
                </span>
                <span className="pager-compact">
                  {currentPage} of {totalPages}
                </span>
              </span>
              <span className="heading-actions">
                <button
                  type="button"
                  className="btn pager-word"
                  aria-label="Previous page"
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="icon-btn pager-icon pager-prev"
                  aria-label="Previous page"
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  <RackIcon name="chevron" size={16} />
                </button>
                <button
                  type="button"
                  className="btn pager-word"
                  aria-label="Next page"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </button>
                <button
                  type="button"
                  className="icon-btn pager-icon pager-next"
                  aria-label="Next page"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  <RackIcon name="chevron" size={16} />
                </button>
              </span>
            </div>
          </>
        ) : null}
      </section>
      {filtersOpen ? (
        <div
          className="filter-scrim"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeFilters();
            }
          }}
        >
          <div
            className="filter-dialog"
            id={filterId}
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${filterId}-title`}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <h2 id={`${filterId}-title`}>Filter Access Requests</h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                applyFilters();
              }}
            >
              <div className="filter-grid">
                <label>
                  Request Status
                  <select
                    value={draftPhase}
                    onChange={(event) => setDraftPhase(event.target.value as Phase)}
                  >
                    <option value="">All requests</option>
                    <option value="active">Active</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="expired">Expired</option>
                  </select>
                </label>
                <label>
                  Location
                  <input
                    value={draftLocation}
                    maxLength={20}
                    onChange={(event) => setDraftLocation(event.target.value)}
                    placeholder="Location code"
                  />
                </label>
                <LagosDateField
                  label="Start Date"
                  value={draftFrom}
                  open={openPicker === "from"}
                  invalid={Boolean(dateError)}
                  describedBy={dateError ? `${filterId}-date-error` : undefined}
                  triggerRef={startDateRef}
                  onOpenChange={(next) => setOpenPicker(next ? "from" : null)}
                  onChange={(value) => {
                    setDraftFrom(value);
                    setDateError(null);
                  }}
                />
                <LagosDateField
                  label="End Date"
                  value={draftTo}
                  open={openPicker === "to"}
                  invalid={Boolean(dateError)}
                  describedBy={dateError ? `${filterId}-date-error` : undefined}
                  onOpenChange={(next) => setOpenPicker(next ? "to" : null)}
                  onChange={(value) => {
                    setDraftTo(value);
                    setDateError(null);
                  }}
                />
              </div>
              {dateError ? (
                <p className="filter-error" id={`${filterId}-date-error`} role="alert">
                  {dateError}
                </p>
              ) : null}
              <div className="filter-actions">
                <button type="button" className="btn" onClick={clearFilters}>
                  Clear Filters
                </button>
                <div className="filter-actions-end">
                  <button type="button" className="btn" onClick={closeFilters}>
                    Cancel
                  </button>
                  <button type="submit" className="btn primary">
                    Apply Filters
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
