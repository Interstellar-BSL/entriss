"use client";

import { useEffect, useState } from "react";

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
  | "audit";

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
    label: "Visit status",
    summary: "Arrivals, departures, and the current visit picture.",
  },
  {
    id: "hosts",
    label: "Visitors by host",
    summary: "How visits are distributed across hosts.",
  },
  {
    id: "branches",
    label: "Site activity",
    summary: "Visit activity for each location.",
  },
  {
    id: "audit",
    label: "Audit activity",
    summary: "Operational events recorded for this workspace.",
  },
  {
    id: "exports",
    label: "Exports",
    summary: "Download the existing visit and audit exports.",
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
        title="Reports & analytics"
        description="New and returning visitors, arrivals, and site activity."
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
                className={tab === report.id ? "is-active" : undefined}
                onClick={() => setTab(report.id)}
              >
                <span>{report.label}</span>
                <span aria-hidden="true">›</span>
              </button>
            ))}
          </nav>
          <section className="panel">
            <h2>{selected.label}</h2>
            <p className="rc-library-summary">{selected.summary}</p>
            {panel}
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
