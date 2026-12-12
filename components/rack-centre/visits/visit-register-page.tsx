"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { LagosDateField } from "@/components/rack-centre/access-requests/lagos-date-field";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { initials } from "@/components/rack-centre/visual";
import { ApiError } from "@/lib/api/client";
import {
  downloadVisitRegister,
  listVisitRegister,
  type VisitRegisterCategory,
  type VisitRegisterRow,
} from "@/lib/api/visits";
import { calendarRangeError, lagosDayBoundIso } from "@/lib/rack-centre/lagos-calendar-day";
import type { VisitStatus } from "@prisma/client";

import "@/components/rack-centre/access-requests/access-requests.css";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 200;
const LIST_MEMORY_KEY = "rack-centre.visits.list";

const CATEGORIES: Array<{ id: VisitRegisterCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "onsite", label: "Currently Onsite" },
  { id: "expected", label: "Expected Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "expired", label: "Expired" },
];

const STATUS_OPTIONS: Array<{ value: VisitStatus | ""; label: string }> = [
  { value: "", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "CHECKED_IN", label: "Onsite" },
  { value: "CHECKED_OUT", label: "Checked out" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
];

const EMPTY_COUNTS: Record<VisitRegisterCategory, number> = {
  all: 0,
  onsite: 0,
  expected: 0,
  upcoming: 0,
  completed: 0,
  expired: 0,
};

function isCategory(value: unknown): value is VisitRegisterCategory {
  return CATEGORIES.some((item) => item.id === value);
}

function isStatus(value: unknown): value is VisitStatus | "" {
  return STATUS_OPTIONS.some((item) => item.value === value);
}

function statusTone(label: string) {
  if (label === "Onsite") return "success";
  if (label === "Approved") return "info";
  if (label === "Pending") return "warning";
  if (label === "Rejected" || label === "Cancelled") return "danger";
  return "";
}

export function VisitRegisterPage({ initialVisitId }: { initialVisitId?: string | null }) {
  const router = useRouter();
  const [category, setCategory] = useState<VisitRegisterCategory>("all");
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [company, setCompany] = useState("");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState<VisitStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [draftCompany, setDraftCompany] = useState("");
  const [draftLocation, setDraftLocation] = useState("");
  const [draftStatus, setDraftStatus] = useState<VisitStatus | "">("");
  const [draftFrom, setDraftFrom] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const [dateError, setDateError] = useState<string | null>(null);
  const [openPicker, setOpenPicker] = useState<"from" | "to" | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<VisitRegisterRow[]>([]);
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [listReady, setListReady] = useState(false);
  const requestId = useRef(0);
  const queryRef = useRef("");
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const startDateRef = useRef<HTMLButtonElement>(null);
  const filterId = useId();

  useEffect(() => {
    if (initialVisitId) {
      router.replace(`/visits/${initialVisitId}`);
      return;
    }
    try {
      const raw = sessionStorage.getItem(LIST_MEMORY_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{
          category: VisitRegisterCategory;
          searchInput: string;
          query: string;
          company: string;
          location: string;
          status: VisitStatus | "";
          dateFrom: string;
          dateTo: string;
          page: number;
        }>;
        const nextQuery = typeof saved.query === "string" ? saved.query : "";
        queryRef.current = nextQuery;
        setCategory(isCategory(saved.category) ? saved.category : "all");
        setSearchInput(typeof saved.searchInput === "string" ? saved.searchInput : "");
        setQuery(nextQuery);
        setCompany(typeof saved.company === "string" ? saved.company : "");
        setLocation(typeof saved.location === "string" ? saved.location : "");
        setStatus(isStatus(saved.status) ? saved.status : "");
        setDateFrom(typeof saved.dateFrom === "string" ? saved.dateFrom : "");
        setDateTo(typeof saved.dateTo === "string" ? saved.dateTo : "");
        setPage(Number.isInteger(saved.page) && (saved.page ?? 0) > 0 ? saved.page ?? 1 : 1);
      }
    } catch {
      sessionStorage.removeItem(LIST_MEMORY_KEY);
    }
    setListReady(true);
  }, [initialVisitId, router]);

  useEffect(() => {
    if (!listReady) return;
    sessionStorage.setItem(
      LIST_MEMORY_KEY,
      JSON.stringify({ category, searchInput, query, company, location, status, dateFrom, dateTo, page }),
    );
  }, [listReady, category, searchInput, query, company, location, status, dateFrom, dateTo, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      if (queryRef.current === next) return;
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
      const result = await listVisitRegister({
        category,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        q: query || undefined,
        company: company || undefined,
        location: location || undefined,
        status: status || undefined,
        dateFrom: lagosDayBoundIso(dateFrom, false),
        dateTo: lagosDayBoundIso(dateTo, true),
      });
      if (requestId.current !== id) return;
      setItems(result.items);
      setTotal(result.pagination.total);
      setCounts(result.counts);
    } catch (err) {
      if (requestId.current !== id) return;
      setError(err instanceof ApiError ? err.message : "Could not load visits.");
    } finally {
      if (requestId.current === id) setLoading(false);
    }
  }, [category, page, query, company, location, status, dateFrom, dateTo]);

  useEffect(() => {
    if (!listReady || initialVisitId) return;
    void load();
  }, [listReady, initialVisitId, load]);

  useEffect(() => {
    if (!filtersOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setFiltersOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [filtersOpen]);

  const filtersActive = Boolean(company || location || status || dateFrom || dateTo);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const from = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const to = Math.min(currentPage * PAGE_SIZE, total);

  function openFilters() {
    setDraftCompany(company);
    setDraftLocation(location);
    setDraftStatus(status);
    setDraftFrom(dateFrom);
    setDraftTo(dateTo);
    setDateError(null);
    setOpenPicker(null);
    setFiltersOpen(true);
  }

  function applyFilters() {
    const rangeError = calendarRangeError(draftFrom, draftTo);
    if (rangeError) {
      setDateError(rangeError);
      return;
    }
    setCompany(draftCompany.trim());
    setLocation(draftLocation.trim());
    setStatus(draftStatus);
    setDateFrom(draftFrom);
    setDateTo(draftTo);
    setPage(1);
    setFiltersOpen(false);
  }

  function clearFilters() {
    setDraftCompany("");
    setDraftLocation("");
    setDraftStatus("");
    setDraftFrom("");
    setDraftTo("");
    setCompany("");
    setLocation("");
    setStatus("");
    setDateFrom("");
    setDateTo("");
    setDateError(null);
    setPage(1);
    setFiltersOpen(false);
  }

  async function download() {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      await downloadVisitRegister({
        category,
        q: query || undefined,
        company: company || undefined,
        location: location || undefined,
        status: status || undefined,
        dateFrom: lagosDayBoundIso(dateFrom, false),
        dateTo: lagosDayBoundIso(dateTo, true),
      });
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : "Could not export visits.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="visit-register">
      <RackCentreScreen section="Visitor Operations" title="Visits">
        <div className="segmented wide" role="tablist" aria-label="Visit status">
          {CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              className={category === item.id ? "active" : ""}
              aria-selected={category === item.id}
              onClick={() => {
                setCategory(item.id);
                setPage(1);
              }}
            >
              {item.label}
              <small>{counts[item.id]}</small>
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
                placeholder="Search visitor, request or company"
                aria-label="Search by visitor, request reference or company"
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
              aria-label="Download visits"
              aria-busy={exporting}
              onClick={() => void download()}
            >
              <RackIcon name="download" size={16} />
            </button>
          </div>
          {exportError ? <p className="notice alert" role="alert">{exportError}</p> : null}
          {loading ? <p className="empty">Loading visits…</p> : null}
          {!loading && error ? (
            <p className="notice alert" role="alert">
              {error}{" "}
              <button type="button" className="text-action" onClick={() => void load()}>Retry</button>
            </p>
          ) : null}
          {!loading && !error && items.length === 0 ? (
            <p className="empty">No visits match this status.</p>
          ) : null}
          {!loading && !error && items.length > 0 ? (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Visitor</th>
                      <th>Request reference</th>
                      <th>Company</th>
                      <th>Access window</th>
                      <th>Location</th>
                      <th>Visit status</th>
                      <th>Check-in</th>
                      <th>Check-out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((visit) => (
                      <tr
                        key={visit.id}
                        tabIndex={0}
                        role="button"
                        aria-label={`Open ${visit.visitor}`}
                        onClick={() => router.push(`/visits/${visit.id}`)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") router.push(`/visits/${visit.id}`);
                        }}
                      >
                        <td>
                          <span className="person">
                            <span className="avatar sm">
                              {visit.photoUrl ? <img src={visit.photoUrl} alt="" /> : initials(visit.visitor)}
                            </span>
                            <strong>{visit.visitor}</strong>
                          </span>
                        </td>
                        <td>{visit.reference}</td>
                        <td>{visit.company}</td>
                        <td>{visit.window}</td>
                        <td>{visit.location}</td>
                        <td>
                          <span className={`status ${statusTone(visit.status)}`.trim()}>
                            <i />
                            {visit.status}
                          </span>
                        </td>
                        <td>{visit.checkedIn}</td>
                        <td>{visit.checkedOut}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-pager">
                <span className="pager-summary">
                  <span className="pager-full">Page {currentPage} of {totalPages} · {from}–{to} of {total}</span>
                  <span className="pager-compact">{currentPage} of {totalPages}</span>
                </span>
                <span className="heading-actions">
                  <button type="button" className="btn pager-word" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
                  <button type="button" className="icon-btn pager-icon pager-prev" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>
                    <RackIcon name="chevron" size={16} />
                  </button>
                  <button type="button" className="btn pager-word" aria-label="Next page" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next</button>
                  <button type="button" className="icon-btn pager-icon pager-next" aria-label="Next page" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>
                    <RackIcon name="chevron" size={16} />
                  </button>
                </span>
              </div>
            </>
          ) : null}
        </section>
      </RackCentreScreen>
      {filtersOpen ? (
        <div className="filter-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setFiltersOpen(false); }}>
          <div className="filter-dialog" id={filterId} ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={`${filterId}-title`}>
            <h2 id={`${filterId}-title`}>Filter Visits</h2>
            <form onSubmit={(event) => { event.preventDefault(); applyFilters(); }}>
              <div className="filter-grid">
                <label>
                  Company
                  <input value={draftCompany} maxLength={200} onChange={(event) => setDraftCompany(event.target.value)} />
                </label>
                <label>
                  Location
                  <input value={draftLocation} maxLength={200} onChange={(event) => setDraftLocation(event.target.value)} />
                </label>
                <label>
                  Visit status
                  <select value={draftStatus} onChange={(event) => setDraftStatus(event.target.value as VisitStatus | "")}>
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.label} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <span />
                <LagosDateField
                  label="Start Date"
                  value={draftFrom}
                  open={openPicker === "from"}
                  invalid={Boolean(dateError)}
                  describedBy={dateError ? `${filterId}-date-error` : undefined}
                  triggerRef={startDateRef}
                  onOpenChange={(next) => setOpenPicker(next ? "from" : null)}
                  onChange={(value) => { setDraftFrom(value); setDateError(null); }}
                />
                <LagosDateField
                  label="End Date"
                  value={draftTo}
                  open={openPicker === "to"}
                  invalid={Boolean(dateError)}
                  describedBy={dateError ? `${filterId}-date-error` : undefined}
                  onOpenChange={(next) => setOpenPicker(next ? "to" : null)}
                  onChange={(value) => { setDraftTo(value); setDateError(null); }}
                />
              </div>
              {dateError ? <p className="filter-error" id={`${filterId}-date-error`} role="alert">{dateError}</p> : null}
              <div className="filter-actions">
                <button type="button" className="btn" onClick={clearFilters}>Clear Filters</button>
                <div className="filter-actions-end">
                  <button type="button" className="btn" onClick={() => setFiltersOpen(false)}>Cancel</button>
                  <button type="submit" className="btn primary">Apply Filters</button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
