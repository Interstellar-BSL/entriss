import Link from "next/link";

import { formatDisplayDateTime } from "@/lib/datetime/display";
import { formatSyncStatus } from "@/lib/integrations/odoo/odoo-sync-status";
import type { AccessRequestSummary } from "@/lib/services/access-request.service";
import { StatusBadge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";

export function formatAccessWindow(start: string | null, end: string | null) {
  if (!start && !end) {
    return null;
  }
  const startLabel = formatDisplayDateTime(start);
  const endLabel = formatDisplayDateTime(end);
  if (startLabel && endLabel) {
    return `${startLabel} – ${endLabel}`;
  }
  return startLabel ?? endLabel;
}

export function formatAccessDate(value: string | null) {
  return formatDisplayDateTime(value);
}

export function formatAccessDateTime(value: string | null) {
  return formatDisplayDateTime(value);
}

export function AccessWindowBadge({
  start,
  end,
}: {
  start: string | null;
  end: string | null;
}) {
  const label = formatAccessWindow(start, end);
  return (
    <span className="inline-flex max-w-full items-center rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)] ring-1 ring-inset ring-[var(--border)]">
      {label ?? "No window"}
    </span>
  );
}

const syncStyles: Record<string, string> = {
  SUCCEEDED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  PARTIAL: "bg-amber-50 text-amber-800 ring-amber-200",
  FAILED: "bg-red-50 text-red-700 ring-red-200",
  RUNNING: "bg-blue-50 text-blue-800 ring-blue-200",
  ABANDONED: "bg-slate-100 text-slate-700 ring-slate-200",
};

export function SyncStatusBadge({ status }: { status: string | null }) {
  const label = formatSyncStatus(status);
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        status
          ? (syncStyles[status] ??
            "bg-[var(--surface-muted)] text-[var(--foreground)] ring-[var(--border)]")
          : "bg-[var(--surface-muted)] text-[var(--muted)] ring-[var(--border)]",
      )}
    >
      {label}
    </span>
  );
}

export function VisitorCountBadge({ count }: { count: number }) {
  const label = count === 1 ? "1 visitor" : `${count} visitors`;
  return (
    <span className="inline-flex items-center rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--foreground)] ring-1 ring-inset ring-[var(--border)]">
      {label}
    </span>
  );
}

export function RequestStatusBadge({ status }: { status: string | null }) {
  if (!status) {
    return <span className="text-sm text-[var(--muted)]">—</span>;
  }
  const normalized = status.toUpperCase();
  const label = status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ");
  return <StatusBadge status={normalized === "APPROVED" ? "APPROVED" : label} />;
}

export function RequestSummaryCard({
  request,
  heading = false,
}: {
  request: AccessRequestSummary;
  heading?: boolean;
}) {
  const title = request.reference || request.odooId;
  return (
    <article className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
            {request.companyName || "No organization"}
          </p>
          {heading ? (
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--foreground)]">
              {title}
            </h1>
          ) : (
            <h2 className="mt-1 text-lg font-semibold text-[var(--foreground)]">
              <Link href={`/access-requests/${request.id}`} className="hover:underline">
                {title}
              </Link>
            </h2>
          )}
        </div>
        <RequestStatusBadge status={request.sourceStatus} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <AccessWindowBadge start={request.windowStart} end={request.windowEnd} />
        <VisitorCountBadge count={request.visitorCount} />
        <SyncStatusBadge status={request.syncStatus} />
      </div>
    </article>
  );
}
