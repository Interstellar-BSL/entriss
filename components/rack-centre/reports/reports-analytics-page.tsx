"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import {
  ReportDoughnut,
  ReportFunnel,
  ReportGroupedBars,
  ReportHorizontalBars,
  ReportHourBars,
  ReportMovementTrend,
  ReportsActivityChart,
} from "@/components/rack-centre/reports/report-charts";
import { ReportFiltersToolbar } from "@/components/rack-centre/reports/report-filters";
import {
  ReportChartCard,
  ReportDetailsDisclosure,
  ReportEmptyState,
  ReportMetricCard,
  ReportMetricGrid,
  ReportPanel,
  ReportTwoCol,
} from "@/components/rack-centre/reports/report-layout";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { RackStatus } from "@/components/rack-centre/table/rack-status";
import {
  getPeopleOnSiteReport,
  getPreCheckCompletionReport,
  getCheckInTimeReport,
  type CheckInTimeReport,
  type PeopleOnSiteReport,
  type PreCheckCompletionReport,
} from "@/lib/api/operational-reports";
import { getReportsDashboard, type ReportsDashboard } from "@/lib/api/reports-dashboard";
import { listBranches, type BranchSummary } from "@/lib/api/branches";
import { listHse, type HseRecord } from "@/lib/api/hse";
import { formatDurationMs } from "@/lib/rack-centre/operational-reports";
import { formatDisplayDateTime } from "@/lib/datetime/display";

const REPORTS = [
  "Visitors Onsite",
  "Visitor Activity",
  "Company Visits",
  "Check-In / Check-Out",
  "HSE Compliance",
  "Pre-Check-In Completion",
  "Average Check-In Time",
  "Returning Visitors",
] as const;

type ReportName = (typeof REPORTS)[number];

const OVERVIEW_REPORTS: ReportName[] = [
  "Visitor Activity",
  "Company Visits",
  "Check-In / Check-Out",
  "Returning Visitors",
];

