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

  if (!rackCentre || items === null) {
    return null;
  }

  if (items.length === 0) {
    return <p className="empty">No pre-check-in has been started for this visitor.</p>;
  }

  return (
    <ul className="precheck-list">
      {items.map((item) => (
        <li key={item.requestVisitorId}>
          <strong>{item.reference || "Access request"}</strong>
          <span>
            {STATUS_LABEL[item.status]}
            {item.status === "IN_PROGRESS" ? ` · ${item.completionPercentage}%` : ""}
            {" · "}
            QR {item.qrAvailable ? "ready" : "not available"}
          </span>
        </li>
      ))}
    </ul>
  );
}
