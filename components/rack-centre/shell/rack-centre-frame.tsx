"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { RoutePermissionGuard } from "@/components/layout/route-permission-guard";
import { rackCentreFontClass } from "@/components/rack-centre/shell/fonts";
import { RackCentreSidebar } from "@/components/rack-centre/shell/rack-centre-sidebar";
import { RackCentreTopbar } from "@/components/rack-centre/shell/rack-centre-topbar";
import { RackCentreVisualProvider } from "@/components/rack-centre/visual";
import { OrgBrandingProvider } from "@/components/providers/org-branding-provider";

import "./prototype.css";
import "./figma.css";
import "./figma-bridge.css";

export function RackCentreFrame({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }

    const drawer = document.getElementById("rc-nav-drawer");
    const focusable = drawer?.querySelector<HTMLElement>("a[href], button");
    focusable?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileNavOpen(false);
      }
    }

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      menuButtonRef.current?.focus();
    };
  }, [mobileNavOpen]);

  function closeMobileNav() {
    setMobileNavOpen(false);
  }

  return (
    <OrgBrandingProvider>
      <RackCentreVisualProvider>
        <div data-product="rack-centre" className={`${rackCentreFontClass} staff-shell`}>
          <RackCentreSidebar open={mobileNavOpen} onNavigate={closeMobileNav} />
          {mobileNavOpen ? (
            <button type="button" className="menu-scrim" aria-label="Close navigation" onClick={closeMobileNav} />
          ) : null}
          <div className="staff-main">
            <RackCentreTopbar
              menuButtonRef={menuButtonRef}
              menuOpen={mobileNavOpen}
              onMenuClick={() => setMobileNavOpen(true)}
            />
            <main>
              <RoutePermissionGuard>{children}</RoutePermissionGuard>
            </main>
          </div>
        </div>
      </RackCentreVisualProvider>
    </OrgBrandingProvider>
  );
}
