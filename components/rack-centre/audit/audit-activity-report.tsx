"use client";

import { useEffect, useState } from "react";

import { getAuditActivity, type AuditActivityView } from "@/lib/api/audit-log";

function dayInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function AuditActivityReport() {
  const today = new Date();
  const start = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
  const [dateFrom, setDateFrom] = useState(dayInput(start));
  const [dateTo, setDateTo] = useState(dayInput(today));
  const [data, setData] = useState<AuditActivityView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getAuditActivity({
      dateFrom: dateFrom ? new Date(`${dateFrom}T00:00:00`).toISOString() : undefined,
      dateTo: dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined,
    })
      .then((result) => {
        if (active) {
          setData(result);
          setError(null);
        }
      })
      .catch(() => {
        if (active) {
          setError("Audit activity could not be loaded.");
        }
      });
    return () => {
      active = false;
    };
  }, [dateFrom, dateTo]);

  return (
    <div className="page-stack">
      <div className="filter-group">
        <label className="field">
          From
          <input
            type="date"
            aria-label="Audit activity from"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
          />
        </label>
        <label className="field">
          To
          <input
            type="date"
            aria-label="Audit activity to"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
          />
        </label>
      </div>
      {error ? <p className="notice alert">{error}</p> : null}
      {!data && !error ? <p className="empty">Loading audit activity…</p> : null}
      {data ? (
        <>
          <div className="metrics">
            <article className="metric-card">
              <div className="metric-top">
                <span>Event counts</span>
              </div>
              <div className="metric-value">{data.total}</div>
            </article>
            <article className="metric-card">
              <div className="metric-top">
                <span>Event types</span>
              </div>
              <div className="metric-value">{data.events.length}</div>
            </article>
            <article className="metric-card">
              <div className="metric-top">
                <span>Most active category</span>
              </div>
              <div className="metric-value">{data.categories[0]?.label ?? "None"}</div>
              <div className="metric-foot">
                <span>{data.categories[0] ? `${data.categories[0].count} events` : "No events in this period"}</span>
              </div>
            </article>
          </div>
          {data.total === 0 ? (
            <div className="rc-empty">
              <strong>No audit activity matches the selected filters.</strong>
              <p>Widen the dates to see event counts, types, and categories.</p>
            </div>
          ) : (
            <div className="rc-readiness">
              <section className="panel">
                <h3>Event types</h3>
                <div className="table-wrap table-fit">
                  <table>
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.events.map((item) => (
                        <tr key={item.event}>
                          <td>{item.label}</td>
                          <td>{item.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <h3>Activity trend</h3>
                <div className="table-wrap table-fit">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Events</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.trend.map((item) => (
                        <tr key={item.date}>
                          <td>{item.date}</td>
                          <td>{item.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <h3>Most active event categories</h3>
                <div className="table-wrap table-fit">
                  <table>
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Events</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.categories.map((item) => (
                        <tr key={item.category}>
                          <td>{item.label}</td>
                          <td>{item.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
