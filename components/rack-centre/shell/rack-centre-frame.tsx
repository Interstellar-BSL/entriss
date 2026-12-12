"use client";

import { useEffect, useRef, useState } from "react";

import { RoutePermissionGuard } from "@/components/layout/route-permission-guard";
import { RackCentreSidebar } from "@/components/rack-centre/shell/rack-centre-sidebar";
import { RackCentreTopbar } from "@/components/rack-centre/shell/rack-centre-topbar";
import { RackCentreVisualProvider } from "@/components/rack-centre/visual";
import { OrgBrandingProvider } from "@/components/providers/org-branding-provider";

import "./prototype.css";

export function RackCentreFrame({ children }: { children: React.ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const year = new Date().getFullYear();
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }

    const drawer = drawerRef.current;
    drawer?.focus();

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMobileNavOpen(false);
        return;
      }

      if (event.key !== "Tab" || !drawer) {
        return;
      }

      const items = drawer.querySelectorAll<HTMLElement>("a[href], button");
      if (items.length === 0) {
        return;
      }

      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        return;
      }

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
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
        <div
          data-product="rack-centre"
          className="app"
          style={{
            ["--brand-primary" as string]: "#0875c9",
            ["--brand-primary-hover" as string]: "#0669b3",
            ["--on-brand" as string]: "#ffffff",
            ["--ring" as string]: "#0875c9",
            ["--link" as string]: "#0875c9",
          }}
        >
          <div className="hidden h-full lg:flex">
            <RackCentreSidebar />
          </div>

          {mobileNavOpen ? (
            <div className="nav-overlay lg:hidden">
              <button
                type="button"
                className="nav-overlay-dismiss"
                aria-label="Close navigation"
                onClick={closeMobileNav}
              />
              <div
                id="rc-nav-drawer"
                ref={drawerRef}
                role="dialog"
                aria-modal="true"
                aria-label="Rack Centre navigation"
                className="nav-drawer"
                tabIndex={-1}
              >
                <RackCentreSidebar onNavigate={closeMobileNav} />
              </div>
            </div>
          ) : null}

          <div className="main-area">
            <RackCentreTopbar
              menuButtonRef={menuButtonRef}
              menuOpen={mobileNavOpen}
              onMenuClick={() => setMobileNavOpen(true)}
            />
            <div className="content-scroll" data-app-main>
              <RoutePermissionGuard>
                <div className="content">{children}</div>
              </RoutePermissionGuard>
              <footer className="app-footer">
                <span>© {year} Rack Centre. All rights reserved.</span>
                <span>
                  Visitor Management System <span className="footer-dot">·</span> v1.0
                </span>
              </footer>
            </div>
          </div>
        </div>
      </RackCentreVisualProvider>
    </OrgBrandingProvider>
  );
}
