"use client";

import type { ReactNode } from "react";

/**
 * Shared list-table shell matching Visitors / Access Requests / Visits:
 * panel → optional toolbar → table-scroll → table.
 */
export function RackDataTable({
  toolbar,
  footer,
  children,
  empty,
  loading,
  error,
}: {
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  empty?: ReactNode;
  loading?: ReactNode;
  error?: ReactNode;
}) {
  return (
    <section className="panel table-panel">
      {toolbar}
      {loading}
      {error}
      {empty}
      {children}
      {footer}
    </section>
  );
}

export function RackTableScroll({ children }: { children: ReactNode }) {
  return <div className="table-scroll">{children}</div>;
}

export function RackTableToolbar({ children }: { children: ReactNode }) {
  return <div className="toolbar">{children}</div>;
}
