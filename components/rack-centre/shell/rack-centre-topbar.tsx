"use client";

import { useState, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ChevronRight, Menu, Search } from "lucide-react";

import { UserMenu } from "@/components/layout/user-menu";
import { Notifications } from "@/components/notifications/notification-bell";
import { rackCentreCrumb } from "@/lib/rack-centre/navigation";

export function RackCentreTopbar({
  onMenuClick,
  menuOpen = false,
  menuButtonRef,
}: {
  onMenuClick?: () => void;
  menuOpen?: boolean;
  menuButtonRef?: RefObject<HTMLButtonElement | null>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const crumb = rackCentreCrumb(pathname);
  const workspace = session?.user?.organizationName?.trim() || "Rack Centre";
  const [search, setSearch] = useState("");

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = search.trim();
    router.push(query ? `/visitors?q=${encodeURIComponent(query)}` : "/visitors");
  }

  return (
    <header className="topbar">
      <div className="crumb">
        <button
          ref={menuButtonRef}
          type="button"
          className="top-icon menu-toggle"
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="rc-nav-drawer"
          onClick={onMenuClick}
        >
          <Menu size={20} />
        </button>
        <span className="mobile-brand" aria-hidden>
          <span className="brand-mark">R</span>
          <span className="brand-name">
            rack<span>centre</span>
          </span>
        </span>
        <span className="crumb-context">{workspace}</span>
        <ChevronRight className="crumb-context" size={13} aria-hidden />
        <strong className="crumb-title">{crumb}</strong>
      </div>
      <div className="top-actions">
        <form className="search-box" onSubmit={submitSearch}>
          <Search size={15} aria-hidden />
          <input
            aria-label="Search visitors"
            placeholder="Search visitors..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <kbd>↵</kbd>
        </form>
        <Notifications appearance="rack-centre" />
        <div className="top-divider" />
        <UserMenu appearance="rack-centre" />
      </div>
    </header>
  );
}
