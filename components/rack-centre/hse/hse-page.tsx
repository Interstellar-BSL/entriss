"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import { RackCentreScreen } from "@/components/rack-centre/screen";
import { listHse, type HseList, type HseRecord } from "@/lib/api/hse";
import { formatDisplayDateTime } from "@/lib/datetime/display";

const STATUSES = ["", "Not started", "In progress", "Valid", "Expired"] as const;

function badgeClass(status: HseRecord["status"]) {
  if (status === "Valid") {
    return "badge positive";
  }
  if (status === "Expired") {
    return "badge danger";
  }
  if (status === "In progress") {
    return "badge warning";
  }
  return "badge";
}

export function HseManagementPage() {
  const searchParams = useSearchParams();
  const [visitor, setVisitor] = useState(searchParams.get("visitor") ?? "");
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
      section="Onsite Operations"
      title="HSE Management"
      description="Who still needs the site induction, who is current, and who is about to expire."
    >
      <div className="hse-stack">
        <div className="metrics-grid">
          <div className="metric">
            <div className="metric-icon amber"><span /></div>
            <div>
              <span>Pending Inductions</span>
              <strong>{counts?.pending ?? "—"}</strong>
              <small>Not started or in progress</small>
            </div>
          </div>
          <div className="metric">
            <div className="metric-icon green"><span /></div>
            <div>
              <span>Completed</span>
              <strong>{counts?.completed ?? "—"}</strong>
              <small>Completed and still valid</small>
            </div>
          </div>
          <div className="metric">
            <div className="metric-icon red"><span /></div>
            <div>
              <span>Expired</span>
              <strong>{counts?.expired ?? "—"}</strong>
              <small>Needs a new induction</small>
            </div>
          </div>
          <div className="metric">
            <div className="metric-icon"><span /></div>
            <div>
              <span>Expiring Soon</span>
              <strong>{counts?.expiringSoon ?? "—"}</strong>
              <small>Valid, but close to expiry</small>
            </div>
          </div>
        </div>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2>Induction register</h2>
              <p>
                {data
                  ? `${data.requirement.title} · version ${data.requirement.courseVersion} · valid ${data.requirement.validityDays} days`
                  : "Site safety induction"}
              </p>
            </div>
            <a
              className="outline-btn"
              href={`/api/v1/hse?format=csv${visitor.trim() ? `&visitor=${encodeURIComponent(visitor.trim())}` : ""}${status ? `&status=${encodeURIComponent(status)}` : ""}${dateFrom ? `&dateFrom=${encodeURIComponent(dateFrom)}` : ""}${dateTo ? `&dateTo=${encodeURIComponent(dateTo)}` : ""}`}
            >
              Export CSV
            </a>
          </div>
          <div className="hse-filters">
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
            <div className="table-wrap table-fit">
              <table>
                <thead>
                  <tr>
                    <th>Visitor</th>
                    <th>Request</th>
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
                      <td>{item.requestReference || ""}</td>
                      <td>{item.company || ""}</td>
                      <td>
                        <span className={badgeClass(item.status)}>
                          <span className="badge-dot" />
                          {item.status}
                        </span>
                      </td>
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
      </div>
    </RackCentreScreen>
  );
}
