"use client";

import type { ActivityTrendPoint } from "@/lib/rack-centre/activity-trend";
import { ReportsActivityChart } from "@/components/rack-centre/reports/activity-chart";

export type NamedCount = { name: string; count: number; percent?: number };
export type DualSeriesPoint = { label: string; primary: number; secondary: number };

export function ReportChartEmpty({ label }: { label: string }) {
  return (
    <div className="report-chart-empty" role="img" aria-label={label}>
      <div className="report-chart-empty-visual" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p>{label}</p>
    </div>
  );
}

export function ReportHorizontalBars({
  rows,
  ariaLabel,
  emptyLabel = "No data in this period.",
}: {
  rows: NamedCount[];
  ariaLabel: string;
  emptyLabel?: string;
}) {
  if (rows.length === 0) {
    return <ReportChartEmpty label={emptyLabel} />;
  }
  const max = Math.max(1, ...rows.map((row) => row.count));
  return (
    <div className="report-hbar-list" role="img" aria-label={ariaLabel}>
      {rows.map((row) => {
        const width = row.percent ?? Math.round((row.count / max) * 100);
        return (
          <div className="bar-row" key={row.name}>
            <strong title={row.name}>{row.name}</strong>
            <div>
              <i style={{ width: `${width}%` }} />
            </div>
            <span>{row.count}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ReportDoughnut({
  slices,
  ariaLabel,
  emptyLabel = "No data available.",
}: {
  slices: Array<{ label: string; value: number; color: string }>;
  ariaLabel: string;
  emptyLabel?: string;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  if (total <= 0) {
    return <ReportChartEmpty label={emptyLabel} />;
  }
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="report-doughnut" role="img" aria-label={ariaLabel}>
      <svg viewBox="0 0 140 140" className="report-doughnut-svg">
        <circle cx="70" cy="70" r={radius} fill="none" stroke="#edf1f5" strokeWidth="18" />
        {slices.map((slice) => {
          const length = (slice.value / total) * circumference;
          const dash = `${length} ${circumference - length}`;
          const node = (
            <circle
              key={slice.label}
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke={slice.color}
              strokeWidth="18"
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
            />
          );
          offset += length;
          return node;
        })}
        <text x="70" y="68" textAnchor="middle" className="report-doughnut-total">
          {total}
        </text>
        <text x="70" y="84" textAnchor="middle" className="report-doughnut-caption">
          total
        </text>
      </svg>
      <div className="chart-legend report-doughnut-legend">
        {slices.map((slice) => (
          <span key={slice.label}>
            <i style={{ background: slice.color }} />
            {slice.label} ({slice.value})
          </span>
        ))}
      </div>
    </div>
  );
}

export function ReportFunnel({
  steps,
  ariaLabel,
  emptyLabel = "No funnel data.",
}: {
  steps: Array<{ label: string; value: number }>;
  ariaLabel: string;
  emptyLabel?: string;
}) {
  const peak = Math.max(1, ...steps.map((step) => step.value));
  if (steps.every((step) => step.value === 0)) {
    return <ReportChartEmpty label={emptyLabel} />;
  }
  return (
    <div className="report-funnel" role="img" aria-label={ariaLabel}>
      {steps.map((step) => {
        const width = Math.max(18, Math.round((step.value / peak) * 100));
        return (
          <div key={step.label} className="report-funnel-step">
            <div className="report-funnel-bar" style={{ width: `${width}%` }}>
              <strong>{step.value}</strong>
            </div>
            <span>{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ReportGroupedBars({
  points,
  primaryLabel,
  secondaryLabel,
  ariaLabel,
  emptyLabel = "No trend data.",
}: {
  points: DualSeriesPoint[];
  primaryLabel: string;
  secondaryLabel: string;
  ariaLabel: string;
  emptyLabel?: string;
}) {
  if (points.length === 0) {
    return <ReportChartEmpty label={emptyLabel} />;
  }
  const peak = Math.max(1, ...points.flatMap((point) => [point.primary, point.secondary]));
  const width = 760;
  const chartHeight = 180;
  const baseY = 170;
  const gap = width / Math.max(points.length, 1);
  return (
    <div className="chart-wrap" role="img" aria-label={ariaLabel}>
      <div className="chart-legend">
        <span><i className="teal" />{primaryLabel}</span>
        <span><i className="grey" />{secondaryLabel}</span>
      </div>
      <svg viewBox={`0 0 ${width} 210`} className="chart">
        {[40, 80, 120, 160].map((y) => (
          <line key={y} x1="28" y1={y} x2="740" y2={y} stroke="#e8edf4" strokeWidth="1" />
        ))}
        {points.map((point, index) => {
          const x = 40 + index * gap;
          const primaryH = (point.primary / peak) * chartHeight;
          const secondaryH = (point.secondary / peak) * chartHeight;
          return (
            <g key={point.label}>
              <rect
                x={x}
                y={baseY - primaryH}
                width={10}
                height={primaryH}
                rx="3"
                fill="#0d9488"
              />
              <rect
                x={x + 14}
                y={baseY - secondaryH}
                width={10}
                height={secondaryH}
                rx="3"
                fill="#8391a7"
              />
            </g>
          );
        })}
      </svg>
      <div className="chart-labels">
        {points.map((point) => (
          <span key={point.label}>{point.label}</span>
        ))}
      </div>
    </div>
  );
}

export function ReportHourBars({
  hours,
  ariaLabel,
  emptyLabel = "No onsite arrivals to chart.",
}: {
  hours: Array<{ label: string; count: number }>;
  ariaLabel: string;
  emptyLabel?: string;
}) {
  if (hours.every((hour) => hour.count === 0)) {
    return <ReportChartEmpty label={emptyLabel} />;
  }
  const peak = Math.max(1, ...hours.map((hour) => hour.count));
  return (
    <div className="report-hour-bars" role="img" aria-label={ariaLabel}>
      {hours.map((hour) => (
        <div key={hour.label} className="report-hour-col">
          <div className="report-hour-track">
            <i style={{ height: `${Math.round((hour.count / peak) * 100)}%` }} />
          </div>
          <span>{hour.label}</span>
        </div>
      ))}
    </div>
  );
}

export function ReportMovementTrend({ points }: { points: ActivityTrendPoint[] }) {
  return (
    <ReportGroupedBars
      points={points.map((point) => ({
        label: point.label,
        primary: point.checkIns,
        secondary: point.checkOuts,
      }))}
      primaryLabel="Check-Ins"
      secondaryLabel="Check-Outs"
      ariaLabel="Daily check-ins versus check-outs"
      emptyLabel="No check-in or checkout movement in this period."
    />
  );
}

export { ReportsActivityChart };
