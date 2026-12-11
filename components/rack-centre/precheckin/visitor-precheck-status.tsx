"use client";

import { useEffect, useState } from "react";

import { useRackCentreVisual } from "@/components/rack-centre/visual";
import {
  getVisitorPreCheckIns,
  type VisitorPreCheckInItem,
} from "@/lib/api/visitors";

const STATUS_LABEL: Record<VisitorPreCheckInItem["status"], string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  REVOKED: "Revoked",
  EXPIRED: "Expired",
};

export function VisitorPreCheckInStatus({ visitorId }: { visitorId: string }) {
  const rackCentre = useRackCentreVisual();
  const [items, setItems] = useState<VisitorPreCheckInItem[] | null>(null);

  useEffect(() => {
    if (!rackCentre) {
      return;
    }
    let cancelled = false;
    void getVisitorPreCheckIns(visitorId)
      .then((result) => {
        if (!cancelled) {
          setItems(result.items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setItems([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rackCentre, visitorId]);

  if (!rackCentre || items === null || items.length === 0) {
    return null;
  }

  return (
    <section className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
        Pre-check-in
      </p>
      <ul className="mt-2 space-y-2">
        {items.map((item) => (
          <li key={item.requestVisitorId} className="text-sm text-[var(--foreground)]">
            <span className="font-medium">{item.reference || "Access request"}</span>
            <span className="text-[var(--muted)]">
              {" "}
              · {STATUS_LABEL[item.status]}
              {item.status === "IN_PROGRESS" ? ` · ${item.completionPercentage}%` : ""}
              {" "}
              · QR {item.qrAvailable ? "ready" : "not available"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
