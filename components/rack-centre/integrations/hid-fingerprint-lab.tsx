"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  createHidFingerprintBrowserClient,
  type HidCaptureOutcome,
  type HidReaderDiscovery,
} from "@/lib/devices/fingerprint/browser/hid-fingerprint-client";

type LabPhase =
  | "idle"
  | "loading-sdk"
  | "sdk-ready"
  | "discovering"
  | "ready"
  | "awaiting-consent"
  | "capturing"
  | "error";

export function HidFingerprintLab() {
  const clientRef = useRef(createHidFingerprintBrowserClient());
  const [phase, setPhase] = useState<LabPhase>("idle");
  const [sdkMessage, setSdkMessage] = useState<string>("SDK not loaded yet");
  const [discovery, setDiscovery] = useState<HidReaderDiscovery | null>(null);
  const [capture, setCapture] = useState<HidCaptureOutcome | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initializeSdk = useCallback(async () => {
    setPhase("loading-sdk");
    setError(null);
    setCapture(null);
    const result = await clientRef.current.initialize();
    setSdkMessage(result.message);
    if (!result.ok) {
      setPhase("error");
      setError(result.message);
      return;
    }
    setPhase("sdk-ready");
  }, []);

  const discover = useCallback(async () => {
    setPhase("discovering");
    setError(null);
    setCapture(null);
    const result = await clientRef.current.discoverReaders();
    setDiscovery(result);
    if (!result.connected) {
      setPhase("error");
      setError(result.message);
      return;
    }
    setPhase("ready");
  }, []);

  const runCapture = useCallback(async () => {
    if (!consent) {
      setPhase("awaiting-consent");
      setError("Confirm consent before capturing a fingerprint sample.");
      return;
    }
    setPhase("capturing");
    setError(null);
    setCapture(null);
    const outcome = await clientRef.current.captureSample({
      consentConfirmed: true,
      timeoutMs: 30_000,
      deviceUid: discovery?.deviceIds[0],
    });
    setCapture(outcome);
    if (!outcome.ok) {
      setPhase("error");
      setError(outcome.message);
      return;
    }
    setPhase("ready");
  }, [consent, discovery?.deviceIds]);

  useEffect(() => {
    return () => {
      void clientRef.current.cancelCapture();
    };
  }, []);

  return (
    <section className="content-card panel" aria-labelledby="hid-fp-lab-title">
      <h2 id="hid-fp-lab-title">HID fingerprint lab</h2>
      <p>
        Browser communication with HID Authentication Device Client and the DigitalPersona 4500.
        Samples are never uploaded or enrolled from this panel.
      </p>

      <div className="page-stack" style={{ gap: "0.75rem" }}>
        <p role="status">
          <strong>Phase:</strong> {phase}
        </p>
        <p>
          <strong>SDK:</strong> {sdkMessage}
        </p>
        {discovery ? (
          <p>
            <strong>Discovery:</strong> {discovery.message}
            {discovery.deviceIds.length > 0
              ? ` · device ${discovery.deviceIds[0].slice(0, 12)}…`
              : null}
          </p>
        ) : null}
        {capture ? (
          <p>
            <strong>Capture:</strong> {capture.message}
            {capture.discardedPayloadLength != null
              ? ` · discarded payload length ${capture.discardedPayloadLength}`
              : null}
            {capture.sampleRef ? ` · ref ${capture.sampleRef}` : null}
          </p>
        ) : null}
        {error ? (
          <p className="kiosk-find-error" role="alert">
            {error}
          </p>
        ) : null}

        <label style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start" }}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span>
            I consent to a one-time fingerprint capture test on this workstation. The sample will
            be discarded in the browser and will not be stored, enrolled, or sent to the server.
          </span>
        </label>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          <button type="button" className="btn" onClick={() => void initializeSdk()}>
            Load HID SDK
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void discover()}
            disabled={phase === "loading-sdk" || phase === "capturing"}
          >
            Discover readers
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => void runCapture()}
            disabled={!consent || phase === "capturing" || phase === "loading-sdk"}
          >
            {phase === "capturing" ? "Place finger on reader…" : "Capture test sample"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void clientRef.current.cancelCapture()}
            disabled={phase !== "capturing"}
          >
            Cancel capture
          </button>
        </div>

        <ul className="muted" style={{ margin: 0, paddingLeft: "1.25rem" }}>
          <li>Requires HID Authentication Device Client (DpHost / DPAgent) on this PC.</li>
          <li>WBF driver may be present; capture still goes through the HID local client + WebSDK.</li>
          <li>Enrollment / matching engine is not enabled — capture success ≠ enrolled.</li>
        </ul>
      </div>
    </section>
  );
}
