"use client";

import { useEffect, useId, useRef, useState } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import type { ActivityTrendPoint } from "@/lib/rack-centre/activity-trend";
import { loadActivityTrend } from "@/lib/rack-centre/activity-trend-action";

const RANGES = [
  { days: 7, label: "Last 7 Days" },
  { days: 30, label: "Last 30 Days" },
  { days: 90, label: "Last 90 Days" },
] as const;

type TrendRange = (typeof RANGES)[number]["days"];

const VIEW_W = 760;
const VIEW_H = 240;
const X0 = 35;
const X1 = 740;
const Y_TOP = 48;
const Y_BASE = 205;
const Y_FLOOR = 220;

const SERIES = [
  {
    key: "accessRequests" as const,
    label: "Access Requests",
    stroke: "#1565d8",
    width: 3,
    dash: undefined,
    area: true,
    swatch: "blue",
  },
  {
    key: "checkIns" as const,
    label: "Check-Ins",
    stroke: "#0d9488",
    width: 2.5,
    dash: undefined,
    area: false,
    swatch: "teal",
  },
  {
    key: "checkOuts" as const,
    label: "Check-Outs",
    stroke: "#8391a7",
    width: 2,
    dash: "6 5",
    area: false,
    swatch: "grey",
  },
];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function smoothPath(points: Array<{ x: number; y: number }>) {
  const firstPoint = points[0];
  if (!firstPoint) {
    return "";
  }
  let path = `M ${firstPoint.x} ${firstPoint.y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    if (!current || !next) {
      continue;
    }
    const previous = points[index - 1] ?? current;
    const after = points[index + 2] ?? next;
    const control1 = {
      x: current.x + (next.x - previous.x) / 6,
      y: clamp(current.y + (next.y - previous.y) / 6, Y_TOP, Y_BASE),
    };
    const control2 = {
      x: next.x - (after.x - current.x) / 6,
      y: clamp(next.y - (after.y - current.y) / 6, Y_TOP, Y_BASE),
    };
    path += ` C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${next.x} ${next.y}`;
  }
  return path;
}

function visibleLabelIndexes(count: number) {
  if (count <= 7) {
    return Array.from({ length: count }, (_, index) => index);
  }
  const indexes = new Set<number>();
  for (let slot = 0; slot < 7; slot += 1) {
    indexes.add(Math.round((slot * (count - 1)) / 6));
  }
  return [...indexes].sort((left, right) => left - right);
}

export function VisitorActivityTrend({
  points,
  note,
  includeAccessRequests,
}: {
  points: ActivityTrendPoint[];
  note: string | null;
  includeAccessRequests: boolean;
}) {
  const menuId = useId();
  const rangeRoot = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const [range, setRange] = useState<TrendRange>(7);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [seriesPoints, setSeriesPoints] = useState(points);
  const [seriesNote, setSeriesNote] = useState(note);
  const [showRequests, setShowRequests] = useState(includeAccessRequests);
  const selected = RANGES.find((item) => item.days === range) ?? RANGES[0];
  const series = showRequests ? SERIES : SERIES.filter((item) => item.key !== "accessRequests");
  const peak = Math.max(1, ...seriesPoints.flatMap((point) => series.map((item) => point[item.key])));
  const xAt = (index: number) =>
    seriesPoints.length <= 1 ? (X0 + X1) / 2 : X0 + (index / (seriesPoints.length - 1)) * (X1 - X0);
  const yAt = (value: number) => Y_BASE - (value / peak) * (Y_BASE - Y_TOP);
  const summary = seriesPoints
    .map((point) => {
      const requests = showRequests ? `${point.accessRequests} access requests, ` : "";
      return `${point.label}: ${requests}${point.checkIns} check-ins, ${point.checkOuts} check-outs`;
    })
    .join(". ");
  const labelIndexes = visibleLabelIndexes(seriesPoints.length);
  const spreadLabels = seriesPoints.length > 7;

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: MouseEvent) {
      if (!rangeRoot.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function chooseRange(nextRange: TrendRange) {
    setOpen(false);
    if (nextRange === range) {
      return;
    }
    const id = requestId.current + 1;
    requestId.current = id;
    setRange(nextRange);
    setLoading(true);
    setSeriesNote(null);
    try {
      const next = await loadActivityTrend(nextRange);
      if (requestId.current !== id) {
        return;
      }
      setSeriesPoints(next.points);
      setSeriesNote(next.note);
      setShowRequests(next.includeAccessRequests);
    } catch {
      if (requestId.current !== id) {
        return;
      }
      setSeriesPoints([]);
      setSeriesNote("The activity trend is unavailable.");
    } finally {
      if (requestId.current === id) {
        setLoading(false);
      }
    }
  }

  const chartReady = !loading && !seriesNote && seriesPoints.length > 0;

  return (
    <section className="panel chart-panel" aria-busy={loading}>
      <div className="panel-head">
        <div>
          <h2>Visitor Activity Trend</h2>
          <p>Request and site activity across all locations</p>
        </div>
        <div className="range-select" ref={rangeRoot}>
          <button
            type="button"
            className="select-btn"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((current) => !current)}
          >
            {selected.label}
            <RackIcon name="chevron" size={14} />
          </button>
          {open ? (
            <ul className="range-menu" id={menuId} role="listbox" aria-label="Activity range">
              {RANGES.map((item) => (
                <li key={item.days}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={range === item.days}
                    onClick={() => chooseRange(item.days)}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      <div className="chart-wrap">
        <div className="chart-legend">
          {series.map((item) => (
            <span key={item.key}>
              <i className={item.swatch} />
              {item.label}
            </span>
          ))}
        </div>
        {loading ? (
          <p className="empty">Loading activity…</p>
        ) : seriesNote || seriesPoints.length === 0 ? (
          <p className="empty">{seriesNote ?? "No visitor activity in this range."}</p>
        ) : (
          <svg
            className="chart"
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            role="img"
            aria-label={`Visitor activity for the last ${range} days. ${summary}`}
          >
            <defs>
              <linearGradient id="rc-trend-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#1565d8" stopOpacity="0.18" />
                <stop offset="1" stopColor="#1565d8" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[40, 90, 140, 190].map((y) => (
              <line key={y} x1="32" x2="742" y1={y} y2={y} stroke="#e8edf4" strokeWidth="1" />
            ))}
            {series.map((item) => {
              const coords = seriesPoints.map((point, index) => ({ x: xAt(index), y: yAt(point[item.key]) }));
              const line = smoothPath(coords);
              const first = coords[0];
              const last = coords[coords.length - 1];
              const area =
                item.area && first && last
                  ? `${line} L ${last.x} ${Y_FLOOR} L ${first.x} ${Y_FLOOR} Z`
                  : "";
              return (
                <g key={item.key}>
                  {area ? <path d={area} fill="url(#rc-trend-area)" /> : null}
                  <path
                    d={line}
                    fill="none"
                    stroke={item.stroke}
                    strokeWidth={item.width}
                    strokeDasharray={item.dash}
                  />
                </g>
              );
            })}
          </svg>
        )}
        {chartReady ? (
          <div className={spreadLabels ? "chart-labels aligned" : "chart-labels"}>
            {labelIndexes.map((index) => {
              const point = seriesPoints[index];
              if (!point) {
                return null;
              }
              return (
                <span key={`${point.label}-${index}`} style={spreadLabels ? { left: `${(xAt(index) / VIEW_W) * 100}%` } : undefined}>
                  {point.label}
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
    </section>
  );
}
