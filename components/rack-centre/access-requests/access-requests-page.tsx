"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ErrorState } from "@/components/shared/error-state";
import { TableSkeleton } from "@/components/shared/loading-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listAccessRequests, type AccessRequestSummary } from "@/lib/api/access-requests";
import { ApiError } from "@/lib/api/client";

function formatWhen(value: string | null) {
  if (!value) {
    return "—";
  }
  return new Date(value).toLocaleString();
}

export function AccessRequestsPage() {
  const [items, setItems] = useState<AccessRequestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listAccessRequests();
      setItems(result.items);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not load access requests.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-[var(--foreground)]">
          Access requests
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Requests imported from Odoo for this organization.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Imported requests</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? <TableSkeleton /> : null}
          {!loading && error ? (
            <ErrorState message={error} onRetry={() => void load()} />
          ) : null}
          {!loading && !error && items.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              No access requests have been imported yet.
            </p>
          ) : null}
          {!loading && !error && items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                    <th className="py-2 pr-3 font-medium">Reference</th>
                    <th className="py-2 pr-3 font-medium">Company</th>
                    <th className="py-2 pr-3 font-medium">Host</th>
                    <th className="py-2 pr-3 font-medium">Location</th>
                    <th className="py-2 pr-3 font-medium">Visitors</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Window</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} className="border-b border-[var(--border)]">
                      <td className="py-2 pr-3">
                        <Link
                          href={`/access-requests/${item.id}`}
                          className="font-medium text-[var(--foreground)] underline-offset-2 hover:underline"
                        >
                          {item.reference || item.odooId}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">{item.companyName || "—"}</td>
                      <td className="py-2 pr-3">{item.hostLabel || "—"}</td>
                      <td className="py-2 pr-3">{item.locationCode || "—"}</td>
                      <td className="py-2 pr-3">{item.visitorCount}</td>
                      <td className="py-2 pr-3">{item.sourceStatus || "—"}</td>
                      <td className="py-2">
                        {formatWhen(item.windowStart)} – {formatWhen(item.windowEnd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
