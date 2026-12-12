"use client";

import Link from "next/link";

import { RoutePermissionGuard } from "@/components/layout/route-permission-guard";
import { OrgBrandingProvider } from "@/components/providers/org-branding-provider";
import { RackCentreVisualProvider } from "@/components/rack-centre/visual";

import "@/components/rack-centre/shell/prototype.css";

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
    <OrgBrandingProvider>
      <RackCentreVisualProvider>
        <div
          data-product="rack-centre"
          className="app kiosk-app"
          style={{
            ["--brand-primary" as string]: "#0875c9",
            ["--brand-primary-hover" as string]: "#0669b3",
            ["--on-brand" as string]: "#ffffff",
            ["--ring" as string]: "#0875c9",
            ["--link" as string]: "#0875c9",
          }}
        >
          <header className="kiosk-staff-bar">
            <strong>Rack Centre</strong>
            <span>Self check-in</span>
            <Link href="/">Back to workspace</Link>
          </header>
          <div className="content-scroll" data-app-main>
            <RoutePermissionGuard>
              <div className="content">{children}</div>
            </RoutePermissionGuard>
          </div>
        </div>
      </RackCentreVisualProvider>
    </OrgBrandingProvider>
  );
}
