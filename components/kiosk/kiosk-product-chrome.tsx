"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { RoutePermissionGuard } from "@/components/layout/route-permission-guard";
import { OrgBrandingProvider } from "@/components/providers/org-branding-provider";
import { rackCentreFontClass } from "@/components/rack-centre/shell/fonts";
import { RackLogo } from "@/components/rack-centre/shell/icon";
import { RackCentreVisualProvider } from "@/components/rack-centre/visual";
import { listBranches } from "@/lib/api/branches";
import {
  formatKioskSiteLabel,
  type KioskSiteLabelInput,
} from "@/lib/kiosk/kiosk-site-label";

import "@/components/rack-centre/shell/prototype.css";
import "@/components/rack-centre/shell/figma.css";
import "@/components/rack-centre/shell/figma-bridge.css";
import "@/components/kiosk/kiosk-welcome.css";

function formatLagosTime(date: Date) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  }).format(date);
}

function RackCentreKioskHeader() {
  const [sites, setSites] = useState<KioskSiteLabelInput[] | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;

    void listBranches()
      .then((result) => {
        if (!cancelled) {
          setSites(result.items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSites([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1_000);

    return () => window.clearInterval(timer);
  }, []);

  const location = sites === null ? "Loading location" : formatKioskSiteLabel(sites);

  return (
    <header className="kiosk-header">
      <RackLogo inverse />
      <div className="kiosk-site-label">
        <span className="site-dot" />
        <span>{location}</span>
      </div>
      <time dateTime={now.toISOString()} suppressHydrationWarning>
        {formatLagosTime(now)}
      </time>
      <Link href="/" className="kiosk-staff-exit">
        Back to workspace
      </Link>
    </header>
  );
}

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
        <div data-product="rack-centre" className={`${rackCentreFontClass} kiosk-shell`}>
          <RackCentreKioskHeader />
          <RoutePermissionGuard>{children}</RoutePermissionGuard>
        </div>
      </RackCentreVisualProvider>
    </OrgBrandingProvider>
  );
}
