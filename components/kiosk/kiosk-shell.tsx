"use client";

import { useSession } from "next-auth/react";
import { useCallback, useMemo, useState } from "react";

import { useRackCentreVisual } from "@/components/rack-centre/visual";
import { KioskConnectivityGuard } from "@/components/rack-centre/kiosk/connectivity-guard";
import { RackCentreCheckoutFlow } from "@/components/rack-centre/kiosk/checkout-flow";
import { RackCentreFindVisitFlow } from "@/components/rack-centre/kiosk/find-visit-flow";
import { RackCentreQrScanFlow } from "@/components/rack-centre/kiosk/qr-scan-flow";
import { KioskBookingFlow } from "@/components/kiosk/kiosk-booking-flow";
import type { KioskBranding } from "@/components/kiosk/kiosk-branding";
import { KioskHome } from "@/components/kiosk/kiosk-home";
import { KioskQrFlow } from "@/components/kiosk/kiosk-qr-flow";
import { KioskRegisterFlow } from "@/components/kiosk/kiosk-register-flow";
import { KioskResultScreen } from "@/components/kiosk/kiosk-result-screen";
import { LoadingState } from "@/components/shared/loading-state";
import { useKioskInactivity } from "@/hooks/use-kiosk-inactivity";
import { useKioskLockdown } from "@/hooks/use-kiosk-lockdown";
import {
  KioskOperationalProvider,
  useKioskOperational,
} from "@/lib/kiosk/kiosk-operational-context";

export type KioskScreen = "home" | "qr" | "booking" | "checkout" | "register";

function KioskShellContent() {
  const { data: session } = useSession();
  const {
    ready: operationalReady,
    kioskEnabled,
    allowWalkIns,
    branding: orgBranding,
    qrCheckInEnabled,
  } = useKioskOperational();
  const rackCentre = useRackCentreVisual();
  const [screen, setScreen] = useState<KioskScreen>("home");
  const [bookingQuery, setBookingQuery] = useState("");

  const branding = useMemo<KioskBranding>(
    () => ({
      ...orgBranding,
      organizationName: session?.user?.organizationName ?? null,
    }),
    [orgBranding, session?.user?.organizationName],
  );

  useKioskLockdown(!rackCentre);

  const goHome = useCallback(() => {
    setBookingQuery("");
    setScreen("home");
  }, []);

  const goBooking = useCallback((query = "") => {
    setBookingQuery(query);
    setScreen("booking");
  }, []);

  const goRegister = useCallback(() => {
    if (rackCentre) {
      return;
    }
    setScreen("register");
  }, [rackCentre]);

  useKioskInactivity(goHome, screen !== "home");

  if (!operationalReady) {
    return (
      <div className="flex flex-1 items-center justify-center p-12">
        <LoadingState label="Loading kiosk…" />
      </div>
    );
  }

  if (!kioskEnabled) {
    return (
      <KioskResultScreen
        variant="policy-blocked"
        title="Self-service check-in is unavailable"
        message="Please proceed to reception."
        onHome={goHome}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {rackCentre ? <KioskConnectivityGuard /> : null}
      {screen === "qr" && rackCentre ? (
        <RackCentreQrScanFlow
          qrEnabled={qrCheckInEnabled}
          onBack={goHome}
          onFindVisit={() => goBooking()}
        />
      ) : screen === "qr" ? (
        <KioskQrFlow
          qrEnabled={qrCheckInEnabled}
          onBack={goHome}
          onFindBooking={goBooking}
          onRegister={!allowWalkIns ? undefined : goRegister}
        />
      ) : screen === "checkout" && rackCentre ? (
        <RackCentreCheckoutFlow onBack={goHome} />
      ) : screen === "booking" && rackCentre ? (
        <RackCentreFindVisitFlow onBack={goHome} />
      ) : screen === "booking" || screen === "checkout" ? (
        <KioskBookingFlow
          intent={screen === "checkout" ? "checkout" : "lookup"}
          onBack={goHome}
          onTryBooking={() => goBooking()}
          initialQuery={bookingQuery}
        />
      ) : screen === "register" && !rackCentre ? (
        <KioskRegisterFlow onBack={goHome} onTryBooking={goBooking} />
      ) : (
        <KioskHome
          branding={branding}
          allowWalkIns={rackCentre ? false : allowWalkIns}
          qrEnabled={qrCheckInEnabled}
          onSelect={setScreen}
          onSearch={goBooking}
        />
      )}
    </div>
  );
}

export function KioskShell() {
  return (
    <KioskOperationalProvider>
      <KioskShellContent />
    </KioskOperationalProvider>
  );
}
