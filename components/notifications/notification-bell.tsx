"use client";

import { useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState } from "react";

import { NotificationDropdown } from "@/components/notifications/notification-dropdown";
import { Bell } from "lucide-react";

import { BellIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from "@/lib/api/notifications";

/** Poll infrequently — each call still hits Neon through tenant resolution. */
const POLL_INTERVAL_MS = 60_000;

export function NotificationBell({
  appearance = "default",
}: {
  appearance?: "default" | "rack-centre";
} = {}) {
  const { status } = useSession();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [markingId, setMarkingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const actionLockRef = useRef(false);
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const authBlockedRef = useRef(false);
  const fingerprintRef = useRef<string>("");

  const refresh = useCallback(async () => {
    if (authBlockedRef.current || status !== "authenticated") {
      setLoading(false);
      return;
    }
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }
    if (inFlightRef.current) {
      return;
    }

    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const data = await listNotifications({ limit: 20, signal: controller.signal });
      if (controller.signal.aborted) {
        return;
      }
      const fingerprint = `${data.unreadCount}:${data.items.map((item) => `${item.id}:${item.readAt ?? ""}`).join("|")}`;
      if (fingerprint !== fingerprintRef.current) {
        fingerprintRef.current = fingerprint;
        setItems(data.items);
        setUnreadCount(data.unreadCount);
      }
    } catch (error) {
      if (controller.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
        return;
      }
      if (error instanceof ApiError && error.status === 401) {
        authBlockedRef.current = true;
        setItems([]);
        setUnreadCount(0);
      }
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    if (status === "unauthenticated") {
      authBlockedRef.current = true;
      setItems([]);
      setUnreadCount(0);
      setLoading(false);
      return;
    }
    if (status !== "authenticated") {
      return;
    }

    authBlockedRef.current = false;
    void refresh();

    const timer = window.setInterval(() => {
      void refresh();
    }, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      abortRef.current?.abort();
    };
  }, [refresh, status]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const handleMarkRead = useCallback(async (id: string) => {
    if (actionLockRef.current) {
      return;
    }

    actionLockRef.current = true;
    setActionBusy(true);
    setMarkingId(id);

    try {
      await markNotificationRead(id);
      setItems((current) =>
        current.map((item) =>
          item.id === id
            ? { ...item, readAt: new Date().toISOString() }
            : item,
        ),
      );
      setUnreadCount((count) => Math.max(0, count - 1));
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
      setMarkingId(null);
    }
  }, []);

  const handleMarkAllRead = useCallback(async () => {
    if (actionLockRef.current) {
      return;
    }

    actionLockRef.current = true;
    setActionBusy(true);

    try {
      await markAllNotificationsRead();
      setItems((current) =>
        current.map((item) => ({
          ...item,
          readAt: item.readAt ?? new Date().toISOString(),
        })),
      );
      setUnreadCount(0);
    } finally {
      actionLockRef.current = false;
      setActionBusy(false);
    }
  }, []);

  if (status !== "authenticated") {
    return null;
  }

  return (
    <div ref={containerRef} className="relative">
      {appearance === "rack-centre" ? (
        <button
          type="button"
          className="icon-btn"
          aria-label="Notifications"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <Bell size={18} />
          {unreadCount > 0 ? (
            <span className="badge warning">{unreadCount > 99 ? "99+" : unreadCount}</span>
          ) : null}
        </button>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="relative"
          aria-label="Notifications"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <BellIcon />
          {unreadCount > 0 ? (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-[var(--on-brand)]">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          ) : null}
        </Button>
      )}

      {open ? (
        <NotificationDropdown
          items={items}
          loading={loading}
          actionBusy={actionBusy}
          markingId={markingId}
          onMarkRead={(id) => void handleMarkRead(id)}
          onMarkAllRead={() => void handleMarkAllRead()}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}

export function Notifications({
  appearance = "default",
}: {
  appearance?: "default" | "rack-centre";
} = {}) {
  return <NotificationBell appearance={appearance} />;
}
