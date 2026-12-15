"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import type { BranchSummary } from "@/lib/api/branches";
import {
  buildMonthGrid,
  isIsoInRange,
  normalizeRange,
  parseIsoDay,
  shiftMonth,
} from "@/lib/rack-centre/report-date-range";

function parseLocalDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatReportDateRange(from: string, to: string): string {
  const start = parseLocalDate(from);
  const end = parseLocalDate(to);
  if (!start || !end) {
    return "Select dates";
  }
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  if (sameMonth) {
    return `${start.getDate()}–${end.getDate()} ${start.toLocaleString("en-GB", {
      month: "long",
    })} ${start.getFullYear()}`;
  }
  if (sameYear) {
    return `${start.getDate()} ${start.toLocaleString("en-GB", { month: "short" })} – ${end.getDate()} ${end.toLocaleString("en-GB", { month: "short" })} ${end.getFullYear()}`;
  }
  return `${start.getDate()} ${start.toLocaleString("en-GB", { month: "short" })} ${start.getFullYear()} – ${end.getDate()} ${end.toLocaleString("en-GB", { month: "short" })} ${end.getFullYear()}`;
}

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function ReportDateRangeControl({
  dateFrom,
  dateTo,
  onChange,
}: {
  dateFrom: string;
  dateTo: string;
  onChange: (next: { dateFrom: string; dateTo: string }) => void;
}) {
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState<string | null>(dateFrom);
  const [draftTo, setDraftTo] = useState<string | null>(dateTo);
  const initial = parseIsoDay(dateFrom) ?? parseIsoDay(dateTo);
  const [viewYear, setViewYear] = useState(initial?.year ?? new Date().getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(initial?.monthIndex ?? new Date().getUTCMonth());

  useEffect(() => {
    if (!open) {
      return;
    }
    setDraftFrom(dateFrom || null);
    setDraftTo(dateTo || null);
    const parsed = parseIsoDay(dateFrom) ?? parseIsoDay(dateTo);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.monthIndex);
    }
  }, [open, dateFrom, dateTo]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const monthLabel = new Date(Date.UTC(viewYear, viewMonth, 1)).toLocaleString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  function selectDay(iso: string) {
    if (!draftFrom || (draftFrom && draftTo)) {
      setDraftFrom(iso);
      setDraftTo(null);
      return;
    }
    if (iso < draftFrom) {
      setDraftTo(draftFrom);
      setDraftFrom(iso);
      return;
    }
    setDraftTo(iso);
  }

  function apply() {
    if (!draftFrom) {
      return;
    }
    const next = normalizeRange(draftFrom, draftTo ?? draftFrom);
    onChange(next);
    setOpen(false);
  }

  function clearRange() {
    setDraftFrom(null);
    setDraftTo(null);
  }

  function goMonth(delta: number) {
    const next = shiftMonth(viewYear, viewMonth, delta);
    setViewYear(next.year);
    setViewMonth(next.monthIndex);
  }

  const rangeStart = draftFrom && draftTo ? (draftFrom <= draftTo ? draftFrom : draftTo) : draftFrom;
  const rangeEnd = draftFrom && draftTo ? (draftFrom <= draftTo ? draftTo : draftFrom) : null;

  return (
    <div className="report-date-range" ref={rootRef}>
      <button
        type="button"
        className="select-btn report-filter-control"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <RackIcon name="calendar" size={14} />
        <span>{formatReportDateRange(dateFrom, dateTo)}</span>
        <RackIcon name="chevron" size={12} />
      </button>
      {open ? (
        <div className="report-date-popover" id={panelId} role="dialog" aria-label="Date range calendar">
          <div className="report-cal-head">
            <button type="button" className="text-btn" aria-label="Previous month" onClick={() => goMonth(-1)}>
              ‹
            </button>
            <strong>{monthLabel}</strong>
            <button type="button" className="text-btn" aria-label="Next month" onClick={() => goMonth(1)}>
              ›
            </button>
          </div>
          <div className="report-cal-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="report-cal-grid" role="grid" aria-label={monthLabel}>
            {cells.map((cell) => {
              const selectedStart = cell.iso === draftFrom && !draftTo;
              const selectedEdge = cell.iso === rangeStart || cell.iso === rangeEnd;
              const inRange = isIsoInRange(cell.iso, rangeStart, rangeEnd);
              return (
                <button
                  key={cell.key}
                  type="button"
                  role="gridcell"
                  className={[
                    "report-cal-day",
                    cell.inMonth ? "" : "muted",
                    selectedEdge || selectedStart ? "selected" : "",
                    inRange ? "in-range" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-pressed={selectedEdge || selectedStart || inRange}
                  onClick={() => selectDay(cell.iso)}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
          <p className="report-cal-hint">
            {draftFrom && !draftTo
              ? `Start ${draftFrom}. Select end date.`
              : draftFrom && draftTo
                ? formatReportDateRange(draftFrom, draftTo)
                : "Select start date, then end date."}
          </p>
          <div className="report-date-actions">
            <button type="button" className="text-btn" onClick={clearRange}>
              Clear
            </button>
            <button type="button" className="text-btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn primary" onClick={apply} disabled={!draftFrom}>
              Apply
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ReportLocationControl({
  branchId,
  branches,
  onChange,
}: {
  branchId: string;
  branches: BranchSummary[];
  onChange: (branchId: string) => void;
}) {
  const selectedLabel =
    branchId === ""
      ? "All sites"
      : branches.find((branch) => branch.id === branchId)?.name ?? "Location";

  return (
    <label
      className="select-btn report-filter-control report-location"
      title={branchId ? selectedLabel : "All Rack Centre sites"}
    >
      <RackIcon name="building" size={14} />
      <span className="report-location-label">{selectedLabel}</span>
      <select
        value={branchId}
        onChange={(event) => onChange(event.target.value)}
        aria-label="Location"
      >
        <option value="">All sites</option>
        {branches.map((branch) => (
          <option key={branch.id} value={branch.id}>
            {branch.name}
          </option>
        ))}
      </select>
      <RackIcon name="chevron" size={12} />
    </label>
  );
}

export function ReportExportButton({ href }: { href: string }) {
  return (
    <a className="btn report-filter-control report-export" href={href}>
      <RackIcon name="download" size={14} />
      Export report
    </a>
  );
}

export function ReportFiltersToolbar({
  dateFrom,
  dateTo,
  onDatesChange,
  branchId,
  branches,
  onBranchChange,
  exportHref,
}: {
  dateFrom: string;
  dateTo: string;
  onDatesChange: (next: { dateFrom: string; dateTo: string }) => void;
  branchId: string;
  branches: BranchSummary[];
  onBranchChange: (branchId: string) => void;
  exportHref: string;
}) {
  return (
    <div className="report-filters">
      <ReportDateRangeControl dateFrom={dateFrom} dateTo={dateTo} onChange={onDatesChange} />
      <ReportLocationControl branchId={branchId} branches={branches} onChange={onBranchChange} />
      <ReportExportButton href={exportHref} />
    </div>
  );
}
