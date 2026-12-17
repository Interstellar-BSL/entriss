"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { LagosDateField } from "@/components/rack-centre/access-requests/lagos-date-field";
import { ReceptionCardAssign } from "@/components/rack-centre/reception/reception-card-assign";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { initials } from "@/components/rack-centre/visual";
import { ApiError } from "@/lib/api/client";
import {
  listReceptionQueue,
  type ReceptionQueueCard,
  type ReceptionQueueResult,
} from "@/lib/api/reception-queue";
import { checkInVisit, checkOutVisit } from "@/lib/api/visits";
import { formatCalendarDay } from "@/lib/rack-centre/lagos-calendar-day";
import { PERMISSIONS } from "@/lib/rbac/permissions";

import "@/components/rack-centre/access-requests/access-requests.css";
import "@/components/rack-centre/reception/reception.css";

const PAGE_SIZE = 9;

type QueueView = "awaiting" | "expected" | "onsite";
type ArrivalFilter = "" | "arrived" | "expected" | "awaiting" | "onsite";

interface QueueFilters {
  arrival: ArrivalFilter;
  identity: string;
  hse: string;
  fingerprint: string;
  location: string;
  arrivalDate: string;
}

const EMPTY_FILTERS: QueueFilters = {
  arrival: "",
  identity: "",
  hse: "",
  fingerprint: "",
  location: "",
  arrivalDate: "",
};

function filtersActive(filters: QueueFilters) {
  return Boolean(
    filters.arrival ||
      filters.identity ||
      filters.hse ||
      filters.fingerprint ||
      filters.location ||
      filters.arrivalDate,
  );
}

function Badge({ label, tone }: { label: string; tone: string }) {
  return (
    <span className={`status ${tone}`.trim()}>
      <i />
      {label}
    </span>
  );
}

