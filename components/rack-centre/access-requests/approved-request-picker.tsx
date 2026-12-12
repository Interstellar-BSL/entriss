"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import { ApiError } from "@/lib/api/client";
import {
  getAccessRequest,
  listAccessRequests,
  type AccessRequestSummary,
} from "@/lib/api/access-requests";
import { isInsideAccessWindow } from "@/lib/rack-centre/batch-registration";

const PAGE_SIZE = 100;

interface ApprovedRequestPickerProps {
  selected: AccessRequestSummary | null;
  pinnedId?: string;
  invalid?: boolean;
  message?: string;
  onChange: (request: AccessRequestSummary) => void;
  onPinnedClosed?: () => void;
}

interface MenuBox {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function approvedRequestOptionLabel(item: Pick<
  AccessRequestSummary,
  "reference" | "odooId" | "companyName" | "locationCode"
>) {
  const reference = item.reference?.trim() || item.odooId;
  const company = item.companyName?.trim() || "Company not specified";
  const location = item.locationCode?.trim() || "Location not specified";
  return `${reference} · ${company} · ${location}`;
}

export function ApprovedRequestPicker({
  selected,
  pinnedId = "",
  invalid = false,
  message,
  onChange,
  onPinnedClosed,
}: ApprovedRequestPickerProps) {
  const listId = useId();
  const errorId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  const onPinnedClosedRef = useRef(onPinnedClosed);
  onChangeRef.current = onChange;
  onPinnedClosedRef.current = onPinnedClosed;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<AccessRequestSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [active, setActive] = useState(-1);
  const [box, setBox] = useState<MenuBox | null>(null);
  const focusSearch = useRef(false);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(query.trim()), 200);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    setPage(0);
    setItems([]);
    setHasMore(false);
    setActive(-1);
  }, [debounced]);

  useEffect(() => {
    if (!pinnedId) {
      return;
    }
    let cancelled = false;
    void getAccessRequest(pinnedId)
      .then((result) => {
        if (cancelled) {
          return;
        }
        const request = result.accessRequest;
        if (!isInsideAccessWindow(request.windowEnd, new Date())) {
          onPinnedClosedRef.current?.();
          return;
        }
        onChangeRef.current(request);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pinnedId]);

  useEffect(() => {
    if (!open) {
      return;
    }
    let cancelled = false;
    setStatus("loading");
    setError(null);
    const now = new Date();
    void listAccessRequests({
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
      eligible: "open",
      q: debounced || undefined,
    })
      .then(async (result) => {
        if (cancelled) {
          return;
        }
        let next = result.items.filter((item) => isInsideAccessWindow(item.windowEnd, now));
        if (page === 0 && pinnedId && !debounced && !next.some((item) => item.id === pinnedId)) {
          const detail = await getAccessRequest(pinnedId).catch(() => null);
          const pinned = detail?.accessRequest;
          if (pinned && isInsideAccessWindow(pinned.windowEnd, now)) {
            next = [pinned, ...next];
          }
        }
        if (cancelled) {
          return;
        }
        setItems((current) => {
          if (page === 0) {
            return next;
          }
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...next.filter((item) => !seen.has(item.id))];
        });
        setHasMore(result.pagination.hasMore);
        setTotal(result.pagination.total);
        setStatus("ready");
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        if (page === 0) {
          setItems([]);
        }
        setStatus("error");
        setError(err instanceof ApiError ? err.message : "Approved requests could not be loaded.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, debounced, page, pinnedId, reloadKey]);

  function place() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) {
      return;
    }
    const margin = 8;
    const width = Math.min(rect.width, window.innerWidth - margin * 2);
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(320, (openUp ? spaceAbove : spaceBelow) - 4));
    setBox({
      left,
      width,
      maxHeight,
      top: openUp ? undefined : rect.bottom + 4,
      bottom: openUp ? window.innerHeight - rect.top + 4 : undefined,
    });
  }

  useEffect(() => {
    if (!open) {
      return;
    }
    place();
    function onLayout() {
      place();
    }
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    window.addEventListener("resize", onLayout);
    window.addEventListener("scroll", onLayout, true);
    document.addEventListener("mousedown", onPointer);
    return () => {
      window.removeEventListener("resize", onLayout);
      window.removeEventListener("scroll", onLayout, true);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !box || !focusSearch.current) {
      return;
    }
    focusSearch.current = false;
    searchRef.current?.focus();
  }, [open, box]);

  function choose(item: AccessRequestSummary) {
    onChange(item);
    setOpen(false);
    setActive(-1);
    buttonRef.current?.focus();
  }

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(items.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter" && items[active]) {
      event.preventDefault();
      choose(items[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
  }

  const activeId = active >= 0 && items[active] ? `${listId}-${items[active].id}` : undefined;
  const closedLabel = selected ? approvedRequestOptionLabel(selected) : "Select an approved request";

  return (
    <div className="request-select-field" ref={rootRef}>
      <label htmlFor={`${listId}-button`}>Approved request</label>
      <button
        id={`${listId}-button`}
        ref={buttonRef}
        type="button"
        className="request-select"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? activeId : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={message ? errorId : undefined}
        onClick={() => {
          setOpen((value) => {
            if (!value) {
              focusSearch.current = true;
            }
            return !value;
          });
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            focusSearch.current = true;
            setOpen(true);
          }
        }}
      >
        <span className={selected ? undefined : "is-placeholder"}>{closedLabel}</span>
        <RackIcon name="chevron" size={16} />
      </button>
      {message ? (
        <p id={errorId} className="field-error" role="alert">
          {message}
        </p>
      ) : null}
      {open && box ? (
        <div
          className="request-menu"
          style={{
            top: box.top,
            bottom: box.bottom,
            left: box.left,
            width: box.width,
            maxHeight: box.maxHeight,
          }}
        >
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search by reference or company"
            aria-label="Search by request reference or company"
            aria-controls={listId}
            aria-activedescendant={activeId}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onSearchKeyDown}
          />
          {status === "loading" && items.length === 0 ? (
            <p className="request-menu-note">Loading approved requests…</p>
          ) : null}
          {status === "error" ? (
            <div className="request-menu-note" role="alert">
              <p>{error}</p>
              <button type="button" className="btn" onClick={() => setReloadKey((key) => key + 1)}>
                Try again
              </button>
            </div>
          ) : null}
          {status === "ready" && items.length === 0 ? (
            <p className="request-menu-note">
              {debounced
                ? "No approved requests match this search."
                : "No approved requests are inside an open access window."}
            </p>
          ) : null}
          <ul id={listId} role="listbox" aria-label="Approved requests">
            {items.map((item, index) => (
              <li key={item.id}>
                <button
                  id={`${listId}-${item.id}`}
                  type="button"
                  role="option"
                  aria-selected={item.id === selected?.id}
                  className={index === active ? "is-active" : undefined}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(item)}
                >
                  {approvedRequestOptionLabel(item)}
                </button>
              </li>
            ))}
          </ul>
          {hasMore ? (
            <button
              type="button"
              className="btn request-menu-more"
              disabled={status === "loading"}
              onClick={() => setPage((value) => value + 1)}
            >
              {status === "loading" ? "Loading more requests…" : `Show more requests (${items.length} of ${total})`}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
