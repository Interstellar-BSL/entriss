"use client";

import { useEffect, useState } from "react";

/**
 * Honest kiosk connectivity signal.
 * Does not enable offline check-in — mandatory QR / identity / HSE controls
 * require Entriss. Distinguishes browser offline from server unreachable.
 */
export function KioskConnectivityGuard() {
  const [browserOnline, setBrowserOnline] = useState(true);
  const [serverReachable, setServerReachable] = useState(true);

  useEffect(() => {
    function syncBrowser() {
      setBrowserOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    }
    syncBrowser();
    window.addEventListener("online", syncBrowser);
    window.addEventListener("offline", syncBrowser);
    return () => {
      window.removeEventListener("online", syncBrowser);
      window.removeEventListener("offline", syncBrowser);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function ping() {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (!cancelled) {
          setServerReachable(false);
        }
        return;
      }
      try {
        const response = await fetch("/api/health", {
          method: "GET",
          cache: "no-store",
        });
        if (!cancelled) {
          setServerReachable(response.ok);
        }
      } catch {
        if (!cancelled) {
          setServerReachable(false);
        }
      }
    }

    void ping();
    const timer = window.setInterval(() => {
      void ping();
    }, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  if (browserOnline && serverReachable) {
    return null;
  }

  const title = !browserOnline ? "Kiosk offline" : "Entriss server unavailable";
  const detail = !browserOnline
    ? "This kiosk has no network connection. Check-in cannot continue safely without Entriss validation."
    : "This kiosk cannot reach Entriss. QR validation, access windows, identity, and HSE checks require the server. Do not grant access offline.";

  return (
    <div className="kiosk-connectivity-banner" role="alert">
      <strong>{title}</strong>
      <p>{detail}</p>
      <p className="kiosk-connectivity-note">
        This is not an Odoo outage. When only Odoo is unavailable, Entriss can still
        process previously synchronized visits.
      </p>
    </div>
  );
}