export function RackCentreReceptionPage() {
  const router = useRouter();
  const filterId = useId();
  const { data: session } = useSession();
  const permissions = session?.user?.permissions ?? [];
  const canReadVisitors = permissions.includes(PERMISSIONS.VISITOR_READ);
  const canReadRequests = permissions.includes(PERMISSIONS.ACCESS_REQUEST_READ);
  const canCheckIn = permissions.includes(PERMISSIONS.VISIT_CHECK_IN);
  const canCheckOut = permissions.includes(PERMISSIONS.VISIT_CHECK_OUT);

  const [view, setView] = useState<QueueView>("awaiting");
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<QueueFilters>(EMPTY_FILTERS);
  const [draft, setDraft] = useState<QueueFilters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [openPicker, setOpenPicker] = useState(false);
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<ReceptionQueueResult | null>(null);
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "warning" | "danger"; text: string } | null>(null);
  const [busyVisitId, setBusyVisitId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ visitId: string; top: number; left: number } | null>(null);
  const [assignTarget, setAssignTarget] = useState<ReceptionQueueCard | null>(null);
  const requestId = useRef(0);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(searchInput.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const requestKey = `${view}|${offset}|${query}|${filters.arrival}|${filters.identity}|${filters.hse}|${filters.fingerprint}|${filters.location}|${filters.arrivalDate}`;

  const load = useCallback(async () => {
    const id = requestId.current + 1;
    requestId.current = id;
    const key = requestKey;
    setLoading(true);
    setError(null);
    try {
      const page = await listReceptionQueue({
        view,
        limit: PAGE_SIZE,
        offset,
        q: query || undefined,
        arrival: filters.arrival || undefined,
        identity: filters.identity || undefined,
        hse: filters.hse || undefined,
        fingerprint: filters.fingerprint || undefined,
        location: filters.location || undefined,
        arrivalDate: filters.arrivalDate || undefined,
      });
      if (requestId.current === id) {
        setResult(page);
        setSettledKey(key);
      }
    } catch (err) {
      if (requestId.current === id) {
        setResult(null);
        setSettledKey(key);
        setError(err instanceof ApiError ? err.message : "Visitor data is unavailable.");
      }
    } finally {
      if (requestId.current === id) {
        setLoading(false);
      }
    }
  }, [view, offset, query, filters, requestKey]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!filtersOpen) {
      return;
    }
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = () =>
      dialog
        ? [...dialog.querySelectorAll<HTMLElement>("button:not([disabled]), select, input, [href], [tabindex]:not([tabindex='-1'])")].filter(
            (element) => element.tabIndex !== -1,
          )
        : [];
    focusable()[0]?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpenPicker(false);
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

  const closeMenu = useCallback((restoreFocus: boolean) => {
    const trigger = menuTriggerRef.current;
    setMenu(null);
    if (restoreFocus) {
      trigger?.focus();
    }
  }, []);

  useEffect(() => {
    if (!menu) {
      return;
    }
    const menuItems = () =>
      [...(document.getElementById("reception-action-menu")?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
    menuItems()[0]?.focus();
    let arrowAt = 0;
    function onKey(event: KeyboardEvent) {
      const items = menuItems();
      const index = items.indexOf(document.activeElement as HTMLElement);
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu(true);
        return;
      }
      if (items.length === 0) {
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
        event.preventDefault();
        arrowAt = Date.now();
      }
      if (event.key === "ArrowDown") {
        items[index < 0 || index >= items.length - 1 ? 0 : index + 1]?.focus();
      } else if (event.key === "ArrowUp") {
        items[index <= 0 ? items.length - 1 : index - 1]?.focus();
      } else if (event.key === "Home") {
        items[0]?.focus();
      } else if (event.key === "End") {
        items[items.length - 1]?.focus();
      }
    }
    function onPointer(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("[data-reception-menu]")) {
        closeMenu(false);
      }
    }
    function dismiss() {
      if (Date.now() - arrowAt < 300) {
        return;
      }
      closeMenu(false);
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("resize", dismiss);
    window.addEventListener("scroll", dismiss, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("scroll", dismiss, true);
    };
  }, [menu, closeMenu]);

  function openMenu(card: ReceptionQueueCard, trigger: HTMLButtonElement) {
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(220, window.innerWidth - 16);
    const height = 280;
    let left = rect.right - width;
    let top = rect.bottom + 6;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    if (top + height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - height - 6);
    }
    menuTriggerRef.current = trigger;
    setMenu({ visitId: card.visitId, top, left });
  }

  async function confirmProcessing(card: ReceptionQueueCard) {
    if (!canCheckIn) {
      setNotice({ tone: "warning", text: "You do not have permission to check visitors in." });
      return;
    }
    if (!card.confirmAllowed) {
      setNotice({
        tone: "warning",
        text: card.confirmReason ?? "Processing cannot be completed.",
      });
      return;
    }
    setBusyVisitId(card.visitId);
    setNotice(null);
    try {
      const outcome = await checkInVisit(card.visitId, { source: "reception" });
      if (outcome.state === "CHECKED_IN") {
        setNotice({ tone: "success", text: `${card.name} is checked in.` });
        await load();
        return;
      }
      if (outcome.state === "APPROVAL_REQUIRED" || outcome.state === "PENDING") {
        setNotice({
          tone: "warning",
          text: "Staff approval is required before this visit can be checked in.",
        });
        return;
      }
      setNotice({ tone: "warning", text: "Check-in could not be completed." });
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Reception action failed.",
      });
    } finally {
      setBusyVisitId(null);
    }
  }

  async function checkOut(card: ReceptionQueueCard, restoreFocus = false) {
    closeMenu(restoreFocus);
    if (!canCheckOut || !card.canCheckOut) {
      setNotice({ tone: "warning", text: "This visit cannot be checked out." });
      return;
    }
    setBusyVisitId(card.visitId);
    setNotice(null);
    try {
      await checkOutVisit(card.visitId);
      setNotice({ tone: "success", text: `${card.name} is checked out.` });
      await load();
    } catch (err) {
      setNotice({
        tone: "danger",
        text: err instanceof ApiError ? err.message : "Reception action failed.",
      });
    } finally {
      setBusyVisitId(null);
    }
  }

  const metrics = result?.metrics;
  const queueReady = settledKey === requestKey;
  const items = queueReady ? (result?.items ?? []) : [];
  const total = queueReady ? (result?.pagination.total ?? 0) : 0;
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const activeFilters = filtersActive(filters);
  const sectionTitle = view === "awaiting" ? "Awaiting processing" : view === "onsite" ? "Onsite" : "Expected, not arrived";
  const sectionSubtitle =
    view === "awaiting"
      ? "Visitors who have arrived and require reception action"
      : view === "onsite"
        ? "Visitors checked in and not checked out"
        : filters.arrivalDate
          ? `Visitors expected on ${formatCalendarDay(filters.arrivalDate)} who have not arrived`
          : "Visitors expected today who have not arrived";
  const menuCard = items.find((item) => item.visitId === menu?.visitId) ?? null;

  return (
    <div className="rc-reception">
      <RackCentreScreen section="Onsite Operations" title="Reception">
        <div className="metrics-grid compact">
          <Metric label="Expected Visitors" value={metrics?.expected} detail="Window today, including arrived" tone="" icon="file" />
          <Metric label="Arrived Visitors" value={metrics?.arrived} detail={metrics?.arrivedDetail ?? "Checked in today"} tone="green" icon="users" />
          <Metric label="Awaiting Processing" value={metrics?.awaiting} detail="Checked in, action still required" tone="amber" icon="history" />
          <Metric label="Visitors Onsite" value={metrics?.onsite} detail={metrics?.onsiteDetail ?? "None onsite"} tone="blue" icon="file" />
        </div>

        <div className="segmented" role="tablist" aria-label="Reception queue">
          <button
            type="button"
            role="tab"
            className={view === "awaiting" ? "active" : ""}
            aria-selected={view === "awaiting"}
            onClick={() => {
              setView("awaiting");
              setOffset(0);
            }}
          >
            Awaiting Processing
            <small>{result?.counts.awaiting ?? 0}</small>
          </button>
          <button
            type="button"
            role="tab"
            className={view === "expected" ? "active" : ""}
            aria-selected={view === "expected"}
            onClick={() => {
              setView("expected");
              setOffset(0);
            }}
          >
            Not arrived
            <small>{result?.counts.expected ?? 0}</small>
          </button>
          <button
            type="button"
            role="tab"
            className={view === "onsite" ? "active" : ""}
            aria-selected={view === "onsite"}
            onClick={() => {
              setView("onsite");
              setOffset(0);
            }}
          >
            Onsite
            <small>{result?.counts.onsite ?? 0}</small>
          </button>
        </div>

        <div className="section-title">
          <div>
            <h2>{sectionTitle}</h2>
            <p>{sectionSubtitle}</p>
          </div>
          {result ? (
            <Badge label={result.systemsLabel} tone={result.systemsTone} />
          ) : (
            <Badge label="Checking access control" tone="warning" />
          )}
        </div>

        <div className="toolbar queue-toolbar">
          <label className="search">
            <RackIcon name="search" />
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search name, company or reference"
              aria-label="Search by visitor name, company, or access request reference"
            />
          </label>
          <button
            type="button"
            className="btn"
            ref={filtersButtonRef}
            aria-expanded={filtersOpen}
            aria-controls={filterId}
            aria-haspopup="dialog"
            onClick={() => {
              setDraft(filters);
              setOpenPicker(false);
              setFiltersOpen(true);
            }}
          >
            <RackIcon name="filter" size={16} />
            Filters
            {activeFilters ? <span className="filter-dot" aria-hidden /> : null}
          </button>
        </div>

        {notice ? (
          <p className={`queue-alert ${notice.tone}`} role="alert">
            {notice.text}
          </p>
        ) : null}
        {error ? (
          <p className="queue-alert danger" role="alert">
            Visitor data is unavailable. {error}{" "}
            <button type="button" className="text-btn" onClick={() => void load()}>
              Retry
            </button>
          </p>
        ) : null}

        {!queueReady && !error ? <p className="empty">Loading reception…</p> : null}
        {queueReady && !error && items.length === 0 && !loading ? (
          <p className="empty">
            {query || activeFilters
              ? "No visitors match those filters."
              : view === "awaiting"
                ? `No visitors awaiting processing.${(result?.counts.expected ?? 0) > 0 ? ` ${result?.counts.expected} visitors are expected and have not arrived.` : ""}`
                : view === "onsite"
                  ? "No visitors are currently onsite."
                  : "No visitors are expected for this day."}
          </p>
        ) : null}

        <div className="processing-grid">
          {items.map((card) => (
            <article className="processing-card" key={card.visitId}>
              <div className="processing-head">
                <span className="avatar lg">
                  {card.photoUrl ? <img src={card.photoUrl} alt="" /> : initials(card.name)}
                </span>
                <div>
                  <Badge label={card.arrivalLabel} tone={card.arrivalTone} />
                  <h3>
                    {canReadVisitors ? (
                      <Link href={`/visitors/${card.visitorId}`}>{card.name}</Link>
                    ) : (
                      card.name
                    )}
                  </h3>
                  <p>{card.company || "Company not specified"}</p>
                </div>
                <button
                  type="button"
                  className="more"
                  data-reception-menu=""
                  aria-label={`Actions for ${card.name}`}
                  aria-haspopup="menu"
                  aria-expanded={menu?.visitId === card.visitId}
                  aria-controls={menu?.visitId === card.visitId ? "reception-action-menu" : undefined}
                  onClick={(event) => {
                    if (menu?.visitId === card.visitId) {
                      closeMenu(true);
                      return;
                    }
                    openMenu(card, event.currentTarget);
                  }}
                >
                  •••
                </button>
              </div>
              <div className="destination">
                <RackIcon name="building" />
                <DestinationText value={card.destination} />
                <div>
                  <span>Access window</span>
                  <strong>{card.accessWindow}</strong>
                </div>
              </div>
              <div className="status-trio">
                <div>
                  <span>Identity</span>
                  <Badge label={card.identityLabel} tone={card.identityTone} />
                </div>
                <div>
                  <span>HSE</span>
                  <Badge label={card.hseLabel} tone={card.hseTone} />
                </div>
                <div>
                  <span>FP capture</span>
                  <Badge
                    label={card.fingerprintCaptureLabel ?? "Not started"}
                    tone={card.fingerprintCaptureTone}
                  />
                </div>
                <div>
                  <span>BioStar sync</span>
                  <Badge
                    label={card.biostarSyncLabel ?? "Pending"}
                    tone={card.biostarSyncTone}
                  />
                </div>
                <div>
                  <span>FP enrollment</span>
                  <Badge
                    label={card.fingerprintEnrollmentLabel}
                    tone={card.fingerprintEnrollmentTone}
                  />
                </div>
                {card.biostarUserId ? (
                  <div>
                    <span>BioStar user</span>
                    <Badge label={card.biostarUserId} tone="" />
                  </div>
                ) : null}
                {card.biostarAccessLabel ? (
                  <div>
                    <span>BioStar access</span>
                    <Badge label={card.biostarAccessLabel} tone={card.biostarAccessTone} />
                  </div>
                ) : null}
              </div>
              <div className="card-actions">
                <button
                  type="button"
                  className="btn primary"
                  aria-label={`View visitor profile for ${card.name}`}
                  disabled={!canReadVisitors}
                  onClick={() => {
                    if (canReadVisitors) {
                      router.push(`/visitors/${card.visitorId}`);
                    }
                  }}
                >
                  View
                </button>
                {card.canCheckOut ? null : (
                  <button
                    type="button"
                    className="btn"
                    aria-label={`Confirm visitor processing for ${card.name}`}
                    disabled={busyVisitId === card.visitId}
                    onClick={() => void confirmProcessing(card)}
                  >
                    Confirm
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>

        {total > PAGE_SIZE ? (
          <div className="table-pager">
            <span className="pager-summary">
              <span className="pager-full">
                Page {currentPage} of {totalPages}
              </span>
              <span className="pager-compact">
                {currentPage} of {totalPages}
              </span>
            </span>
            <span className="heading-actions">
              <button type="button" className="btn pager-word" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setOffset(offset - PAGE_SIZE)}>
                Previous
              </button>
              <button type="button" className="icon-btn pager-icon pager-prev" aria-label="Previous page" disabled={currentPage <= 1} onClick={() => setOffset(offset - PAGE_SIZE)}>
                <RackIcon name="chevron" size={16} />
              </button>
              <button type="button" className="btn pager-word" aria-label="Next page" disabled={currentPage >= totalPages} onClick={() => setOffset(offset + PAGE_SIZE)}>
                Next
              </button>
              <button type="button" className="icon-btn pager-icon pager-next" aria-label="Next page" disabled={currentPage >= totalPages} onClick={() => setOffset(offset + PAGE_SIZE)}>
                <RackIcon name="chevron" size={16} />
              </button>
            </span>
          </div>
        ) : null}

        {result ? (
          <section className="panel integration-strip">
            <div>
              <h2>Access control status</h2>
              <p>Live system availability</p>
            </div>
            {result.systems.map((system) => (
              <div className="integration-row" key={system.key}>
                <span className="system-icon">
                  <RackIcon name="plug" />
                </span>
                <span className="integration-name">
                  <strong>{system.name}</strong>
                </span>
                <span className="integration-meta">
                  <small>{system.sync}</small>
                  <Badge label={system.status} tone={system.tone} />
                </span>
              </div>
            ))}
          </section>
        ) : null}
      </RackCentreScreen>

      {menu && menuCard ? (
        <div
          className="row-menu"
          id="reception-action-menu"
          data-reception-menu=""
          role="menu"
          aria-orientation="vertical"
          aria-label={`Actions for ${menuCard.name}`}
          style={{ top: menu.top, left: menu.left }}
        >
          {menuActions(menuCard, { canReadVisitors, canReadRequests, canCheckIn, canCheckOut }).length === 0 ? (
            <p>No actions are available for this visit.</p>
          ) : (
            menuActions(menuCard, { canReadVisitors, canReadRequests, canCheckIn, canCheckOut }).map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                disabled={action.id === "checkout" && busyVisitId === menuCard.visitId}
                onClick={() => {
                  if (action.id === "checkout") {
                    void checkOut(menuCard, true);
                    return;
                  }
                  if (action.id === "assign") {
                    closeMenu(true);
                    setAssignTarget(menuCard);
                    return;
                  }
                  closeMenu(false);
                  if (action.href) {
                    router.push(action.href);
                  }
                }}
              >
                {action.label}
              </button>
            ))
          )}
        </div>
      ) : null}

      {assignTarget ? (
        <div
          className="filter-scrim"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setAssignTarget(null);
            }
          }}
        >
          <div className="filter-dialog" role="dialog" aria-modal="true" aria-labelledby="assign-card-title">
            <h2 id="assign-card-title">Assign test card</h2>
            <p>
              {assignTarget.name} is checked in. Choose a recorded test card. This does not change physical access or
              the Odoo request.
            </p>
            <ReceptionCardAssign
              visitId={assignTarget.visitId}
              visitorName={assignTarget.name}
              onAssigned={(message) => {
                setNotice({ tone: "success", text: message });
                setAssignTarget(null);
                void load();
              }}
            />
            <div className="kantech-actions">
              <button type="button" className="btn" onClick={() => setAssignTarget(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {filtersOpen ? (
        <div
          className="filter-scrim"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setFiltersOpen(false);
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
            <h2 id={`${filterId}-title`}>Filter Reception</h2>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setFilters(draft);
                setOffset(0);
                setFiltersOpen(false);
              }}
            >
              <div className="filter-grid">
                <label>
                  Arrival status
                  <select
                    value={draft.arrival}
                    onChange={(event) => setDraft({ ...draft, arrival: event.target.value as ArrivalFilter })}
                  >
                    <option value="">All</option>
                    <option value="arrived">Arrived</option>
                    <option value="expected">Expected</option>
                    <option value="awaiting">Awaiting processing</option>
                    <option value="onsite">Onsite</option>
                  </select>
                </label>
                <label>
                  Identity status
                  <select value={draft.identity} onChange={(event) => setDraft({ ...draft, identity: event.target.value })}>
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
                  <select value={draft.hse} onChange={(event) => setDraft({ ...draft, hse: event.target.value })}>
                    <option value="">All</option>
                    <option value="Valid">Valid</option>
                    <option value="Expiring soon">Expiring soon</option>
                    <option value="Expired">Expired</option>
                    <option value="Pending">Pending</option>
                    <option value="Not started">Not started</option>
                  </select>
                </label>
                <label>
                  Fingerprint status
                  <select
                    value={draft.fingerprint}
                    onChange={(event) => setDraft({ ...draft, fingerprint: event.target.value })}
                  >
                    <option value="">All</option>
                    <option value="Not available">Not available</option>
                    <option value="Not enrolled">Not enrolled</option>
                    <option value="Enrolled">Enrolled</option>
                  </select>
                </label>
                <label>
                  Location
                  <select value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value })}>
                    <option value="">All</option>
                    {(result?.locations ?? []).map((location) => (
                      <option key={location} value={location}>
                        {location}
                      </option>
                    ))}
                  </select>
                </label>
                <LagosDateField
                  label="Arrival date"
                  value={draft.arrivalDate}
                  open={openPicker}
                  onOpenChange={setOpenPicker}
                  onChange={(value) => setDraft({ ...draft, arrivalDate: value })}
                />
              </div>
              <div className="filter-actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setDraft(EMPTY_FILTERS);
                    setFilters(EMPTY_FILTERS);
                    setOffset(0);
                    setFiltersOpen(false);
                  }}
                >
                  Clear Filters
                </button>
                <div className="filter-actions-end">
                  <button type="button" className="btn" onClick={() => setFiltersOpen(false)}>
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

