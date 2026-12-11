"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";

import { RoutePermissionGuard } from "@/components/layout/route-permission-guard";
import { RackCentreSidebar } from "@/components/rack-centre/shell/rack-centre-sidebar";
import { RackCentreTopbar } from "@/components/rack-centre/shell/rack-centre-topbar";
import { RackCentreVisualProvider } from "@/components/rack-centre/visual";
import { OrgBrandingProvider } from "@/components/providers/org-branding-provider";

import "./prototype.css";

export function RackCentreFrame({ children }: { children: React.ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const year = new Date().getFullYear();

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
            <div className="fixed inset-0 z-40 lg:hidden">
              <button
                type="button"
                className="absolute inset-0 bg-[#102033]/40"
                aria-label="Close navigation overlay"
                onClick={() => setMobileNavOpen(false)}
              />
              <div className="relative z-50 h-full w-[236px] shadow-xl">
                <RackCentreSidebar onNavigate={() => setMobileNavOpen(false)} />
              </div>
            </div>
          ) : null}

          <div className="main-area">
            <RackCentreTopbar onMenuClick={() => setMobileNavOpen(true)} />
            <div className="info-banner">
              <ShieldCheck size={14} aria-hidden />
              <span>
                <strong>Rack Centre workspace</strong> · Visitor records stay in this workspace.
              </span>
            </div>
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
