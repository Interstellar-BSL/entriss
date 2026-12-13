"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import { KioskProgress, SCAN_STEPS } from "@/components/rack-centre/kiosk/journey-shell";
import { WedgeCaptureField } from "@/components/rack-centre/kiosk/wedge-capture-field";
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
import {
  formatQrVisitorError,
  mapIncompleteScanError,
} from "@/lib/kiosk/qr-resolve-errors";
import { resolveQrWithRetry } from "@/lib/kiosk/resolve-qr-with-retry";
import { ensureHidFingerprintSdkLoaded } from "@/lib/devices/fingerprint/browser/hid-fingerprint-client";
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

type ResolverOutcome = "idle" | "resolving" | "resolved" | "failed";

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
  const [resolverOutcome, setResolverOutcome] = useState<ResolverOutcome>("idle");
  const [cameraStatus, setCameraStatus] = useState<QrScannerCameraStatus>("loading");
  const [scannerKey, setScannerKey] = useState(0);
  const [scannerReady, setScannerReady] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const resolvingRef = useRef(false);
  const lastTokenRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setScannerReady(true), 120);
    return () => window.clearTimeout(timer);
  }, [scannerKey]);

  useEffect(() => {
    void ensureHidFingerprintSdkLoaded().catch(() => {
      // Warm HID WebSDK while the kiosk is idle; capture step reports failures.
    });
  }, []);

  const resetToScan = useCallback(() => {
    resolvingRef.current = false;
    lastTokenRef.current = null;
    setSelected(null);
    setScanError(null);
    setResolving(false);
    setResolverOutcome("idle");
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
      setResolverOutcome("resolving");
      setScanError(null);
      try {
        const resolved = await resolveQrWithRetry(qrToken, {
          shouldAbort: () => phase !== "scan",
        });
        if (resolved.kind === "aborted") {
          return;
        }
        if (resolved.kind === "failed") {
          setResolverOutcome("failed");
          setScanError({ title: resolved.title, message: resolved.message });
          return;
        }

        const visit = resolved.visit;
        if (isVisitAwaitingPreVisitApproval(visit.status)) {
          setResolverOutcome("failed");
          setScanError({
            title: "Visit awaiting approval",
            message: "This visit is still waiting for approval. Please see the reception officer.",
          });
          return;
        }
        if (canCheckOutVisit(visit.status) && !canKioskCheckInVisit(visit.status)) {
          setResolverOutcome("failed");
          setScanError({
            title: "Visitor already checked in",
            message: "Use Check-Out on the welcome screen to complete this visit.",
          });
          return;
        }
        if (visit.status === "CHECKED_OUT") {
          setResolverOutcome("failed");
          setScanError({
            title: "Visitor already checked out",
            message: "This visit has already been completed. Please see the reception officer.",
          });
          return;
        }
        if (!canKioskCheckInVisit(visit.status)) {
          setResolverOutcome("failed");
          setScanError({
            title: "Visit cannot be checked in",
            message: "This visit is not eligible for check-in. Please see the reception officer.",
          });
          return;
        }

        try {
          const context = await loadConfirmVisitContext(visit);
          setResolverOutcome("resolved");
          setSelected(context);
          setPhase("confirm");
        } catch {
          setResolverOutcome("failed");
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

  const listening = qrEnabled && phase === "scan" && !scanError;
  const {
    handleCameraDecode,
    setCameraReady,
    ingestWedgeText,
    diagnostics,
    wedgeError,
  } = useDeviceQrScanners(listening, (scan) => {
    void handleResolveScan(scan.token);
  });

  useEffect(() => {
    if (wedgeError) {
      const incomplete =
        /incomplete/i.test(wedgeError) || /cut off|finished reading/i.test(wedgeError);
      if (incomplete) {
        const mapped = mapIncompleteScanError(wedgeError);
        const formatted = formatQrVisitorError(mapped);
        setScanError(formatted);
      } else if (/not an Entriss|Invalid QR format/i.test(wedgeError)) {
        setScanError({
          title: "Invalid QR format",
          message: `${wedgeError} Use Find My Visit if scanning keeps failing.`,
        });
      } else {
        setScanError({ title: "QR scan failed", message: wedgeError });
      }
      setResolverOutcome("failed");
    }
  }, [wedgeError]);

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
      <WedgeCaptureField
        enabled={listening}
        onBulkInput={(text) => ingestWedgeText(text, "idle")}
      />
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
              <span className="status danger">
                <i />
                {scanError.title}
              </span>
            </>
          ) : resolving ? (
            <>
              <div className="scan-frame">
                <i />
                <i />
                <i />
                <i />
                <RackIcon name="qr" size={100} />
              </div>
              <span className="status warning">
                <i />
                Reading visit code…
              </span>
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
              <span>Camera unavailable — USB scanner still listening</span>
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
          <p>
            Open the arrival QR on your phone and hold it to the CECON barcode scanner, or use the
            camera view.
          </p>
          <div className="instruction">
            <span>1</span>
            Increase your screen brightness
          </div>
          <div className="instruction">
            <span>2</span>
            Keep the code steady 10–20 cm from the scanner
          </div>
          <div className="instruction">
            <span>3</span>
            Wait for confirmation — do not type in Find My Visit while scanning
          </div>
          {qrEnabled && !scanError && scannerReady ? (
            <p className="kiosk-find-note" role="status">
              <span className="status success">
                <i />
                Ready for check-in scan
              </span>
              {" · "}
              USB keyboard-wedge listening
              {diagnostics
                ? ` · last ${diagnostics.sanitizedPreview}`
                : ""}
            </p>
          ) : null}
          {resolving ? <p className="kiosk-find-note">Resolving your visit…</p> : null}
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

          <button
            type="button"
            className="kiosk-btn"
            onClick={() => setShowDiagnostics((value) => !value)}
          >
            {showDiagnostics ? "Hide scan diagnostics" : "Show scan diagnostics"}
          </button>
          {showDiagnostics ? (
            <dl className="kiosk-find-note" aria-label="Sanitized scanner diagnostics">
              <div>
                <dt>Total characters captured</dt>
                <dd>{diagnostics?.bufferedLength ?? 0}</dd>
              </div>
              <div>
                <dt>Input bursts</dt>
                <dd>{diagnostics?.burstCount ?? 0}</dd>
              </div>
              <div>
                <dt>Input type</dt>
                <dd>{diagnostics?.inputType ?? "empty"}</dd>
              </div>
              <div>
                <dt>Terminator</dt>
                <dd>{diagnostics?.terminator ?? "none"}</dd>
              </div>
              <div>
                <dt>Assemble status</dt>
                <dd>{diagnostics?.assembleStatus ?? "empty"}</dd>
              </div>
              <div>
                <dt>Complete token assembled</dt>
                <dd>{diagnostics?.completeTokenAssembled ? "yes" : "no"}</dd>
              </div>
              <div>
                <dt>Looks like visit token</dt>
                <dd>{diagnostics?.looksLikeEntrissToken ? "yes" : "no"}</dd>
              </div>
              <div>
                <dt>Preview</dt>
                <dd>{diagnostics?.sanitizedPreview ?? "(none)"}</dd>
              </div>
              <div>
                <dt>Resolver</dt>
                <dd>{resolverOutcome}</dd>
              </div>
            </dl>
          ) : null}

          {scanError || cameraFailed || !qrEnabled ? (
            <button
              type="button"
              className="kiosk-btn primary"
              onClick={scanError || cameraFailed ? resetToScan : onFindVisit}
            >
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