function DestinationText({ value }: { value: string }) {
  const textRef = useRef<HTMLElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const node = textRef.current;
    if (!node || expanded) {
      return;
    }
    const measure = () => setOverflows(node.scrollHeight > node.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [value, expanded]);

  return (
    <div>
      <span>Destination</span>
      <strong ref={textRef} className={expanded ? undefined : "destination-clamp"}>
        {value}
      </strong>
      {overflows || expanded ? (
        <button
          type="button"
          className="text-btn destination-more"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? "Show less" : "Full destination"}
        </button>
      ) : null}
    </div>
  );
}

function Metric({
  label,
  value,
  detail,
  tone,
  icon,
}: {
  label: string;
  value: number | undefined;
  detail: string;
  tone: string;
  icon: string;
}) {
  return (
    <div className="metric">
      <div className={`metric-icon ${tone}`.trim()}>
        <RackIcon name={icon} />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value === undefined ? "—" : value}</strong>
        <small>{detail}</small>
      </div>
    </div>
  );
}

function menuActions(
  card: ReceptionQueueCard,
  permissions: { canReadVisitors: boolean; canReadRequests: boolean; canCheckIn: boolean; canCheckOut: boolean },
) {
  const actions: Array<{ id: string; label: string; href?: string }> = [];
  if (permissions.canCheckIn && card.canCheckOut) {
    actions.push({ id: "assign", label: "Assign card" });
  }
  if (permissions.canCheckOut && card.canCheckOut) {
    actions.push({ id: "checkout", label: "Check-out" });
  }
  if (permissions.canReadVisitors) {
    actions.push({ id: "visitor", label: "View Visitor", href: `/visitors/${card.visitorId}` });
    actions.push({ id: "visit", label: "View Visit", href: `/visits/${card.visitId}` });
  }
  if (permissions.canReadRequests && card.requestId) {
    actions.push({
      id: "request",
      label: "View Access Request",
      href: `/access-requests/${card.requestId}`,
    });
  }
  return actions;
}
