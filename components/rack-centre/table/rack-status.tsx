"use client";

import type { ReactNode } from "react";

export function RackStatus({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "success" | "warning" | "danger" | "info" | "neutral" | "";
}) {
  const className = tone && tone !== "neutral" ? `status ${tone}` : "status";
  return (
    <span className={className}>
      <i />
      {children}
    </span>
  );
}
