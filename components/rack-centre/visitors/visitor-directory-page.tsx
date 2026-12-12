"use client";

import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { LagosDateField } from "@/components/rack-centre/access-requests/lagos-date-field";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { initials } from "@/components/rack-centre/visual";
import { ApiError } from "@/lib/api/client";
import {
  downloadVisitorDirectory,
  listVisitorDirectory,
  type DirectoryVisitorRecord,
} from "@/lib/api/visitors";
import { calendarRangeError, lagosDayBoundIso } from "@/lib/rack-centre/lagos-calendar-day";
import { hseBadge, identityCompliance } from "@/lib/rack-centre/visitor-compliance";
import { PERMISSIONS } from "@/lib/rbac/permissions";

import "@/components/rack-centre/access-requests/access-requests.css";
import "./visitor-directory.css";

const PAGE_SIZE = 25;
const SEARCH_DEBOUNCE_MS = 200;
const LIST_MEMORY_KEY = "rack-centre.visitor-directory.list";

type IdentityFilter = DirectoryVisitorRecord["identityStatus"] | "";
type HseFilter = DirectoryVisitorRecord["hseStatus"] | "";

function isIdentity(value: unknown): value is IdentityFilter {
  return value === "" || value === "Not started" || value === "Pending" || value === "Verified" || value === "Failed" || value === "Manual review";
}

function isHse(value: unknown): value is HseFilter {
  return value === "" || value === "Not started" || value === "Pending" || value === "Valid" || value === "Expiring soon" || value === "Expired";
}

