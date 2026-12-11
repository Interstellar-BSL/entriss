"use client";

import { createContext, useContext } from "react";

const RackCentreVisualContext = createContext(false);

export function RackCentreVisualProvider({ children }: { children: React.ReactNode }) {
  return (
    <RackCentreVisualContext.Provider value={true}>{children}</RackCentreVisualContext.Provider>
  );
}

export function useRackCentreVisual() {
  return useContext(RackCentreVisualContext);
}

const POSITIVE = new Set([
  "checked in",
  "on site",
  "approved",
  "connected",
  "complete",
  "completed",
  "verified",
  "succeeded",
  "success",
  "active",
  "current",
]);

const WARNING = new Set([
  "pending",
  "pre-check-in",
  "syncing",
  "in progress",
  "partial",
  "running",
  "pending approval",
  "abandoned",
  "expiring",
]);

const DANGER = new Set([
  "rejected",
  "failed",
  "failure",
  "expired",
  "blocked",
  "overdue",
  "error",
]);

export function titleLabel(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function statusTone(value: string) {
  const key = value.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (POSITIVE.has(key)) {
    return "positive";
  }
  if (WARNING.has(key)) {
    return "warning";
  }
  if (DANGER.has(key)) {
    return "danger";
  }
  return "";
}

export function PrototypeBadge({ children }: { children: string }) {
  const tone = statusTone(children);
  return (
    <span className={`badge ${tone}`.trim()}>
      <span className="badge-dot" />
      {titleLabel(children)}
    </span>
  );
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "—";
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PrototypePager({
  total,
  limit,
  offset,
  onPageChange,
}: {
  total: number;
  limit: number;
  offset: number;
  onPageChange: (page: number) => void;
}) {
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + limit, total);

  return (
    <div className="panel-footer">
      <span>
        Showing {from}–{to} of {total}
      </span>
      <span className="heading-actions">
        <button
          type="button"
          className="outline-btn"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className="outline-btn"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          Next
        </button>
      </span>
    </div>
  );
}
