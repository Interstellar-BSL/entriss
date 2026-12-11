"use client";

import { useEffect, useState } from "react";

interface VisitorMix {
  newVisitors: number;
  returningVisitors: number;
}

export function VisitorMixReport({ refreshNonce }: { refreshNonce: number }) {
  const [mix, setMix] = useState<VisitorMix | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/v1/reports/visitor-mix");
        const body = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: VisitorMix;
        } | null;
        if (cancelled) {
          return;
        }
        if (!response.ok || !body?.success || !body.data) {
          setFailed(true);
          return;
        }
        setFailed(false);
        setMix(body.data);
      } catch {
        if (!cancelled) {
          setFailed(true);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshNonce]);

  return (
    <section className="metrics visitor-mix" aria-label="New and returning visitors">
      <article className="metric-card">
        <div className="metric-top"><span>New visitors</span></div>
        <div className="metric-value">{failed || !mix ? "—" : mix.newVisitors}</div>
        <div className="metric-foot">
          <span>No completed visit, verified identity, or current induction</span>
        </div>
      </article>
      <article className="metric-card">
        <div className="metric-top"><span>Returning visitors</span></div>
        <div className="metric-value">{failed || !mix ? "—" : mix.returningVisitors}</div>
        <div className="metric-foot">
          <span>Prior check-in, verified identity, or an induction still within one year</span>
        </div>
      </article>
    </section>
  );
}
