import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { PrototypeBadge } from "@/components/rack-centre/visual";
import { ACCESS_WINDOW_TIME_ZONE } from "@/lib/rack-centre/access-window";
import type { AccessRequestSummary } from "@/lib/services/access-request.service";

const windowStamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: ACCESS_WINDOW_TIME_ZONE,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function compactWindow(start: string | null, end: string | null) {
  const format = (value: string | null) => {
    if (!value) {
      return null;
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : windowStamp.format(date);
  };
  const startLabel = format(start);
  const endLabel = format(end);
  if (startLabel && endLabel) {
    return `${startLabel} – ${endLabel}`;
  }
  return startLabel ?? endLabel ?? "—";
}

export function AccessRequestsWidget({
  requests,
  note,
}: {
  requests: AccessRequestSummary[];
  note: string | null;
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <h2>Active requests</h2>
          <p>Up to five, ending soonest</p>
        </div>
        <Link href="/access-requests" className="text-action">
          View all
          <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      {note ? (
        <p className="empty">{note}</p>
      ) : requests.length === 0 ? (
        <p className="empty">No requests are inside their access window.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>REFERENCE</th>
                <th>VISITORS</th>
                <th>ACCESS WINDOW</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id}>
                  <td>
                    <Link href={`/access-requests/${request.id}`}>
                      <strong>{request.reference || request.odooId}</strong>
                    </Link>
                  </td>
                  <td>{request.visitorCount}</td>
                  <td>{compactWindow(request.windowStart, request.windowEnd)}</td>
                  <td>
                    <PrototypeBadge>{request.sourceStatus || "Approved"}</PrototypeBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
