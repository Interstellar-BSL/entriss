"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { ErrorState } from "@/components/shared/error-state";
import { TableSkeleton } from "@/components/shared/loading-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAccessRequest } from "@/lib/api/access-requests";
import { ApiError } from "@/lib/api/client";
import type { AccessRequestDetail } from "@/lib/services/access-request.service";

function formatWhen(value: string | null) {
  if (!value) {
    return "—";
  }
  return new Date(value).toLocaleString();
}

export function AccessRequestDetailPage() {
  const params = useParams<{ requestId: string }>();
  const requestId = params.requestId;
  const [record, setRecord] = useState<AccessRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!requestId) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await getAccessRequest(requestId);
      setRecord(result.accessRequest);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not load this access request.",
      );
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <Link
        href="/access-requests"
        className="text-sm text-[var(--muted)] underline-offset-2 hover:underline"
      >
        All access requests
      </Link>
      {loading ? <TableSkeleton /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && record ? (
        <>
          <div>
            <h1 className="text-xl font-semibold text-[var(--foreground)]">
              {record.reference || record.odooId}
            </h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {record.companyName || "No company"} · {record.sourceStatus || "No status"}
            </p>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Request</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <p><span className="text-[var(--muted)]">Odoo id</span><br />{record.odooId}</p>
              <p><span className="text-[var(--muted)]">Host</span><br />{record.hostLabel || "—"}</p>
              <p><span className="text-[var(--muted)]">Location</span><br />{record.locationCode || "—"}</p>
              <p>
                <span className="text-[var(--muted)]">Window</span><br />
                {formatWhen(record.windowStart)} – {formatWhen(record.windowEnd)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Visitors</CardTitle>
            </CardHeader>
            <CardContent>
              {record.visitors.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No visitors on this request.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {record.visitors.map((visitor) => (
                    <li key={visitor.id}>
                      <span className="font-medium">{visitor.name}</span>
                      {visitor.email ? ` · ${visitor.email}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Access cards</CardTitle>
            </CardHeader>
            <CardContent>
              {record.cards.length === 0 ? (
                <p className="text-sm text-[var(--muted)]">No cards on this request.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {record.cards.map((card) => (
                    <li key={card.id}>
                      {card.cardNumber} · {card.status}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
