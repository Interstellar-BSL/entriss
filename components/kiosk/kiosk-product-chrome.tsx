"use client";

import { SessionProvider } from "next-auth/react";

import { RackCentreFrame } from "@/components/rack-centre/shell/rack-centre-frame";

export function KioskProductChrome({
  rackCentre,
  children,
}: {
  rackCentre: boolean;
  children: React.ReactNode;
}) {
  if (!rackCentre) {
    return (
      <div className="fixed inset-0 z-50 flex select-none flex-col overflow-hidden bg-[var(--card)] text-[var(--foreground)]">
        {children}
      </div>
    );
  }

  return (
    <SessionProvider>
      <RackCentreFrame>{children}</RackCentreFrame>
    </SessionProvider>
  );
}
