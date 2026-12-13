"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import { KStatus } from "@/components/rack-centre/kiosk/journey-shell";
import { ApiError } from "@/lib/api/client";
import { completeHidCaptureBioStarSync } from "@/lib/api/biostar";
import {
  createHidFingerprintBrowserClient,
  ensureHidFingerprintSdkLoaded,
  type HidCaptureOutcome,
} from "@/lib/devices/fingerprint/browser/hid-fingerprint-client";
import { statusClassForTone } from "@/lib/kiosk/kiosk-blocker-messages";
import { endKioskTiming, startKioskTiming } from "@/lib/kiosk/kiosk-timing";
import { presentBiometricJourneyStatus } from "@/lib/rack-centre/precheckin-photo-capture";

type Props = {
  visitorId: string;
  visitId: string;
  visitorFirstName: string;
  timingSessionId?: string;
  onComplete: (result: {
    biostarUserId: string | null;
    message: string;
  }) => void;
  onBack: () => void;
};

export function FingerprintCaptureSyncStep({
  visitorId,
  visitId,
  visitorFirstName,
  timingSessionId,
  onComplete,
  onBack,
}: Props) {
  const clientRef = useRef(createHidFingerprintBrowserClient());
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [captureStatus, setCaptureStatus] = useState("Not started");
  const [biostarStatus, setBiostarStatus] = useState("Pending");
  const biometricLabels = presentBiometricJourneyStatus({
    captureSucceeded: false,
    enrollmentConfirmed: false,
    verificationSucceeded: false,
    enrollmentServiceAvailable: false,
    matchingServiceAvailable: false,
  });
  const [enrollmentStatus] = useState(biometricLabels.enrollment);
  const [verificationStatus] = useState(biometricLabels.verification);
  const [notice, setNotice] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const completedRef = useRef(false);

  useEffect(() => {
    void ensureHidFingerprintSdkLoaded().catch(() => {
      // Fingerprint step reports reader/SDK failures on capture.
    });
    return () => {
      void clientRef.current.cancelCapture();
    };
  }, []);

  const run = useCallback(async () => {
    if (busy || completedRef.current) return;
    if (!consent) {
      setNotice("Confirm fingerprint capture consent before continuing.");
      setCaptureStatus("Failed");
      return;
    }

    setBusy(true);
    setNotice(null);
    setSuccessMessage(null);
    setCaptureStatus("Capturing");
    setBiostarStatus("Pending");
    if (timingSessionId) {
      startKioskTiming(timingSessionId, "fingerprint_start_to_capture");
    }

    let outcome: HidCaptureOutcome;
    try {
      const init = await clientRef.current.initialize();
      if (!init.ok) {
        outcome = {
          ok: false,
          code: "sdk_unavailable",
          message: init.message,
        };
      } else {
        const discovery = await clientRef.current.discoverReaders();
        if (!discovery.connected) {
          outcome = {
            ok: false,
            code: "reader_disconnected",
            message: discovery.message,
          };
        } else {
          outcome = await clientRef.current.captureSample({
            consentConfirmed: true,
            timeoutMs: 30_000,
            deviceUid: discovery.deviceIds[0],
          });
        }
      }
    } catch (error) {
      outcome = {
        ok: false,
        code: "error",
        message:
          error instanceof Error ? error.message : "Fingerprint capture failed",
      };
    }

    if (timingSessionId) {
      endKioskTiming(timingSessionId, "fingerprint_start_to_capture", {
        ok: outcome.ok,
        code: outcome.code,
      });
      startKioskTiming(timingSessionId, "capture_to_biostar");
    }

    // Sample discarded inside HidFingerprintBrowserClient — never uploaded.
    try {
      if (outcome.ok) {
        setBiostarStatus("Synchronizing");
      }
      const sync = await completeHidCaptureBioStarSync({
        visitorId,
        visitId,
        consentConfirmed: true,
        captureSucceeded: outcome.ok,
        captureCode: outcome.code,
        captureMessage: outcome.message,
        discardedPayloadLength: outcome.discardedPayloadLength ?? null,
        sampleRef: outcome.sampleRef ?? null,
        provider: "hid-digitalpersona",
      });
      if (timingSessionId) {
        endKioskTiming(timingSessionId, "capture_to_biostar", {
          biostar: sync.biostarSyncStatus,
          skipped: sync.biostarSyncStatus === "Not required",
        });
      }
      setCaptureStatus(sync.captureStatus);
      setBiostarStatus(sync.biostarSyncStatus);
      if (sync.bothSucceeded) {
        completedRef.current = true;
        setSuccessMessage(sync.message);
        onComplete({
          biostarUserId: sync.biostarUserId,
          message: sync.message,
        });
      } else {
        setNotice(sync.message);
      }
    } catch (error) {
      if (timingSessionId) {
        endKioskTiming(timingSessionId, "capture_to_biostar", {
          biostar: "Failed",
        });
      }
      setCaptureStatus(outcome.ok ? "Captured" : "Failed");
      setBiostarStatus("Failed");
      setNotice(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : "BioStar synchronization failed",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, consent, onComplete, timingSessionId, visitId, visitorId]);

  return (
    <div className="kiosk-confirm">
      <div className="visitor-confirm">
        <RackIcon name="fingerprint" size={48} />
        <div>
          <div className="eyebrow">Fingerprint step</div>
          <h1>{visitorFirstName}, place your finger on the reader</h1>
          <p>{biometricLabels.limitation}</p>
        </div>
      </div>

      <div className="kiosk-status-grid">
        <KStatus icon="fingerprint" label="Fingerprint capture" value={captureStatus} />
        <KStatus icon="plug" label="BioStar visitor sync" value={biostarStatus} />
        <KStatus icon="shield" label="Fingerprint enrollment" value={enrollmentStatus} />
        <KStatus icon="shield" label="Fingerprint verification" value={verificationStatus} />
      </div>

      <label className="kiosk-find-note" style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
        <input
          type="checkbox"
          checked={consent}
          disabled={busy || completedRef.current}
          onChange={(event) => setConsent(event.target.checked)}
        />
        <span>
          I consent to a one-time fingerprint capture on this workstation. The sample will be
          discarded immediately and will not be stored or sent to BioStar as a biometric
          enrollment.
        </span>
      </label>

      {successMessage ? (
        <p className="kiosk-find-note" role="status">
          <span className={statusClassForTone("ready")}>
            <i />
            {successMessage}
          </span>
        </p>
      ) : null}
      {notice ? (
        <p className="kiosk-find-error" role="alert">
          {notice}
        </p>
      ) : null}

      <div className="kiosk-buttons">
        <button type="button" className="kiosk-btn" onClick={onBack} disabled={busy}>
          Back
        </button>
        <button
          type="button"
          className="kiosk-btn primary"
          disabled={busy || !consent || completedRef.current}
          onClick={() => void run()}
        >
          {busy
            ? biostarStatus === "Synchronizing"
              ? "Synchronizing…"
              : "Capturing…"
            : successMessage
              ? "Advancing…"
              : "Capture & sync visitor"}
          {busy || successMessage ? null : <RackIcon name="arrow" />}
        </button>
      </div>
    </div>
  );
}