function defaultDateInputs() {
  const to = new Date();
  const from = new Date(to.getTime() - 6 * 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

function dash(value: string | number | null | undefined, loading: boolean) {
  if (loading) return "—";
  if (value == null || value === "") return "—";
  return String(value);
}

function hseTrend(records: HseRecord[]) {
  const buckets = new Map<string, number>();
  for (const row of records) {
    if (!row.completedAt) continue;
    const key = row.completedAt.slice(0, 10);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-14)
    .map(([label, count]) => ({
      label: label.slice(5),
      primary: count,
      secondary: 0,
    }));
}

export function ReportsAnalyticsPage() {
  const router = useRouter();
  const initialDates = useMemo(() => defaultDateInputs(), []);
  const [report, setReport] = useState<ReportName>("Visitor Activity");
  const [branches, setBranches] = useState<BranchSummary[]>([]);
  const [dateFrom, setDateFrom] = useState(initialDates.from);
  const [dateTo, setDateTo] = useState(initialDates.to);
  const [branchId, setBranchId] = useState("");
  const [dashboard, setDashboard] = useState<ReportsDashboard | null>(null);
  const [people, setPeople] = useState<PeopleOnSiteReport | null>(null);
  const [precheck, setPrecheck] = useState<PreCheckCompletionReport | null>(null);
  const [timing, setTiming] = useState<CheckInTimeReport | null>(null);
  const [hseValid, setHseValid] = useState<HseRecord[]>([]);
  const [hseExpired, setHseExpired] = useState<HseRecord[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [tabLoading, setTabLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const filterParams = useMemo(
    () => ({
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      branchId: branchId || undefined,
    }),
    [dateFrom, dateTo, branchId],
  );

  const needsOverview = OVERVIEW_REPORTS.includes(report);

  useEffect(() => {
    void listBranches()
      .then((result) => setBranches(result.items.filter((branch) => branch.isActive)))
      .catch(() => setBranches([]));
  }, []);

  useEffect(() => {
    if (!needsOverview) return;
    let cancelled = false;
    setOverviewLoading(true);
    void getReportsDashboard(filterParams)
      .then((overview) => {
        if (!cancelled) {
          setDashboard(overview);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Reports could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setOverviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [needsOverview, filterParams, refreshNonce]);

  useEffect(() => {
    let cancelled = false;
    const needsPeople = report === "Visitors Onsite";
    const needsPrecheck = report === "Pre-Check-In Completion";
    const needsTiming = report === "Average Check-In Time";
    const needsHse = report === "HSE Compliance";
    if (!needsPeople && !needsPrecheck && !needsTiming && !needsHse) return;

    setTabLoading(true);
    void (async () => {
      try {
        const tasks: Promise<void>[] = [];
        if (needsPeople) {
          tasks.push(
            getPeopleOnSiteReport({}).then((result) => {
              if (!cancelled) setPeople(result);
            }),
          );
        }
        if (needsPrecheck) {
          tasks.push(
            getPreCheckCompletionReport({
              dateFrom: filterParams.dateFrom,
              dateTo: filterParams.dateTo,
            }).then((result) => {
              if (!cancelled) setPrecheck(result);
            }),
          );
        }
        if (needsTiming) {
          tasks.push(
            getCheckInTimeReport().then((result) => {
              if (!cancelled) setTiming(result);
            }),
          );
        }
        if (needsHse) {
          tasks.push(
            Promise.all([listHse({ status: "Valid" }), listHse({ status: "Expired" })]).then(
              ([valid, expired]) => {
                if (!cancelled) {
                  setHseValid(valid.items);
                  setHseExpired(expired.items);
                }
              },
            ),
          );
        }
        await Promise.all(tasks);
        if (!cancelled) setError(null);
      } catch {
        if (!cancelled) setError("Report details could not be loaded.");
      } finally {
        if (!cancelled) setTabLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [report, filterParams, refreshNonce]);

  function exportHref() {
    const params = new URLSearchParams();
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    if (branchId) params.set("branchId", branchId);
    params.set("format", "csv");
    if (report === "Visitors Onsite") return "/api/v1/rack-centre/reports/people-on-site?format=csv";
    if (report === "HSE Compliance") return "/api/v1/hse?format=csv&status=Valid";
    if (report === "Pre-Check-In Completion") {
      return `/api/v1/rack-centre/reports/precheck-completion?${params.toString()}`;
    }
    if (report === "Average Check-In Time") {
      return "/api/v1/rack-centre/reports/check-in-time?format=csv";
    }
    if (report === "Check-In / Check-Out") {
      params.set("export", "movements");
      return `/api/v1/rack-centre/reports/overview?${params.toString()}`;
    }
    if (report === "Returning Visitors") {
      params.set("export", "returning");
      return `/api/v1/rack-centre/reports/overview?${params.toString()}`;
    }
    params.set("export", "companies");
    return `/api/v1/rack-centre/reports/overview?${params.toString()}`;
  }

  const overviewPending = overviewLoading && !dashboard;
  const hseComplianceRate =
    hseValid.length + hseExpired.length === 0
      ? null
      : Math.round((hseValid.length / (hseValid.length + hseExpired.length)) * 1000) / 10;

  const timingSegments = timing && !timing.emptyMessage
    ? [
        { name: "Pre-registered", count: timing.segments.pre_registered.count },
        { name: "Assisted", count: timing.segments.assisted.count },
        { name: "Returning", count: timing.segments.returning.count },
      ]
    : [];

  const returningFirstTime = dashboard
    ? Math.max(0, dashboard.returningKpis.checkedInVisitors - dashboard.returningKpis.returningVisitors)
    : 0;

  return (
    <RackCentreScreen
      section="Insights"
      title="Reports & Analytics"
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
      <div className="report-layout">
        <aside className="report-nav" aria-label="Report categories">
          {REPORTS.map((name) => (
            <button
              key={name}
              type="button"
              className={report === name ? "active" : undefined}
              onClick={() => setReport(name)}
            >
              {name}
              <RackIcon name="chevron" size={14} />
            </button>
          ))}
        </aside>

        <div className="report-content">
          <ReportFiltersToolbar
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDatesChange={({ dateFrom: nextFrom, dateTo: nextTo }) => {
              setDateFrom(nextFrom);
              setDateTo(nextTo);
            }}
            branchId={branchId}
            branches={branches}
            onBranchChange={setBranchId}
            exportHref={exportHref()}
          />

          {error ? <p className="notice alert">{error}</p> : null}

          {report === "Visitors Onsite" ? (
            <>
              <ReportMetricGrid>
                <ReportMetricCard
                  label="Currently Onsite"
                  value={dash(people?.kpis.currentlyOnsite, tabLoading && !people)}
                  detail="Checked in and not checked out"
                  tone="blue"
                  icon="users"
                />
                <ReportMetricCard
                  label="Arrivals Today"
                  value={dash(people?.kpis.checkedInToday, tabLoading && !people)}
                  detail="Lagos calendar day"
                  tone="green"
                  icon="check"
                />
                <ReportMetricCard
                  label="Average Onsite Duration"
                  value={dash(people?.kpis.averageOnsiteDurationLabel, tabLoading && !people)}
                  detail={people?.kpis.averageOnsiteDurationDetail ?? "Current onsite visitors"}
                  tone="amber"
                  icon="history"
                />
              </ReportMetricGrid>
              <ReportTwoCol>
                <ReportChartCard
                  title="Onsite activity by hour"
                  description="Check-in hour for currently onsite visitors"
                >
                  {tabLoading && !people ? (
                    <ReportEmptyState>Loading…</ReportEmptyState>
                  ) : (
                    <ReportHourBars
                      hours={people?.charts.byHour ?? []}
                      ariaLabel="Onsite visitors by check-in hour"
                    />
                  )}
                </ReportChartCard>
                <ReportChartCard
                  title="Visitors by company"
                  description="Companies represented onsite now"
                >
                  <ReportHorizontalBars
                    rows={(people?.charts.byCompany ?? []).map((row) => ({
                      name: row.name,
                      count: row.count,
                      percent: row.percent,
                    }))}
                    ariaLabel="Onsite visitors by company"
                    emptyLabel="No onsite company breakdown."
                  />
                </ReportChartCard>
              </ReportTwoCol>
              <ReportDetailsDisclosure title="View onsite records">
                {!people || people.items.length === 0 ? (
                  <ReportEmptyState>No visitors are currently on site.</ReportEmptyState>
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Visitor</th>
                          <th>Company</th>
                          <th>Host</th>
                          <th>Site</th>
                          <th>Check-in</th>
                          <th>Duration</th>
                        </tr>
                      </thead>
                      <tbody>
                        {people.items.map((row) => (
                          <tr key={row.visitId}>
                            <td><strong>{row.visitorName}</strong></td>
                            <td>{row.company}</td>
                            <td>{row.host}</td>
                            <td>{row.approvedSite}</td>
                            <td>{row.checkedInLabel}</td>
                            <td>{row.onsiteDuration}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </ReportDetailsDisclosure>
            </>
          ) : null}

          {report === "Visitor Activity" ? (
            <>
              <ReportMetricGrid>
                <ReportMetricCard
                  label="Total Visitor Events"
                  value={dash(dashboard?.kpis.totalVisitorEvents, overviewPending)}
                  detail={dashboard?.kpis.totalVisitorEventsDetail ?? "Check-ins, check-outs and requests"}
                  tone="blue"
                  icon="file"
                />
                <ReportMetricCard
                  label="Check-In Rate"
                  value={dash(dashboard?.kpis.checkInRateLabel, overviewPending)}
                  detail={dashboard?.kpis.checkInRateDetail ?? "Eligible expected arrivals"}
                  tone="green"
                  icon="users"
                />
                <ReportMetricCard
                  label="Average Visit Duration"
                  value={dash(dashboard?.kpis.averageVisitDurationLabel, overviewPending)}
                  detail={dashboard?.kpis.averageVisitDurationDetail ?? "Completed visits only"}
                  tone="amber"
                  icon="history"
                />
              </ReportMetricGrid>
              <ReportChartCard
                title="Visitor Activity"
                description="Daily movement across Rack Centre locations"
                status={
                  <span className="status info">
                    <i />
                    {dashboard
                      ? `Updated ${new Date(dashboard.generatedAt).toLocaleTimeString()}`
                      : overviewLoading
                        ? "Loading"
                        : "—"}
                  </span>
                }
              >
                {overviewPending ? (
                  <ReportEmptyState>Loading activity…</ReportEmptyState>
                ) : (
                  <ReportsActivityChart points={dashboard?.activityTrend ?? []} />
                )}
              </ReportChartCard>
              <ReportPanel
                title="Company breakdown"
                description="Highest visitor activity this period"
                action={
                  <button
                    type="button"
                    className="text-btn"
                    onClick={() => setReport("Company Visits")}
                  >
                    Drill down <RackIcon name="arrow" size={14} />
                  </button>
                }
                className="company-breakdown"
              >
                <ReportHorizontalBars
                  rows={(dashboard?.companies ?? []).map((row) => ({
                    name: row.name,
                    count: row.visits,
                    percent: row.percent,
                  }))}
                  ariaLabel="Company visit breakdown"
                  emptyLabel="No company activity in this period."
                />
              </ReportPanel>
            </>
          ) : null}

          {report === "Company Visits" ? (
            <>
              <ReportMetricGrid>
                <ReportMetricCard
                  label="Total Company Visits"
                  value={dash(dashboard?.companyKpis.totalCompanyVisits, overviewPending)}
                  detail="Visits linked to companies in period"
                  tone="blue"
                  icon="file"
                />
                <ReportMetricCard
                  label="Unique Companies"
                  value={dash(dashboard?.companyKpis.uniqueCompanies, overviewPending)}
                  detail="Distinct company names"
                  tone="green"
                  icon="building"
                />
                <ReportMetricCard
                  label="Most Active Company"
                  value={dash(dashboard?.companyKpis.mostActiveCompany, overviewPending)}
                  detail={
                    dashboard
                      ? `${dashboard.companyKpis.mostActiveCompanyVisits} visits`
                      : "Highest visit count"
                  }
                  tone="amber"
                  icon="users"
                />
              </ReportMetricGrid>
              <ReportTwoCol>
                <ReportChartCard
                  title="Top companies"
                  description="Ranked by visit activity"
                >
                  <ReportHorizontalBars
                    rows={(dashboard?.companies ?? []).slice(0, 10).map((row) => ({
                      name: row.name,
                      count: row.visits,
                      percent: row.percent,
                    }))}
                    ariaLabel="Top companies by visits"
                    emptyLabel="No company activity in this period."
                  />
                </ReportChartCard>
                <ReportChartCard
                  title="Company activity trend"
                  description="Daily access requests as activity signal"
                >
                  {overviewPending ? (
                    <ReportEmptyState>Loading…</ReportEmptyState>
                  ) : (
                    <ReportGroupedBars
                      points={(dashboard?.activityTrend ?? []).map((point) => ({
                        label: point.label,
                        primary: point.accessRequests,
                        secondary: point.checkIns,
                      }))}
                      primaryLabel="Access requests"
                      secondaryLabel="Check-ins"
                      ariaLabel="Company-linked activity trend"
                    />
                  )}
                </ReportChartCard>
              </ReportTwoCol>
              <ReportDetailsDisclosure title="View company ranking">
                <ReportHorizontalBars
                  rows={(dashboard?.companies ?? []).map((row) => ({
                    name: row.name,
                    count: row.visits,
                    percent: row.percent,
                  }))}
                  ariaLabel="Full company ranking"
                  emptyLabel="No companies to list."
                />
                <div className="report-details-actions">
                  {(dashboard?.companies ?? []).slice(0, 5).map((row) => (
                    <button
                      key={row.name}
                      type="button"
                      className="text-btn"
                      onClick={() => router.push(`/visits?company=${encodeURIComponent(row.name)}`)}
                    >
                      Open {row.name}
                    </button>
                  ))}
                </div>
              </ReportDetailsDisclosure>
            </>
          ) : null}

          {report === "Check-In / Check-Out" ? (
            <>
              <ReportMetricGrid>
                <ReportMetricCard
                  label="Total Check-Ins"
                  value={dash(dashboard?.movementKpis.totalCheckIns, overviewPending)}
                  detail="In selected period"
                  tone="green"
                  icon="check"
                />
                <ReportMetricCard
                  label="Total Check-Outs"
                  value={dash(dashboard?.movementKpis.totalCheckOuts, overviewPending)}
                  detail="In selected period"
                  tone="amber"
                  icon="logout"
                />
                <ReportMetricCard
                  label="Currently Onsite"
                  value={dash(dashboard?.movementKpis.currentlyOnsite, overviewPending)}
                  detail="Checked in now"
                  tone="blue"
                  icon="users"
                />
              </ReportMetricGrid>
              <ReportTwoCol>
                <ReportChartCard
                  title="Daily check-in vs checkout"
                  description="Movement by day in the selected range"
                >
                  {overviewPending ? (
                    <ReportEmptyState>Loading…</ReportEmptyState>
                  ) : (
                    <ReportMovementTrend points={dashboard?.activityTrend ?? []} />
                  )}
                </ReportChartCard>
                <ReportChartCard
                  title="Movement breakdown"
                  description="Share of check-ins and check-outs"
                >
                  <ReportDoughnut
                    slices={[
                      {
                        label: "Check-ins",
                        value: dashboard?.movementKpis.totalCheckIns ?? 0,
                        color: "#0d9488",
                      },
                      {
                        label: "Check-outs",
                        value: dashboard?.movementKpis.totalCheckOuts ?? 0,
                        color: "#8391a7",
                      },
                    ]}
                    ariaLabel="Check-in versus checkout share"
                    emptyLabel="No movement recorded in this period."
                  />
                </ReportChartCard>
              </ReportTwoCol>
              <ReportDetailsDisclosure title="View movement records">
                {(dashboard?.movements.length ?? 0) === 0 ? (
                  <ReportEmptyState>No check-in or checkout events in this period.</ReportEmptyState>
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Type</th>
                          <th>When</th>
                          <th>Visitor</th>
                          <th>Company</th>
                          <th>Site</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard?.movements.map((row) => (
                          <tr key={row.id}>
                            <td>{row.type}</td>
                            <td>{row.atLabel}</td>
                            <td>{row.visitorName}</td>
                            <td>{row.company}</td>
                            <td>{row.site}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </ReportDetailsDisclosure>
            </>
          ) : null}

          {report === "HSE Compliance" ? (
            <>
              <ReportMetricGrid>
                <ReportMetricCard
                  label="Valid Inductions"
                  value={dash(hseValid.length, tabLoading && hseValid.length === 0 && hseExpired.length === 0)}
                  detail="Current valid records"
                  tone="green"
                  icon="check"
                />
                <ReportMetricCard
                  label="Expired Inductions"
                  value={dash(hseExpired.length, tabLoading && hseValid.length === 0 && hseExpired.length === 0)}
                  detail="Require renewal"
                  tone="red"
                  icon="logout"
                />
                <ReportMetricCard
                  label="Compliance Rate"
                  value={
                    tabLoading && hseValid.length === 0 && hseExpired.length === 0
                      ? "—"
                      : hseComplianceRate == null
                        ? "No induction records"
                        : `${hseComplianceRate}%`
                  }
                  detail="Valid ÷ (valid + expired)"
                  tone="blue"
                  icon="file"
                />
              </ReportMetricGrid>
              <ReportTwoCol>
                <ReportChartCard
                  title="Valid vs expired"
                  description="Current induction status mix"
                >
                  <ReportDoughnut
                    slices={[
                      { label: "Valid", value: hseValid.length, color: "#0d9488" },
                      { label: "Expired", value: hseExpired.length, color: "#e25555" },
                    ]}
                    ariaLabel="Valid versus expired inductions"
                    emptyLabel="No induction records."
                  />
                </ReportChartCard>
                <ReportChartCard
                  title="Induction completion trend"
                  description="Completions by date from loaded records"
                >
                  <ReportGroupedBars
                    points={hseTrend([...hseValid, ...hseExpired])}
                    primaryLabel="Completions"
                    secondaryLabel=""
                    ariaLabel="Induction completion trend"
                    emptyLabel="No completion dates to chart."
                  />
                </ReportChartCard>
              </ReportTwoCol>
              <ReportDetailsDisclosure title="View induction records">
                {hseValid.length === 0 && hseExpired.length === 0 ? (
                  <ReportEmptyState>No induction records.</ReportEmptyState>
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Visitor</th>
                          <th>Company</th>
                          <th>Completed</th>
                          <th>Expires</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...hseValid, ...hseExpired].map((row) => (
                          <tr key={row.id}>
                            <td><strong>{row.visitorName}</strong></td>
                            <td>{row.company || "—"}</td>
                            <td>{formatDisplayDateTime(row.completedAt) ?? "—"}</td>
                            <td>{formatDisplayDateTime(row.validUntil) ?? "—"}</td>
                            <td>
                              <RackStatus tone={row.status === "Expired" ? "danger" : "success"}>
                                {row.status}
                              </RackStatus>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </ReportDetailsDisclosure>
            </>
          ) : null}

          {report === "Pre-Check-In Completion" ? (
            <>
              <ReportMetricGrid>
                <ReportMetricCard
                  label="Eligible Invitations"
                  value={dash(precheck?.eligibleInvited, tabLoading && !precheck)}
                  detail="Non-revoked invitations"
                  tone="blue"
                  icon="file"
                />
                <ReportMetricCard
                  label="Completed"
                  value={dash(precheck?.completedPreCheckIns, tabLoading && !precheck)}
                  detail="Finished pre-check-in"
                  tone="green"
                  icon="check"
                />
                <ReportMetricCard
                  label="Completion Rate"
                  value={dash(precheck?.completionRateLabel, tabLoading && !precheck)}
                  detail={
                    precheck
                      ? `${precheck.incomplete} incomplete`
                      : "Completed ÷ eligible invited"
                  }
                  tone="amber"
                  icon="users"
                />
              </ReportMetricGrid>
              <ReportTwoCol>
                <ReportChartCard
                  title="Completion funnel"
                  description="Eligible invitations through completion"
                >
                  {tabLoading && !precheck ? (
                    <ReportEmptyState>Loading…</ReportEmptyState>
                  ) : (
                    <ReportFunnel
                      steps={[
                        { label: "Eligible", value: precheck?.eligibleInvited ?? 0 },
                        { label: "Completed", value: precheck?.completedPreCheckIns ?? 0 },
                        { label: "Incomplete", value: precheck?.incomplete ?? 0 },
                      ]}
                      ariaLabel="Pre-check-in completion funnel"
                    />
                  )}
                </ReportChartCard>
                <ReportChartCard
                  title="Completed vs incomplete"
                  description="Share of eligible invitations"
                >
                  <ReportDoughnut
                    slices={[
                      {
                        label: "Completed",
                        value: precheck?.completedPreCheckIns ?? 0,
                        color: "#0d9488",
                      },
                      {
                        label: "Incomplete",
                        value: precheck?.incomplete ?? 0,
                        color: "#d97706",
                      },
                    ]}
                    ariaLabel="Completed versus incomplete pre-check-ins"
                    emptyLabel="No eligible invitations in this period."
                  />
                </ReportChartCard>
              </ReportTwoCol>
              <ReportDetailsDisclosure title="View completion definition">
                <p className="report-details-copy">
                  {precheck?.denominatorDefinition ?? "Eligible invited visitors"}
                </p>
              </ReportDetailsDisclosure>
            </>
          ) : null}

          {report === "Average Check-In Time" ? (
            <>
              <ReportMetricGrid>
                <ReportMetricCard
                  label="Average Processing Time"
                  value={
                    tabLoading && !timing
                      ? "—"
                      : timing?.emptyMessage
                        ? "No measured check-ins yet"
                        : timing?.labels.overallAverage ?? "—"
                  }
                  detail="QR scan through kiosk check-in"
                  tone="blue"
                  icon="history"
                />
                <ReportMetricCard
                  label="Fastest Check-In"
                  value={
                    tabLoading && !timing
                      ? "—"
                      : timing?.emptyMessage
                        ? "—"
                        : timing?.labels.overallMin ?? "—"
                  }
                  detail="Minimum measured"
                  tone="green"
                  icon="check"
                />
                <ReportMetricCard
                  label="Slowest Check-In"
                  value={
                    tabLoading && !timing
                      ? "—"
                      : timing?.emptyMessage
                        ? "—"
                        : timing?.labels.overallMax ?? "—"
                  }
                  detail="Maximum measured"
                  tone="amber"
                  icon="logout"
                />
              </ReportMetricGrid>
              <ReportTwoCol>
                <ReportChartCard
                  title="Processing-time trend"
                  description="Measured kiosk timings by visitor segment"
                >
                  {tabLoading && !timing ? (
                    <ReportEmptyState>Loading…</ReportEmptyState>
                  ) : timing?.emptyMessage ? (
                    <ReportChartCardEmpty />
                  ) : (
                    <ReportGroupedBars
                      points={[
                        {
                          label: "Pre-reg",
                          primary: timing?.segments.pre_registered.averageMs
                            ? Math.round(timing.segments.pre_registered.averageMs / 1000)
                            : 0,
                          secondary: timing?.segments.pre_registered.medianMs
                            ? Math.round(timing.segments.pre_registered.medianMs / 1000)
                            : 0,
                        },
                        {
                          label: "Assisted",
                          primary: timing?.segments.assisted.averageMs
                            ? Math.round(timing.segments.assisted.averageMs / 1000)
                            : 0,
                          secondary: timing?.segments.assisted.medianMs
                            ? Math.round(timing.segments.assisted.medianMs / 1000)
                            : 0,
                        },
                        {
                          label: "Returning",
                          primary: timing?.segments.returning.averageMs
                            ? Math.round(timing.segments.returning.averageMs / 1000)
                            : 0,
                          secondary: timing?.segments.returning.medianMs
                            ? Math.round(timing.segments.returning.medianMs / 1000)
                            : 0,
                        },
                      ]}
                      primaryLabel="Average (s)"
                      secondaryLabel="Median (s)"
                      ariaLabel="Processing time by segment"
                    />
                  )}
                </ReportChartCard>
                <ReportChartCard
                  title="First-time vs returning"
                  description="Measured check-ins by segment count"
                >
                  {timing?.emptyMessage ? (
                    <ReportChartCardEmpty />
                  ) : (
                    <ReportHorizontalBars
                      rows={timingSegments}
                      ariaLabel="Measured check-ins by segment"
                      emptyLabel="No measured check-ins yet"
                    />
                  )}
                </ReportChartCard>
              </ReportTwoCol>
              <ReportDetailsDisclosure title="View segment table">
                {timing?.emptyMessage ? (
                  <ReportEmptyState>{timing.emptyMessage}</ReportEmptyState>
                ) : timing ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Segment</th>
                          <th>Count</th>
                          <th>Average</th>
                          <th>Median</th>
                          <th>Min</th>
                          <th>Max</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            ["pre_registered", "Fully pre-registered"],
                            ["assisted", "Assisted / incomplete"],
                            ["returning", "Returning visitors"],
                          ] as const
                        ).map(([key, label]) => {
                          const row = timing.segments[key];
                          return (
                            <tr key={key}>
                              <td>{label}</td>
                              <td>{row.count}</td>
                              <td>{formatDurationMs(row.averageMs)}</td>
                              <td>{formatDurationMs(row.medianMs)}</td>
                              <td>{formatDurationMs(row.minMs)}</td>
                              <td>{formatDurationMs(row.maxMs)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </ReportDetailsDisclosure>
            </>
          ) : null}

          {report === "Returning Visitors" ? (
            <>
              <ReportMetricGrid>
                <ReportMetricCard
                  label="Returning Visitors"
                  value={dash(dashboard?.returningKpis.returningVisitors, overviewPending)}
                  detail="More than one check-in"
                  tone="blue"
                  icon="users"
                />
                <ReportMetricCard
                  label="Repeat Visits"
                  value={dash(dashboard?.returningKpis.repeatVisits, overviewPending)}
                  detail="Check-ins by returning visitors"
                  tone="green"
                  icon="history"
                />
                <ReportMetricCard
                  label="Return Rate"
                  value={dash(dashboard?.returningKpis.returnRateLabel, overviewPending)}
                  detail={
                    dashboard
                      ? `${dashboard.returningKpis.returningVisitors} / ${dashboard.returningKpis.checkedInVisitors} checked-in visitors`
                      : "Returning ÷ checked-in visitors"
                  }
                  tone="amber"
                  icon="file"
                />
              </ReportMetricGrid>
              <ReportTwoCol>
                <ReportChartCard
                  title="First-time vs returning"
                  description="Checked-in visitor composition"
                >
                  <ReportDoughnut
                    slices={[
                      {
                        label: "Returning",
                        value: dashboard?.returningKpis.returningVisitors ?? 0,
                        color: "#1565d8",
                      },
                      {
                        label: "First-time",
                        value: returningFirstTime,
                        color: "#94a3b8",
                      },
                    ]}
                    ariaLabel="First-time versus returning visitors"
                    emptyLabel="No checked-in visitors to compare."
                  />
                </ReportChartCard>
                <ReportChartCard
                  title="Repeat-visit frequency"
                  description="Top returning visitors by check-in count"
                >
                  <ReportHorizontalBars
                    rows={(dashboard?.returning.items ?? []).slice(0, 10).map((row) => ({
                      name: row.visitorName,
                      count: row.visitCount,
                    }))}
                    ariaLabel="Repeat visit frequency"
                    emptyLabel="No returning visitors matched."
                  />
                </ReportChartCard>
              </ReportTwoCol>
              <ReportDetailsDisclosure title="View returning visitor records">
                {(dashboard?.returning.items.length ?? 0) === 0 ? (
                  <ReportEmptyState>No returning visitors matched.</ReportEmptyState>
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Visitor</th>
                          <th>Company</th>
                          <th>Visits</th>
                          <th>Last check-in</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard?.returning.items.map((row) => (
                          <tr
                            key={row.visitorId}
                            style={{ cursor: "pointer" }}
                            onClick={() => router.push(`/visitors/${row.visitorId}`)}
                          >
                            <td><strong>{row.visitorName}</strong></td>
                            <td>{row.company}</td>
                            <td>{row.visitCount}</td>
                            <td>{row.lastCheckInLabel}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </ReportDetailsDisclosure>
            </>
          ) : null}
        </div>
      </div>
    </RackCentreScreen>
  );
}

function ReportChartCardEmpty() {
  return (
    <div className="report-chart-empty" role="img" aria-label="No measured check-ins yet">
      <div className="report-chart-empty-visual" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p>No measured check-ins yet</p>
    </div>
  );
}