export function VisitorDirectoryPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const visitorParam = searchParams.get("visitor");
  const { data: session } = useSession();
  const permissions = session?.user?.permissions ?? [];
  const canRegister =
    permissions.includes(PERMISSIONS.ACCESS_REQUEST_READ) &&
    permissions.includes(PERMISSIONS.VISITOR_CREATE);

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [query, setQuery] = useState(urlQuery.trim());
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [identity, setIdentity] = useState<IdentityFilter>("");
  const [hse, setHse] = useState<HseFilter>("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [draftName, setDraftName] = useState("");
  const [draftCompany, setDraftCompany] = useState("");
  const [draftIdentity, setDraftIdentity] = useState<IdentityFilter>("");
  const [draftHse, setDraftHse] = useState<HseFilter>("");
  const [draftFrom, setDraftFrom] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const [dateError, setDateError] = useState<string | null>(null);
  const [openPicker, setOpenPicker] = useState<"from" | "to" | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<DirectoryVisitorRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [listReady, setListReady] = useState(false);

  const requestId = useRef(0);
  const queryRef = useRef(urlQuery.trim());
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const startDateRef = useRef<HTMLButtonElement>(null);
  const filterId = useId();

  useEffect(() => {
    if (visitorParam) {
      router.replace(`/visitors/${visitorParam}`);
      return;
    }
    try {
      const raw = sessionStorage.getItem(LIST_MEMORY_KEY);
      if (raw && !urlQuery) {
        const saved = JSON.parse(raw) as Partial<{
          searchInput: string;
          query: string;
          name: string;
          company: string;
          identity: IdentityFilter;
          hse: HseFilter;
          dateFrom: string;
          dateTo: string;
          page: number;
        }>;
        const nextQuery = typeof saved.query === "string" ? saved.query : "";
        queryRef.current = nextQuery;
        setSearchInput(typeof saved.searchInput === "string" ? saved.searchInput : "");
        setQuery(nextQuery);
        setName(typeof saved.name === "string" ? saved.name : "");
        setCompany(typeof saved.company === "string" ? saved.company : "");
        setIdentity(isIdentity(saved.identity) ? saved.identity : "");
        setHse(isHse(saved.hse) ? saved.hse : "");
        setDateFrom(typeof saved.dateFrom === "string" ? saved.dateFrom : "");
        setDateTo(typeof saved.dateTo === "string" ? saved.dateTo : "");
        setPage(Number.isInteger(saved.page) && (saved.page ?? 0) > 0 ? saved.page ?? 1 : 1);
      }
    } catch {
      sessionStorage.removeItem(LIST_MEMORY_KEY);
    }
    setListReady(true);
  }, [router, urlQuery, visitorParam]);

  useEffect(() => {
    if (!listReady) {
      return;
    }
    sessionStorage.setItem(
      LIST_MEMORY_KEY,
      JSON.stringify({ searchInput, query, name, company, identity, hse, dateFrom, dateTo, page }),
    );
  }, [listReady, searchInput, query, name, company, identity, hse, dateFrom, dateTo, page]);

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
      const result = await listVisitorDirectory({
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
        q: query || undefined,
        name: name || undefined,
        company: company || undefined,
        identity: identity || undefined,
        hse: hse || undefined,
        dateFrom: lagosDayBoundIso(dateFrom, false),
        dateTo: lagosDayBoundIso(dateTo, true),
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
      setError(err instanceof ApiError ? err.message : "Could not load visitors.");
    } finally {
      if (requestId.current === id) {
        setLoading(false);
      }
    }
  }, [page, query, name, company, identity, hse, dateFrom, dateTo]);

  useEffect(() => {
    if (!listReady || visitorParam) {
      return;
    }
    void load();
  }, [listReady, load, visitorParam]);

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
      const nodes = focusable();
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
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

  const filtersActive = Boolean(name || company || identity || hse || dateFrom || dateTo);
  const currentPage = page;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);

  function openFilters() {
    setDraftName(name);
    setDraftCompany(company);
    setDraftIdentity(identity);
    setDraftHse(hse);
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
    setName(draftName.trim());
    setCompany(draftCompany.trim());
    setIdentity(draftIdentity);
    setHse(draftHse);
    setDateFrom(draftFrom);
    setDateTo(draftTo);
    setOpenPicker(null);
    setPage(1);
    setFiltersOpen(false);
  }

  function clearFilters() {
    setDraftName("");
    setDraftCompany("");
    setDraftIdentity("");
    setDraftHse("");
    setDraftFrom("");
    setDraftTo("");
    setName("");
    setCompany("");
    setIdentity("");
    setHse("");
    setDateFrom("");
    setDateTo("");
    setDateError(null);
    setOpenPicker(null);
    setPage(1);
    setFiltersOpen(false);
  }

  function openVisitor(visitor: DirectoryVisitorRecord) {
    router.push(`/visitors/${visitor.id}`);
  }

  async function download() {
    if (exporting) {
      return;
    }
    setExporting(true);
    setExportError(null);
    try {
      await downloadVisitorDirectory({
        q: query || undefined,
        name: name || undefined,
        company: company || undefined,
        identity: identity || undefined,
        hse: hse || undefined,
        dateFrom: lagosDayBoundIso(dateFrom, false),
        dateTo: lagosDayBoundIso(dateTo, true),
      });
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : "Could not export visitors.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="visitor-directory">
      <RackCentreScreen
        section="Visitor Operations"
        title="Visitor Directory"
        actions={
          <button
            type="button"
            className="btn primary"
            disabled={!canRegister}
            title={canRegister ? undefined : "You do not have permission to register visitors."}
            onClick={() => {
              if (canRegister) {
                router.push("/access-requests/batch");
              }
            }}
          >
            <RackIcon name="plus" size={16} />
            Register visitor
          </button>
        }
      >
        <section className="panel table-panel">
          <div className="toolbar">
            <label className="search">
              <RackIcon name="search" />
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search visitors by name, email or company"
                aria-label="Search visitors by name, email or company"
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
              aria-label="Download visitors"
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

          {loading ? <p className="empty">Loading visitors…</p> : null}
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
              {query || filtersActive ? "No visitors match those filters." : "No visitors yet."}
            </p>
          ) : null}
          {!loading && !error && items.length > 0 ? (
            <>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Visitor</th>
                      <th>Company</th>
                      <th>Identity status</th>
                      <th>HSE status</th>
                      <th>Last visit</th>
                      <th>Visit count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((visitor) => {
                      const fullName = `${visitor.firstName} ${visitor.lastName}`.trim();
                      const identityBadge = identityCompliance(visitor.identityStatus);
                      const hseStatus = hseBadge(visitor.hseStatus);
                      return (
                        <tr
                          key={visitor.id}
                          tabIndex={0}
                          role="button"
                          aria-label={`Open ${fullName}`}
                          onClick={() => openVisitor(visitor)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openVisitor(visitor);
                            }
                          }}
                        >
                          <td>
                            <span className="person">
                              <span className="avatar sm">
                                {visitor.photoUrl ? (
                                  <img src={visitor.photoUrl} alt="" />
                                ) : (
                                  initials(fullName)
                                )}
                              </span>
                              <strong>{fullName}</strong>
                            </span>
                          </td>
                          <td>{visitor.company?.trim() || "Company not specified"}</td>
                          <td>
                            <span className={`status ${identityBadge.tone}`.trim()}>
                              <i />
                              {identityBadge.label}
                            </span>
                          </td>
                          <td>
                            <span className={`status ${hseStatus.tone}`.trim()}>
                              <i />
                              {hseStatus.label}
                            </span>
                          </td>
                          <td>{visitor.lastVisit}</td>
                          <td>{visitor.visitCount}</td>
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
      </RackCentreScreen>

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
            <h2 id={`${filterId}-title`}>Filter Visitors</h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                applyFilters();
              }}
            >
              <div className="filter-grid">
                <label>
                  Visitor name
                  <input
                    value={draftName}
                    maxLength={200}
                    onChange={(event) => setDraftName(event.target.value)}
                  />
                </label>
                <label>
                  Company
                  <input
                    value={draftCompany}
                    maxLength={200}
                    onChange={(event) => setDraftCompany(event.target.value)}
                  />
                </label>
                <label>
                  Identity status
                  <select
                    value={draftIdentity}
                    onChange={(event) => setDraftIdentity(event.target.value as IdentityFilter)}
                  >
                    <option value="">All</option>
                    <option value="Verified">Verified</option>
                    <option value="Not started">Not started</option>
                    <option value="Pending">Pending</option>
                    <option value="Failed">Failed</option>
                    <option value="Manual review">Manual review</option>
                  </select>
                </label>
                <label>
                  HSE status
                  <select
                    value={draftHse}
                    onChange={(event) => setDraftHse(event.target.value as HseFilter)}
                  >
                    <option value="">All</option>
                    <option value="Valid">Valid</option>
                    <option value="Expiring soon">Expiring soon</option>
                    <option value="Expired">Expired</option>
                    <option value="Pending">Pending</option>
                    <option value="Not started">Not started</option>
                  </select>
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
