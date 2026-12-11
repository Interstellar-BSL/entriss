"use client";

import { useEffect, useState } from "react";

import { RackCentreScreen } from "@/components/rack-centre/screen";
import { listHse, type HseList, type HseRecord } from "@/lib/api/hse";
import { formatDisplayDateTime } from "@/lib/datetime/display";

const STATUSES = ["", "Not started", "In progress", "Completed", "Expired"] as const;

function badgeClass(status: HseRecord["status"]) {
  if (status === "Completed") {
    return "badge positive";
  }
  if (status === "Expired" || status === "In progress") {
    return "badge warning";
  }
  return "badge";
}

export function HseManagementPage() {
  const [visitor, setVisitor] = useState("");
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [data, setData] = useState<HseList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void listHse({
      visitor: visitor.trim() || undefined,
      status: status || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    })
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("HSE records are unavailable.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [visitor, status, dateFrom, dateTo]);

  const counts = data?.counts;

  return (
    <RackCentreScreen
      section="HSE management"
      title="HSE management"
      description="Induction records for this workspace."
    >
      <div className="metrics">
        <article className="metric-card">
          <div className="metric-top"><span>Pending inductions</span></div>
          <div className="metric-value">{counts?.pending ?? "—"}</div>
        </article>
        <article className="metric-card">
          <div className="metric-top"><span>Completed inductions</span></div>
          <div className="metric-value">{counts?.completed ?? "—"}</div>
        </article>
        <article className="metric-card">
          <div className="metric-top"><span>Expired inductions</span></div>
          <div className="metric-value">{counts?.expired ?? "—"}</div>
        </article>
        <article className="metric-card">
          <div className="metric-top"><span>Expiring soon</span></div>
          <div className="metric-value">{counts?.expiringSoon ?? "—"}</div>
        </article>
      </div>

      <section className="panel" style={{ marginTop: 18 }}>
        <h2>Induction register</h2>
        <p className="rc-library-summary">
          {data
            ? `${data.requirement.title}, version ${data.requirement.courseVersion}. Valid for ${data.requirement.validityDays} days.`
            : "Site safety induction"}
        </p>
        <div className="form-grid">
          <label className="field">
            Visitor
            <input
              value={visitor}
              onChange={(event) => setVisitor(event.target.value)}
              placeholder="Name or company"
            />
          </label>
          <label className="field">
            Status
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              {STATUSES.map((item) => (
                <option key={item || "all"} value={item}>
                  {item || "All statuses"}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            From
            <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          </label>
          <label className="field">
            To
            <input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          </label>
        </div>
        {error ? <p className="notice alert">{error}</p> : null}
        {loading ? <p className="empty">Loading induction records…</p> : null}
        {!loading && data && data.items.length === 0 ? (
          <p className="empty">No induction records match these filters.</p>
        ) : null}
        {!loading && data && data.items.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Visitor</th>
                  <th>Company</th>
                  <th>Status</th>
                  <th>Completed</th>
                  <th>Valid until</th>
                  <th>Version</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.visitorName}</strong></td>
                    <td>{item.company || "—"}</td>
                    <td><span className={badgeClass(item.status)}>{item.status}</span></td>
                    <td>{formatDisplayDateTime(item.completedAt) ?? "—"}</td>
                    <td>{formatDisplayDateTime(item.validUntil) ?? "—"}</td>
                    <td>{item.courseVersion}</td>
                    <td>{item.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </RackCentreScreen>
  );
}
