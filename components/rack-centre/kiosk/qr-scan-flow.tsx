"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import { KioskProgress, SCAN_STEPS } from "@/components/rack-centre/kiosk/journey-shell";
import {
  loadConfirmVisitContext,
  RackCentreVisitConfirm,
  type ConfirmVisitContext,
} from "@/components/rack-centre/kiosk/visit-confirm";
import {
  KioskQrScanner,
  type QrScannerCameraStatus,
} from "@/components/kiosk/kiosk-qr-scanner";
import { useDeviceQrScanners } from "@/hooks/use-device-qr-scanners";
import { resolveQrWithRetry } from "@/lib/kiosk/resolve-qr-with-retry";
import { kioskJourneyStates } from "@/lib/rack-centre/kiosk-find-visit";
import {
  canCheckOutVisit,
  canKioskCheckInVisit,
  isVisitAwaitingPreVisitApproval,
} from "@/lib/visits/actions";

type ScanError = {
  title: string;
  message: string;
};

export function RackCentreQrScanFlow({
  qrEnabled = true,
  onBack,
  onFindVisit,
}: {
  qrEnabled?: boolean;
  onBack: () => void;
  onFindVisit: () => void;
}) {
  const [phase, setPhase] = useState<"scan" | "confirm">("scan");
  const [selected, setSelected] = useState<ConfirmVisitContext | null>(null);
  const [scanError, setScanError] = useState<ScanError | null>(null);
  const [resolving, setResolving] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<QrScannerCameraStatus>("loading");
  const [scannerKey, setScannerKey] = useState(0);
  const [scannerReady, setScannerReady] = useState(false);
  const resolvingRef = useRef(false);
  const lastTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setScannerReady(true), 120);
    return () => window.clearTimeout(timer);
  }, [scannerKey]);

  const resetToScan = useCallback(() => {
    resolvingRef.current = false;
    lastTokenRef.current = null;
    setSelected(null);
    setScanError(null);
    setResolving(false);
    setCameraStatus("loading");
    setScannerReady(false);
    setScannerKey((value) => value + 1);
    setPhase("scan");
  }, []);

  const handleResolveScan = useCallback(
    async (qrToken: string) => {
      if (resolvingRef.current || phase !== "scan") {
        return;
      }
      if (qrToken === lastTokenRef.current) {
        return;
      }
      resolvingRef.current = true;
      lastTokenRef.current = qrToken;
      setResolving(true);
      setScanError(null);
      try {
        const resolved = await resolveQrWithRetry(qrToken, {
          shouldAbort: () => phase !== "scan",
        });
        if (resolved.kind === "aborted") {
          return;
        }
        if (resolved.kind === "failed") {
          setScanError({ title: resolved.title, message: resolved.message });
          return;
        }

        const visit = resolved.visit;
        if (isVisitAwaitingPreVisitApproval(visit.status)) {
          setScanError({
            title: "Visit awaiting approval",
            message: "This visit is still waiting for approval. Please see the reception officer.",
          });
          return;
        }
        if (canCheckOutVisit(visit.status) && !canKioskCheckInVisit(visit.status)) {
          setScanError({
            title: "Visit already checked in",
            message: "Use Check-Out on the welcome screen to complete this visit.",
          });
          return;
        }
        if (!canKioskCheckInVisit(visit.status)) {
          setScanError({
            title: "Visit cannot be checked in",
            message: "This visit is not eligible for check-in. Please see the reception officer.",
          });
          return;
        }

        try {
          const context = await loadConfirmVisitContext(visit);
          setSelected(context);
          setPhase("confirm");
        } catch {
          setScanError({
            title: "Visit details unavailable",
            message: "The visit could not be loaded for confirmation. Please see the reception officer.",
          });
        }
      } finally {
        resolvingRef.current = false;
        setResolving(false);
      }
    },
    [phase],
  );

  const { handleCameraDecode, setCameraReady } = useDeviceQrScanners(
    qrEnabled && phase === "scan" && !scanError,
    (scan) => {
      void handleResolveScan(scan.token);
    },
  );

  useEffect(() => {
    if (cameraStatus === "ready") {
      setCameraReady(true);
    } else if (
      cameraStatus === "permission-denied" ||
      cameraStatus === "no-camera" ||
      cameraStatus === "failed" ||
      cameraStatus === "timeout"
    ) {
      setCameraReady(false, `Camera status: ${cameraStatus}`);
    }
  }, [cameraStatus, setCameraReady]);

  if (phase === "confirm" && selected) {
    return (
      <RackCentreVisitConfirm
        selected={selected}
        journey="scan"
        onReject={resetToScan}
        onBack={onBack}
      />
    );
  }

  const scannerActive =
    qrEnabled && !scanError && (cameraStatus === "loading" || cameraStatus === "ready");
  const cameraFailed =
    qrEnabled && !scanError && cameraStatus !== "loading" && cameraStatus !== "ready";

  return (
    <main className="kiosk-flow">
      <KioskProgress steps={SCAN_STEPS} states={kioskJourneyStates("identify")} />
      <div className="scanner-layout">
        <div className="scanner" aria-live="polite">
          {!qrEnabled ? (
            <>
              <div className="scan-frame">
                <i />
                <i />
                <i />
                <i />
                <RackIcon name="qr" size={100} />
              </div>
              <span>QR scanning is not enabled at this location</span>
            </>
          ) : scanError ? (
            <>
              <div className="scan-frame">
                <i />
                <i />
                <i />
                <i />
                <RackIcon name="alert" size={72} />
              </div>
              <span>{scanError.title}</span>
            </>
          ) : cameraFailed ? (
            <>
              <div className="scan-frame">
                <i />
                <i />
                <i />
                <i />
                <RackIcon name="alert" size={72} />
              </div>
              <span>Camera unavailable</span>
            </>
          ) : !scannerReady ? (
            <>
              <div className="scan-frame">
                <i />
                <i />
                <i />
                <i />
                <RackIcon name="qr" size={100} />
              </div>
              <span>Preparing scanner…</span>
            </>
          ) : (
            <div className="kiosk-scan-camera">
              <KioskQrScanner
                active={scannerActive}
                scannerKey={scannerKey}
                resolving={resolving}
                onScan={(token) => {
                  handleCameraDecode(token);
                }}
                onCameraStatus={setCameraStatus}
                onRestart={() => {
                  setCameraStatus("loading");
                  setScannerReady(false);
                  setScannerKey((value) => value + 1);
                }}
              />
            </div>
          )}
        </div>

        <div className="scanner-copy">
          <div className="eyebrow">Step 1 of 6</div>
          <h1>Scan your visit QR code</h1>
          <p>Open the confirmation email on your phone and hold the code in front of the scanner.</p>
          <div className="instruction">
            <span>1</span>
            Increase your screen brightness
          </div>
          <div className="instruction">
            <span>2</span>
            Keep your phone 15–20 cm from the scanner
          </div>
          <div className="instruction">
            <span>3</span>
            A USB barcode scanner may also be used at this kiosk
          </div>
          {resolving ? <p className="kiosk-find-note">Reading your visit code…</p> : null}
          {scanError ? (
            <p className="kiosk-find-error" role="alert">
              {scanError.message}
            </p>
          ) : null}
          {!qrEnabled ? (
            <p className="kiosk-find-error" role="status">
              QR scanning is not enabled at this location. Use Find My Visit or see reception.
            </p>
          ) : null}
          {scanError || cameraFailed || !qrEnabled ? (
            <button type="button" className="kiosk-btn primary" onClick={scanError || cameraFailed ? resetToScan : onFindVisit}>
              {scanError || cameraFailed ? "Try Again" : "Find My Visit"}
              <RackIcon name="arrow" />
            </button>
          ) : null}
          {(scanError || cameraFailed) && (
            <button type="button" className="kiosk-btn" onClick={onFindVisit}>
              Find My Visit
            </button>
          )}
          <button type="button" className="kiosk-btn" onClick={onBack}>
            Cancel
          </button>
        </div>
      </div>
    </main>
  );
}
