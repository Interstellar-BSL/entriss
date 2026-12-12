"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import {
  addCalendarDays,
  formatCalendarDay,
  lagosToday,
  monthGrid,
  monthLabel,
  parseCalendarDay,
  shiftMonth,
} from "@/lib/rack-centre/lagos-calendar-day";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function LagosDateField({
  label,
  value,
  open,
  describedBy,
  invalid,
  triggerRef,
  onOpenChange,
  onChange,
}: {
  label: string;
  value: string;
  open: boolean;
  describedBy?: string;
  invalid?: boolean;
  triggerRef?: Ref<HTMLButtonElement>;
  onOpenChange: (open: boolean) => void;
  onChange: (value: string) => void;
}) {
  const fieldId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const focusDay = useRef(false);
  const wasOpen = useRef(false);
  const [view, setView] = useState(() => {
    const today = parseCalendarDay(lagosToday());
    return { year: today?.year ?? 2026, month: today?.month ?? 1 };
  });
  const [cursor, setCursor] = useState("");
  const today = lagosToday();
  const cells = monthGrid(view.year, view.month);

  useEffect(() => {
    if (!open) {
      wasOpen.current = false;
      return;
    }
    if (wasOpen.current) {
      return;
    }
    wasOpen.current = true;
    const selected = parseCalendarDay(value);
    const fallback = parseCalendarDay(today);
    const source = selected ?? fallback;
    if (source) {
      setView({ year: source.year, month: source.month });
    }
    setCursor(selected ? value : today);
    focusDay.current = true;
  }, [open, today, value]);

  useEffect(() => {
    if (!open || !focusDay.current || !cursor) {
      return;
    }
    focusDay.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)?.focus();
  }, [open, cursor, view]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open, onOpenChange]);

  function moveCursor(step: number) {
    const next = addCalendarDays(cursor || value || today, step);
    const parsed = parseCalendarDay(next);
    if (!parsed) {
      return;
    }
    focusDay.current = true;
    setCursor(next);
    setView({ year: parsed.year, month: parsed.month });
  }

  function onDayKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      onOpenChange(false);
      return;
    }
    const step = steps[event.key];
    if (step) {
      event.preventDefault();
      moveCursor(step);
    }
  }

  const shown = formatCalendarDay(value);

  return (
    <div className="date-field" ref={rootRef}>
      <span id={`${fieldId}-label`}>{label}</span>
      <button
        type="button"
        className="date-trigger"
        ref={triggerRef}
        aria-labelledby={`${fieldId}-label`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${fieldId}-calendar` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => onOpenChange(!open)}
      >
        <span className={shown ? undefined : "date-placeholder"}>{shown || "Select date"}</span>
        <RackIcon name="calendar" size={16} />
      </button>
      {open ? (
        <div
          className="date-calendar"
          id={`${fieldId}-calendar`}
          role="dialog"
          aria-label={`Choose ${label}`}
          onKeyDown={(event) => {
            if (event.key !== "Escape") {
              return;
            }
            event.stopPropagation();
            event.preventDefault();
            onOpenChange(false);
            rootRef.current?.querySelector<HTMLButtonElement>(".date-trigger")?.focus();
          }}
        >
          <div className="date-calendar-head">
            <button
              type="button"
              className="icon-btn date-prev"
              aria-label="Previous month"
              onClick={() => setView((current) => shiftMonth(current.year, current.month, -1))}
            >
              <RackIcon name="chevron" size={16} />
            </button>
            <strong>{monthLabel(view.year, view.month)}</strong>
            <button
              type="button"
              className="icon-btn"
              aria-label="Next month"
              onClick={() => setView((current) => shiftMonth(current.year, current.month, 1))}
            >
              <RackIcon name="chevron" size={16} />
            </button>
          </div>
          <div className="date-weekdays" aria-hidden>
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="date-days" ref={gridRef} role="grid" aria-label={label}>
            {cells.map((cell) => (
              <button
                key={cell.day}
                type="button"
                role="gridcell"
                data-day={cell.day}
                data-today={cell.day === today ? "true" : undefined}
                data-outside={cell.inMonth ? undefined : "true"}
                tabIndex={cell.day === cursor ? 0 : -1}
                aria-selected={cell.day === value}
                aria-label={formatCalendarDay(cell.day)}
                onKeyDown={onDayKeyDown}
                onClick={() => {
                  onChange(cell.day);
                  onOpenChange(false);
                  rootRef.current?.querySelector<HTMLButtonElement>(".date-trigger")?.focus();
                }}
              >
                {Number(cell.day.slice(8))}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="text-action date-clear"
            onClick={() => {
              onChange("");
              onOpenChange(false);
              rootRef.current?.querySelector<HTMLButtonElement>(".date-trigger")?.focus();
            }}
          >
            Clear date
          </button>
        </div>
      ) : null}
    </div>
  );
}
