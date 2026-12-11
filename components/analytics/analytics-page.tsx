"use client";

import { useEffect, useState } from "react";

import { AuditActivityReport } from "@/components/rack-centre/audit/audit-activity-report";
import { HseCompletionReport } from "@/components/rack-centre/hse/hse-completion-report";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { useRackCentreVisual } from "@/components/rack-centre/visual";
import { AnalyticsDashboard } from "@/components/analytics/analytics-dashboard";
import { AuditReportsPanel } from "@/components/analytics/audit-reports-panel";
import { BranchAnalyticsPanel } from "@/components/analytics/branch-analytics-panel";
import { ExportCenter } from "@/components/analytics/export-center";
import { HostAnalyticsPanel } from "@/components/analytics/host-analytics-panel";
import { VisitorMixReport } from "@/components/analytics/visitor-mix-report";
import { Button } from "@/components/ui/button";
import { listBranches, type BranchSummary } from "@/lib/api/branches";
import { cn } from "@/lib/utils/cn";

type AnalyticsTab =
  | "dashboard"
  | "branches"
  | "hosts"
  | "exports"
  | "audit"
  | "audit-activity"
  | "hse";

const TABS: Array<{ id: AnalyticsTab; label: string }> = [
  { id: "dashboard", label: "Dashboard" },
  { id: "branches", label: "Branches" },
  { id: "hosts", label: "Hosts" },
  { id: "audit", label: "Audit" },
  { id: "exports", label: "Exports" },
];

const REPORTS: Array<{ id: AnalyticsTab; label: string; summary: string }> = [
  {
    id: "dashboard",
    label: "Floor activity",
    summary: "Arrivals, people on site, and departures.",
  },
  {
    id: "hosts",
    label: "Host load",
    summary: "Which hosts are receiving visitors.",
  },
  {
    id: "branches",
    label: "Site activity",
    summary: "Movement at each Rack Centre location.",
  },
  {
    id: "audit",
    label: "Operational record",
    summary: "Actions recorded for this workspace.",
  },
  {
    id: "audit-activity",
    label: "Audit Activity",
    summary: "Event counts, types, and categories from the audit log.",
  },
  {
    id: "hse",
    label: "Induction completions",
    summary: "Who finished the site induction, the request, and when it expires.",
  },
  {
    id: "exports",
    label: "Downloads",
    summary: "Visit and audit files for operations.",
  },
];

export function AnalyticsPage() {
  const rackCentre = useRackCentreVisual();
  const [tab, setTab] = useState<AnalyticsTab>("dashboard");
  const [branches, setBranches] = useState<BranchSummary[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);

  useEffect(() => {
    void listBranches()
      .then((response) => setBranches(response.items))
      .finally(() => setBranchesLoading(false));
  }, []);

  const panel = (
    <>
      {tab === "dashboard" ? (
        <AnalyticsDashboard
          branches={branches}
          branchesLoading={branchesLoading}
          refreshNonce={refreshNonce}
        />
      ) : null}
      {tab === "branches" ? (
        <BranchAnalyticsPanel
          branches={branches}
          branchesLoading={branchesLoading}
          refreshNonce={refreshNonce}
        />
      ) : null}
      {tab === "hosts" ? (
        <HostAnalyticsPanel
          branches={branches}
          branchesLoading={branchesLoading}
          refreshNonce={refreshNonce}
        />
      ) : null}
      {tab === "audit" ? (
        <AuditReportsPanel
          branches={branches}
          branchesLoading={branchesLoading}
          refreshNonce={refreshNonce}
        />
      ) : null}
      {tab === "audit-activity" ? <AuditActivityReport /> : null}
      {tab === "hse" ? <HseCompletionReport /> : null}
      {tab === "exports" ? (
        <ExportCenter branches={branches} branchesLoading={branchesLoading} />
      ) : null}
    </>
  );

  if (rackCentre) {
    const selected = REPORTS.find((report) => report.id === tab) ?? REPORTS[0];
    return (
      <RackCentreScreen
        section="Reports"
        title="Operational reports"
        description="How the floor is moving: new and returning visitors, hosts, sites, and the record of what staff did."
        actions={
          <button
            type="button"
            className="outline-btn"
            onClick={() => setRefreshNonce((value) => value + 1)}
          >
            Refresh
          </button>
        }
      >
        <VisitorMixReport refreshNonce={refreshNonce} />
        <div className="rc-library">
          <nav aria-label="Report library">
            <p className="section-label">Report library</p>
            {REPORTS.map((report) => (
              <button
                key={report.id}
                type="button"
                className={tab === report.id ? "catalog-item is-active" : "catalog-item"}
                onClick={() => setTab(report.id)}
              >
                <span>
                  <strong>{report.label}</strong>
                  <small>{report.summary}</small>
                </span>
              </button>
            ))}
          </nav>
          <section className="panel rc-report">
            <h2>{selected.label}</h2>
            <p className="rc-library-summary">{selected.summary}</p>
            <div key={tab} className="rc-panel-swap">
              {panel}
            </div>
          </section>
        </div>
      </RackCentreScreen>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--foreground)]">
            Analytics
          </h1>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            Read-only management visibility across visits, branches, hosts, and audit
            activity
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setRefreshNonce((value) => value + 1)}
        >
          Refresh
        </Button>
      </header>

      <nav className="flex flex-wrap gap-1 border-b border-[var(--border)] pb-px">
        {TABS.map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={tab === item.id ? "secondary" : "ghost"}
            className={cn(
              "h-8 rounded-b-none text-xs",
              tab === item.id && "border border-b-0 border-[var(--border)] bg-[var(--card)]",
            )}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </nav>

      {panel}
    </div>
  );
}
