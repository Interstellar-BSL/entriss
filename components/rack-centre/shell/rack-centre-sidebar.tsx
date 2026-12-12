"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Activity,
  Building2,
  Cable,
  Calendar,
  ClipboardList,
  FileText,
  LayoutDashboard,
  Monitor,
  Settings,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import { useOrgBranding } from "@/components/providers/org-branding-provider";
import {
  isRackCentreNavActive,
  visibleRackCentreNav,
  type RackCentreNavItem,
} from "@/lib/rack-centre/navigation";

const ICONS: Record<string, LucideIcon> = {
  Overview: LayoutDashboard,
  Visitors: Users,
  Visits: Calendar,
  "Access Requests": FileText,
  "Batch Registration": ClipboardList,
  "Self Check-In": Monitor,
  Reception: Building2,
  "HSE Management": ShieldCheck,
  "Reports & Analytics": Activity,
  Integrations: Cable,
  Settings: Settings,
};

function NavLink({
  item,
  pathname,
  onNavigate,
}: {
  item: RackCentreNavItem;
  pathname: string;
  onNavigate?: () => void;
}) {
  const active = isRackCentreNavActive(pathname, item.href);
  const Icon = ICONS[item.label] ?? LayoutDashboard;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={`nav-item${active ? " active" : ""}`}
    >
      <Icon size={16} aria-hidden />
      <span>{item.label}</span>
    </Link>
  );
}

export function RackCentreSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const { branding } = useOrgBranding();
  const groups = visibleRackCentreNav(session?.user?.permissions ?? []);
  const siteName =
    branding.organizationName?.trim() || session?.user?.organizationName || "Rack Centre";

  return (
    <aside data-app-sidebar className="sidebar">
      <div className="brand">
        <div className="brand-mark">R</div>
        <div className="brand-name">
          rack<span>centre</span>
          <small>CONNECTED POSSIBILITIES</small>
        </div>
        {onNavigate ? (
          <button type="button" className="top-icon" aria-label="Close menu" onClick={onNavigate}>
            <X size={18} />
          </button>
        ) : null}
      </div>
      <div className="sidebar-inner">
        {groups.map((group) => (
          <div className="nav-group" key={group.label}>
            <div className="nav-label">{group.label.toUpperCase()}</div>
            {group.items.map((item) => (
              <NavLink
                key={item.label}
                item={item}
                pathname={pathname}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="sidebar-bottom">
        <strong>{siteName}</strong>
        <span>Visitor Management System</span>
      </div>
    </aside>
  );
}
