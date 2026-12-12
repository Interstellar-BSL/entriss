"use client";

import Link from "next/link";
import { type RefObject } from "react";
import { useSession } from "next-auth/react";

import { UserMenu } from "@/components/layout/user-menu";
import { Notifications } from "@/components/notifications/notification-bell";
import { RackIcon } from "@/components/rack-centre/shell/icon";

export function RackCentreTopbar({
  onMenuClick,
  menuOpen = false,
  menuButtonRef,
}: {
  onMenuClick?: () => void;
  menuOpen?: boolean;
  menuButtonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const { data: session } = useSession();
  const workspace = session?.user?.organizationName?.trim() || "Rack Centre";

  return (
    <header className="topbar">
      <button
        ref={menuButtonRef}
        type="button"
        className="hamburger"
        aria-label="Open menu"
        aria-expanded={menuOpen}
        aria-controls="rc-nav-drawer"
        onClick={onMenuClick}
      >
        <RackIcon name="menu" />
      </button>
      <div className="site-switch">
        <span className="site-dot" />
        <div>
          <small>Operating location</small>
          <strong>{workspace}</strong>
        </div>
      </div>
      <div className="top-actions">
        <Link href="/visitors" className="icon-btn" aria-label="Search visitors">
          <RackIcon name="search" />
        </Link>
        <Notifications appearance="rack-centre" />
        <UserMenu appearance="rack-centre" />
      </div>
    </header>
  );
}
