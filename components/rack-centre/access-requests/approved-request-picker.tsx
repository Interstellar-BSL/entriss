"use client";

import { useEffect, useId, useRef, useState } from "react";

import { ApiError } from "@/lib/api/client";
import {
  getAccessRequest,
  listAccessRequests,
  type AccessRequestSummary,
} from "@/lib/api/access-requests";
import { isInsideAccessWindow } from "@/lib/rack-centre/batch-registration";

interface ApprovedRequestPickerProps {
  value: string;
  pinnedId?: string;
  onChange: (request: AccessRequestSummary | null) => void;
}

export function ApprovedRequestPicker({
  value,
  pinnedId = "",
  onChange,
}: ApprovedRequestPickerProps) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<AccessRequestSummary[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [open, setOpen] = useState(true);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  onChangeRef.current = onChange;
  valueRef.current = value;

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const now = Date.now();
      const search = query.trim();
      setStatus("loading");
      setError(null);
      void Promise.all([
        listAccessRequests({
          limit: 100,
          eligible: "open",
          q: search || undefined,
        }),
        pinnedId && !search
          ? getAccessRequest(pinnedId).catch(() => null)
          : Promise.resolve(null),
      ])
        .then(([result, detail]) => {
          const openItems = result.items.filter((item) =>
            isInsideAccessWindow(item.windowEnd, new Date(now)),
          );
          const pinned = detail?.accessRequest;
          if (
            pinned &&
            isInsideAccessWindow(pinned.windowEnd, new Date(now)) &&
            !openItems.some((item) => item.id === pinned.id)
          ) {
            openItems.unshift(pinned);
          }
          setItems(openItems);
          setStatus("ready");
          const match = openItems.find((item) => item.id === valueRef.current);
          if (match) {
            onChangeRef.current(match);
          }
        })
        .catch((err: unknown) => {
          setItems([]);
          setStatus("error");
          setError(
            err instanceof ApiError
              ? err.message
              : "Approved requests could not be loaded.",
          );
        });
    }, query.trim() ? 200 : 0);

    return () => window.clearTimeout(handle);
  }, [pinnedId, query, reloadKey]);

  const selected = items.find((item) => item.id === value) ?? null;

  return (
    <div className="request-picker">
      <label className="field">
        Approved request
        <input
          type="search"
          value={query}
          placeholder="Search by reference or company"
          aria-controls={listId}
          aria-expanded={open}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
            }
          }}
        />
      </label>

      {selected ? (
        <p className="request-picker-current">
          <strong>{selected.reference || selected.odooId}</strong>
          {selected.companyName ? ` · ${selected.companyName}` : ""}
          <span>
            {selected.originalVisitorCount} approved / {selected.visitorCount} on request
          </span>
        </p>
      ) : null}

      {open ? (
        <div className="request-picker-panel" id={listId}>
          {status === "loading" ? <p className="request-picker-note">Loading approved requests…</p> : null}
          {status === "error" ? (
            <div className="notice alert" role="alert">
              <p>{error}</p>
              <button type="button" className="outline-btn" onClick={() => setReloadKey((key) => key + 1)}>
                Try again
              </button>
            </div>
          ) : null}
          {status === "ready" && items.length === 0 ? (
            <div className="request-picker-empty">
              <strong>No active approved requests available.</strong>
              <p>
                Requests appear here while their access window is still open. A request whose
                window has ended cannot be selected.
              </p>
            </div>
          ) : null}
          {status === "ready" && items.length > 0 ? (
            <ul className="request-picker-list" role="listbox" aria-label="Approved requests">
              {items.map((item) => {
                const label = item.reference || item.odooId;
                const active = item.id === value;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={active ? "is-selected" : undefined}
                      onClick={() => {
                        onChange(item);
                        setOpen(false);
                      }}
                    >
                      <strong>{label}</strong>
                      <span>{item.companyName || "No company"}</span>
                      <small>
                        {item.visitorCount} {item.visitorCount === 1 ? "visitor" : "visitors"}
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : (
        <button type="button" className="outline-btn request-picker-change" onClick={() => setOpen(true)}>
          Change request
        </button>
      )}
    </div>
  );
}
