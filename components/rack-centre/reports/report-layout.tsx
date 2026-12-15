"use client";

import { useState, type ReactNode } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";

export function ReportMetricCard({
  label,
  value,
  detail,
  tone = "blue",
  icon = "file",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "blue" | "green" | "amber" | "red";
  icon?: string;
}) {
  return (
    <div className="metric">
      <div className={`metric-icon ${tone === "blue" ? "" : tone}`.trim()}>
        <RackIcon name={icon} />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </div>
  );
}

export function ReportMetricGrid({ children }: { children: ReactNode }) {
  return <div className="metrics-grid three">{children}</div>;
}

export function ReportPanel({
  title,
  description,
  action,
  children,
  className = "",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`.trim()}>
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ReportEmptyState({ children }: { children: ReactNode }) {
  return <p className="empty report-empty">{children}</p>;
}

export function ReportTableCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ReportPanel title={title} description={description} action={action} className="rc-report table-panel">
      {children}
    </ReportPanel>
  );
}

export function ReportChartCard({
  title,
  description,
  status,
  children,
}: {
  title: string;
  description: string;
  status?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ReportPanel
      title={title}
      description={description}
      action={status}
      className="chart-panel"
    >
      {children}
    </ReportPanel>
  );
}

export function ReportDetailsDisclosure({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="panel table-panel report-details">
      <button
        type="button"
        className="report-details-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{title}</span>
        <RackIcon name="chevron" size={14} />
      </button>
      {open ? <div className="report-details-body">{children}</div> : null}
    </section>
  );
}

export function ReportTwoCol({ children }: { children: ReactNode }) {
  return <div className="report-two-col">{children}</div>;
}
