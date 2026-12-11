"use client";

import { useEffect, useState } from "react";

import { listHse, type HseRecord } from "@/lib/api/hse";
import { formatDisplayDateTime } from "@/lib/datetime/display";

export function HseCompletionReport() {
  const [items, setItems] = useState<HseRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void listHse({ status: "Completed" })
      .then((result) => {
        if (active) {
          setItems(result.items);
        }
      })
      .catch(() => {
        if (active) {
          setError("Induction completions could not be loaded.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return <p className="empty">{error}</p>;
  }
  if (!items) {
    return <p className="empty">Loading induction completions…</p>;
  }
  if (items.length === 0) {
    return (
      <div className="rc-empty">
        <strong>No inductions have been completed</strong>
        <p>Completed site inductions appear here with the request and the expiry.</p>
      </div>
    );
  }

  return (
    <div className="table-wrap table-fit">
      <table>
        <thead>
          <tr>
            <th>Visitor</th>
            <th>Request</th>
            <th>Completed</th>
            <th>Expires</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>{item.visitorName}</td>
              <td>{item.requestReference || ""}</td>
              <td>{formatDisplayDateTime(item.completedAt) ?? ""}</td>
              <td>{formatDisplayDateTime(item.validUntil) ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
