import Link from "next/link";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import { requestWindowStatus } from "@/lib/rack-centre/request-window-status";
import type { AccessRequestSummary } from "@/lib/services/access-request.service";

export function AccessRequestsWidget({
  requests,
  note,
}: {
  requests: AccessRequestSummary[];
  note: string | null;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Active Access Requests</h2>
          <p>Approved visitor windows in progress</p>
        </div>
        <Link href="/access-requests" className="text-btn">
          View all <RackIcon name="arrow" />
        </Link>
      </div>
      {note ? (
        <p className="empty">{note}</p>
      ) : requests.length === 0 ? (
        <p className="empty">No requests are inside their access window.</p>
      ) : (
        <div className="request-list">
          {requests.map((request) => {
            const status = requestWindowStatus(request);
            const reference = request.reference?.trim() || request.odooId;
            const location = request.locationCode?.trim() || "Location not specified";
            return (
              <Link className="request-row" href={`/access-requests/${request.id}`} key={request.id}>
                <span className="ref-icon">
                  <RackIcon name="file" />
                </span>
                <span>
                  <strong>{request.companyName?.trim() || "Company not specified"}</strong>
                  <small>
                    {reference} · {location}
                  </small>
                </span>
                <span className="row-end">
                  <span className={`status ${status.tone}`.trim()}>
                    <i />
                    {status.label}
                  </span>
                  <small>
                    {request.originalVisitorCount} / {request.visitorCount} visitors
                  </small>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
