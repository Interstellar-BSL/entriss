import Link from "next/link";
import type { ReactNode } from "react";

import { RackCentreScreen } from "@/components/rack-centre/screen";
import {
  readinessTone,
  type IntegrationCardModel,
} from "@/lib/rack-centre/integrations-board-model";

export function IntegrationDetailFrame({
  card,
  children,
}: {
  card: IntegrationCardModel;
  children: ReactNode;
}) {
  const tone = readinessTone(card.readiness);
  return (
    <div className="integration-record">
      <Link className="back-link" href="/integrations">
        ← Integrations
      </Link>
      <RackCentreScreen
        section="Insights"
        title={card.name}
        description={card.footnote ?? undefined}
        actions={
          <span className={tone ? `status ${tone}` : "status"}>
            <i />
            {card.badge}
          </span>
        }
      >
        {children}
      </RackCentreScreen>
    </div>
  );
}

export function IntegrationSummary({
  items,
}: {
  items: Array<{ label: string; value: ReactNode }>;
}) {
  return (
    <div className="detail-summary">
      {items.map((item) => (
        <div key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  );
}

export function IntegrationRecordTable({
  title,
  description,
  caption,
  columns,
  rows,
  emptyTitle,
  emptyBody,
}: {
  title: string;
  description?: string;
  caption: string;
  columns: string[];
  rows: Array<{ id: string; cells: ReactNode[] }>;
  emptyTitle: string;
  emptyBody: string;
}) {
  return (
    <section className="panel table-panel">
      <div className="panel-header">
        <div>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="rc-empty">
          <strong>{emptyTitle}</strong>
          <p>{emptyBody}</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table>
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  {row.cells.map((cell, index) => (
                    <td key={columns[index] ?? index}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
