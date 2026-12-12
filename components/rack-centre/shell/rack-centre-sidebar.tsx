"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

import { RackIcon, RackLogo, RACK_NAV_ICONS } from "@/components/rack-centre/shell/icon";
import {
  isRackCentreNavActive,
  visibleRackCentreNav,
  type RackCentreNavItem,
} from "@/lib/rack-centre/navigation";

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

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={active ? "active" : undefined}
    >
      <RackIcon name={RACK_NAV_ICONS[item.label] ?? "grid"} />
      <span>{item.label}</span>
    </Link>
  );
}

export function RackCentreSidebar({
  open = false,
  onNavigate,
}: {
  open?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const groups = visibleRackCentreNav(session?.user?.permissions ?? []);

  return (
    <aside id="rc-nav-drawer" className={`sidebar${open ? " open" : ""}`} data-app-sidebar>
      <div className="side-logo">
        <RackLogo inverse />
        {onNavigate ? (
          <button type="button" className="mobile-close" aria-label="Close menu" onClick={onNavigate}>
            <RackIcon name="close" />
          </button>
        ) : null}
      </div>
      <nav>
        {groups.map((group) => (
          <div className="nav-group" key={group.label}>
            <span>{group.label.toUpperCase()}</span>
            {group.items.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
            ))}
          </div>
        ))}
      </nav>
      <div className="support">
        <RackIcon name="help" />
        <span>
          <strong>Operations support</strong>
          <small>Ask your site administrator</small>
        </span>
      </div>
    </aside>
  );
}
