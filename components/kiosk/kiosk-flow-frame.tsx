"use client";

import { KioskHeader } from "@/components/kiosk/kiosk-header";
import { useRackCentreVisual } from "@/components/rack-centre/visual";
import {
  kioskFlowMain,
  kioskFlowNarrow,
  kioskFlowPageGradient,
  kioskFlowWide,
} from "@/components/kiosk/kiosk-ui";
import { cn } from "@/lib/utils/cn";

export function KioskFlowFrame({
  title,
  subtitle,
  onBack,
  children,
  wide = false,
  footer,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  children: React.ReactNode;
  wide?: boolean;
  footer?: React.ReactNode;
}) {
  const rackCentre = useRackCentreVisual();

  if (rackCentre) {
    const rackTitle =
      title === "Find my booking"
        ? "Find a visit"
        : title === "Scan QR code"
          ? "Scan invitation"
          : title === "New visitor"
            ? "Walk-in"
            : title;

    return (
      <div className="kiosk-flow">
        <header className="kiosk-flow-banner">
          <button type="button" className="back-link" onClick={onBack}>
            Back to welcome
          </button>
          <p className="eyebrow">
            <span className="live-dot" /> Rack Centre <span className="eyebrow-separator">/</span>{" "}
            Self check-in
          </p>
          <h2>{rackTitle}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </header>
        <section className="panel kiosk-flow-panel">{children}</section>
        {footer ? <div className="kiosk-flow-footer">{footer}</div> : null}
      </div>
    );
  }

  return (
    <div className={cn("flex h-full min-h-0 flex-1 flex-col", kioskFlowPageGradient)}>
      <KioskHeader title={title} subtitle={subtitle} onBack={onBack} />
      <main
        id="kiosk-main"
        role="main"
        className={cn(kioskFlowMain, wide ? kioskFlowWide : kioskFlowNarrow)}
      >
        {children}
      </main>
      {footer}
    </div>
  );
}
