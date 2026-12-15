"use client";

import type { ActivityTrendPoint } from "@/lib/rack-centre/activity-trend";

const VIEW_W = 760;
const X0 = 35;
const X1 = 740;
const Y_TOP = 48;
const Y_BASE = 205;
const Y_FLOOR = 220;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function smoothPath(points: Array<{ x: number; y: number }>) {
  const first = points[0];
  if (!first) {
    return "";
  }
  let path = `M ${first.x} ${first.y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const current = points[index]!;
    const next = points[index + 1]!;
    const previous = points[index - 1] ?? current;
    const after = points[index + 2] ?? next;
    const c1 = {
      x: current.x + (next.x - previous.x) / 6,
      y: clamp(current.y + (next.y - previous.y) / 6, Y_TOP, Y_BASE),
    };
    const c2 = {
      x: next.x - (after.x - current.x) / 6,
      y: clamp(next.y - (after.y - current.y) / 6, Y_TOP, Y_BASE),
    };
    path += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${next.x} ${next.y}`;
  }
  return path;
}

export function ReportsActivityChart({ points }: { points: ActivityTrendPoint[] }) {
  if (points.length === 0) {
    return <p className="empty">No visitor activity in this period.</p>;
  }
  const peak = Math.max(
    1,
    ...points.flatMap((point) => [point.accessRequests, point.checkIns, point.checkOuts]),
  );
  const xAt = (index: number) =>
    points.length <= 1 ? (X0 + X1) / 2 : X0 + (index / (points.length - 1)) * (X1 - X0);
  const yAt = (value: number) => Y_BASE - (value / peak) * (Y_BASE - Y_TOP);
  const requestPts = points.map((point, index) => ({ x: xAt(index), y: yAt(point.accessRequests) }));
  const checkInPts = points.map((point, index) => ({ x: xAt(index), y: yAt(point.checkIns) }));
  const checkOutPts = points.map((point, index) => ({ x: xAt(index), y: yAt(point.checkOuts) }));
  const requestPath = smoothPath(requestPts);
  const areaPath = requestPath
    ? `${requestPath} L ${requestPts[requestPts.length - 1]!.x} ${Y_FLOOR} L ${requestPts[0]!.x} ${Y_FLOOR} Z`
    : "";

  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <span><i className="blue" />Access Requests</span>
        <span><i className="teal" />Check-Ins</span>
        <span><i className="grey" />Check-Outs</span>
      </div>
      <svg
        viewBox={`0 0 ${VIEW_W} 240`}
        className="chart"
        role="img"
        aria-label="Visitor activity trend"
      >
        <defs>
          <linearGradient id="reports-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1565d8" stopOpacity=".18" />
            <stop offset="1" stopColor="#1565d8" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[40, 90, 140, 190].map((y) => (
          <line key={y} x1="32" y1={y} x2="742" y2={y} stroke="#e8edf4" strokeWidth="1" />
        ))}
        {areaPath ? <path d={areaPath} fill="url(#reports-area)" /> : null}
        <path d={requestPath} fill="none" stroke="#1565d8" strokeWidth="3" />
        <path d={smoothPath(checkInPts)} fill="none" stroke="#0d9488" strokeWidth="2.5" />
        <path
          d={smoothPath(checkOutPts)}
          fill="none"
          stroke="#8391a7"
          strokeWidth="2"
          strokeDasharray="6 5"
        />
      </svg>
      <div className="chart-labels">
        {points.map((point) => (
          <span key={point.label}>{point.label}</span>
        ))}
      </div>
    </div>
  );
}
