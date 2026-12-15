"use client";

import { useEffect, useState } from "react";

import { formatDurationMs } from "@/lib/rack-centre/operational-reports";
import {
  getCheckInTimeReport,
  getPeopleOnSiteReport,
  getPreCheckCompletionReport,
  type CheckInTimeReport,
  type PeopleOnSiteReport,
  type PreCheckCompletionReport,
} from "@/lib/api/operational-reports";

type ReportView = "people" | "precheck" | "checkin-time";

export function OperationalReportsPanel({ refreshNonce = 0 }: { refreshNonce?: number }) {
  const [view, setView] = useState<ReportView>("people");
  const [q, setQ] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [people, setPeople] = useState<PeopleOnSiteReport | null>(null);
  const [precheck, setPrecheck] = useState<PreCheckCompletionReport | null>(null);
  const [timing, setTiming] = useState<CheckInTimeReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const load = async () => {
      try {
        if (view === "people") {
          const result = await getPeopleOnSiteReport({ q: q.trim() || undefined });
          if (!cancelled) {
            setPeople(result);
            setError(null);
          }
        } else if (view === "precheck") {
          const result = await getPreCheckCompletionReport({
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
          });
          if (!cancelled) {
            setPrecheck(result);
            setError(null);
          }
        } else {
          const result = await getCheckInTimeReport();
          if (!cancelled) {
            setTiming(result);
            setError(null);
          }
        }
      } catch {
        if (!cancelled) {
          setError("This report could not be loaded.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [view, q, dateFrom, dateTo, refreshNonce]);

  return (
    <div className="hse-stack">
      <div className="hse-filters">
        <label className="field">
          Report
          <select
            value={view}
            onChange={(event) => setView(event.target.value as ReportView)}
          >
            <option value="people">People on site</option>
            <option value="precheck">Pre-check-in completion</option>
            <option value="checkin-time">Average check-in time</option>
          </select>
        </label>
        {view === "people" ? (
          <label className="field">
            Search
            <input
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="Visitor, company, host, request"
            />
          </label>
        ) : null}
        {view === "precheck" ? (
          <>
            <label className="field">
              From
              <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
            </label>
            <label className="field">
              To
              <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
            </label>
          </>
        ) : null}
        {view === "people" ? (
          <a className="outline-btn" href="/api/v1/rack-centre/reports/people-on-site?format=csv">
            Export CSV
          </a>
        ) : null}
      </div>

      {error ? <p className="notice alert">{error}</p> : null}
      {loading ? <p className="empty">Loading report…</p> : null}

      {!loading && view === "people" && people ? (
        people.items.length === 0 ? (
          <p className="empty">No visitors are currently on site.</p>
        ) : (
          <>
            <p className="rc-library-summary">
              {people.total} currently checked in · times shown in {people.timeZone}
              {people.truncated ? " · list truncated" : ""}
            </p>
            <div className="table-wrap table-fit">
              <table>
                <thead>
                  <tr>
                    <th>Visitor</th>
                    <th>Company</th>
                    <th>Host</th>
                    <th>Approved site</th>
                    <th>Check-in</th>
                    <th>Onsite duration</th>
                    <th>Access request</th>
                    <th>Status</th>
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
                      <td>{row.reference}</td>
                      <td>{row.visitStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : null}

      {!loading && view === "precheck" && precheck ? (
        <div className="metrics-grid">
          <div className="metric">
            <div>
              <span>Completion rate</span>
              <strong>{precheck.completionRateLabel}</strong>
              <small>{precheck.denominatorDefinition}</small>
            </div>
          </div>
          <div className="metric">
            <div>
              <span>Eligible invited</span>
              <strong>{precheck.eligibleInvited}</strong>
              <small>Non-revoked invitations</small>
            </div>
          </div>
          <div className="metric">
            <div>
              <span>Completed</span>
              <strong>{precheck.completedPreCheckIns}</strong>
              <small>Finished pre-check-in</small>
            </div>
          </div>
          <div className="metric">
            <div>
              <span>Incomplete</span>
              <strong>{precheck.incomplete}</strong>
              <small>Still open</small>
            </div>
          </div>
        </div>
      ) : null}

      {!loading && view === "checkin-time" && timing ? (
        timing.emptyMessage ? (
          <p className="empty">{timing.emptyMessage}</p>
        ) : (
          <>
            <div className="metrics-grid">
              <div className="metric">
                <div>
                  <span>Measured check-ins</span>
                  <strong>{timing.overall.count}</strong>
                  <small>QR → completed check-in</small>
                </div>
              </div>
              <div className="metric">
                <div>
                  <span>Average</span>
                  <strong>{timing.labels.overallAverage}</strong>
                  <small>Median {timing.labels.overallMedian}</small>
                </div>
              </div>
              <div className="metric">
                <div>
                  <span>Minimum</span>
                  <strong>{timing.labels.overallMin}</strong>
                  <small>Fastest measured</small>
                </div>
              </div>
              <div className="metric">
                <div>
                  <span>Maximum</span>
                  <strong>{timing.labels.overallMax}</strong>
                  <small>Slowest measured</small>
                </div>
              </div>
            </div>
            <div className="table-wrap table-fit">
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
          </>
        )
      ) : null}
    </div>
  );
}
