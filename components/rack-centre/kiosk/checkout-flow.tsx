"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import { WedgeCaptureField } from "@/components/rack-centre/kiosk/wedge-capture-field";
import {
  loadConfirmVisitContext,
  type ConfirmVisitContext,
} from "@/components/rack-centre/kiosk/visit-confirm";
import {
  CHECKOUT_FIND_STEPS,
  CHECKOUT_SCAN_STEPS,
  CheckOutSuccess,
  KioskProgress,
  KStatus,
  SecurityNote,
} from "@/components/rack-centre/kiosk/journey-shell";
import { RackCentreStatusBadge } from "@/components/rack-centre/status-badge";
import {
  KioskQrScanner,
  type QrScannerCameraStatus,
} from "@/components/kiosk/kiosk-qr-scanner";
import { useDeviceQrScanners } from "@/hooks/use-device-qr-scanners";
import { ApiError } from "@/lib/api/client";
import { checkOutVisit, getRackCentreVisitDetail, searchVisits } from "@/lib/api/visits";
import { getRackCentreVisitorProfile } from "@/lib/api/visitors";
import {
  formatQrVisitorError,
  mapIncompleteScanError,
} from "@/lib/kiosk/qr-resolve-errors";
import { resolveQrWithRetry } from "@/lib/kiosk/resolve-qr-with-retry";
import { onsiteDurationLabel } from "@/lib/rack-centre/operational-reports";
import {
  kioskCheckoutEligibility,
  kioskLookupInput,
  type KioskLookupFields,
  type KioskStepState,
} from "@/lib/rack-centre/kiosk-find-visit";
import { formatLagosStamp } from "@/lib/rack-centre/request-window-status";
import { storedImageUrl } from "@/lib/rack-centre/stored-image";
import { canCheckOutVisit } from "@/lib/visits/actions";
import type { VisitWithRelations } from "@/lib/services/internal/visit-include";

import "@/components/rack-centre/kiosk/journey.css";
import "@/components/rack-centre/kiosk/find-visit.css";

type Screen = "home" | "qr" | "find" | "confirm" | "success";

type ScanError = { title: string; message: string };

type ListedVisit = {
  visit: VisitWithRelations;
  reference: string;
  location: string;
  checkInLabel: string;
  duration: string;
};

const EMPTY_FIELDS: KioskLookupFields = {
  reference: "",
  name: "",
  email: "",
  phone: "",
};

function checkoutSteps(current: 0 | 1 | 2): KioskStepState[] {
  return [0, 1, 2].map((index) =>
    index < current ? "completed" : index === current ? "current" : "pending",
  );
}

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function visitorName(visit: VisitWithRelations) {
  return `${visit.visitor.firstName} ${visit.visitor.lastName}`.trim() || "Visitor";
}

export function RackCentreCheckoutFlow({ onBack }: { onBack?: () => void }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [selected, setSelected] = useState<ConfirmVisitContext | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [checkInLabel, setCheckInLabel] = useState("—");
  const [durationLabel, setDurationLabel] = useState("—");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [successName, setSuccessName] = useState("");
  const [successTime, setSuccessTime] = useState("");
  const [source, setSource] = useState<"qr" | "find">("qr");
  const busyRef = useRef(false);

  const goHome = useCallback(() => {
    setSelected(null);
    setPhotoUrl(null);
    setNotice(null);
    setBusy(false);
    busyRef.current = false;
    setScreen("home");
  }, []);

  async function openConfirm(visit: VisitWithRelations, from: "qr" | "find") {
    if (!canCheckOutVisit(visit.status)) {
      throw new Error(
        visit.status === "CHECKED_OUT"
          ? "This visitor has already checked out."
          : "This visitor is not checked in.",
      );
    }
    const context = await loadConfirmVisitContext(visit);
    const checkedInAt = visit.checkedInAt ? new Date(visit.checkedInAt) : null;
    const now = new Date();
    setSelected(context);
    setSource(from);
    setCheckInLabel(checkedInAt ? formatLagosStamp(checkedInAt.toISOString()) : "Not recorded");
    setDurationLabel(checkedInAt ? onsiteDurationLabel(checkedInAt, now) : "—");
    setNotice(null);
    try {
      const profile = await getRackCentreVisitorProfile(visit.visitorId);
      setPhotoUrl(storedImageUrl(profile.visitor.photoUrl) ?? null);
    } catch {
      setPhotoUrl(storedImageUrl(visit.visitor.photoUrl) ?? null);
    }
    setScreen("confirm");
  }

  async function confirmCheckout() {
    if (!selected || busyRef.current) {
      return;
    }
    if (!canCheckOutVisit(selected.visit.status)) {
      setNotice(
        selected.visit.status === "CHECKED_OUT"
          ? "This visitor has already checked out."
          : "This visitor is not checked in.",
      );
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result = await checkOutVisit(selected.visit.id);
      const name = visitorName(result.visit);
      const first = name.split(" ")[0] || name;
      const checkedOutAt = result.visit.checkedOutAt
        ? new Date(result.visit.checkedOutAt).toISOString()
        : new Date().toISOString();
      setSuccessName(first);
      setSuccessTime(formatLagosStamp(checkedOutAt));
      setScreen("success");
    } catch (error) {
      setNotice(error instanceof ApiError ? error.message : "Check-out failed. Please try again.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (screen === "success") {
    return (
      <CheckOutSuccess
        firstName={successName}
        checkOutTime={successTime}
        onFinish={goHome}
      />
    );
  }

  if (screen === "confirm" && selected) {
    const name = visitorName(selected.visit);
    const company = selected.visit.visitor.company?.trim() || "Company not specified";
    return (
      <main className="kiosk-confirm">
        <KioskProgress
          steps={source === "qr" ? CHECKOUT_SCAN_STEPS : CHECKOUT_FIND_STEPS}
          states={checkoutSteps(1)}
        />
        <div className="visitor-confirm">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="avatar lg"
              src={photoUrl}
              alt={`Photograph of ${name}`}
              width={88}
              height={88}
              style={{ objectFit: "cover", borderRadius: 18 }}
            />
          ) : (
            <span className="avatar lg">{initials(name)}</span>
          )}
          <div>
            <div className="eyebrow">Confirm check-out</div>
            <h1>{name}</h1>
            <p>
              {company} · Request {selected.reference}
              {selected.location ? ` · ${selected.location}` : ""}
            </p>
          </div>
        </div>
        <div className="kiosk-status-grid">
          <KStatus icon="history" label="Checked in" value={checkInLabel} />
          <KStatus icon="clock" label="Onsite duration" value={durationLabel} />
          <KStatus icon="file" label="Access request" value={selected.reference} />
          <KStatus icon="building" label="Company" value={company} />
        </div>
        {notice ? (
          <p className="kiosk-find-error" role="alert">
            {notice}
          </p>
        ) : null}
        <div className="kiosk-buttons">
          <button
            type="button"
            className="kiosk-btn"
            onClick={() => setScreen(source === "qr" ? "qr" : "find")}
            disabled={busy}
          >
            Not this visitor
          </button>
          <button
            type="button"
            className="kiosk-btn primary"
            onClick={() => void confirmCheckout()}
            disabled={busy}
          >
            {busy ? "Checking out…" : "Confirm check-out"}
            {busy ? null : <RackIcon name="arrow" />}
          </button>
        </div>
      </main>
    );
  }

  if (screen === "qr") {
    return (
      <CheckoutQrPanel
        onBack={goHome}
        onFind={() => setScreen("find")}
        onResolved={(visit) => openConfirm(visit, "qr")}
      />
    );
  }

  if (screen === "find") {
    return (
      <CheckoutFindPanel
        onBack={goHome}
        onSelect={(visit) => openConfirm(visit, "find")}
      />
    );
  }

  return (
    <main className="kiosk-welcome kiosk-welcome-stack">
      <div className="kiosk-title">
        <span className="kiosk-symbol">
          <RackIcon name="logout" size={34} />
        </span>
        <h1>Check-Out</h1>
        <p>Scan your QR code or find your active visit to leave the site.</p>
      </div>
      <div className="kiosk-actions kiosk-primary-actions">
        <button type="button" className="primary-tile" onClick={() => setScreen("qr")}>
          <span>
            <RackIcon name="qr" size={46} />
          </span>
          <div>
            <strong>Scan QR Code</strong>
            <small>Use your visitor QR to check out</small>
          </div>
          <RackIcon name="arrow" size={28} />
        </button>
        <button type="button" onClick={() => setScreen("find")}>
          <span>
            <RackIcon name="search" size={36} />
          </span>
          <div>
            <strong>Find Visitor</strong>
            <small>Search checked-in visitors only</small>
          </div>
          <RackIcon name="arrow" />
        </button>
        <button type="button" disabled aria-disabled="true" title="Fingerprint matching is not available">
          <span>
            <RackIcon name="fingerprint" size={36} />
          </span>
          <div>
            <strong>Fingerprint Checkout</strong>
            <small>Fingerprint verification unavailable</small>
          </div>
        </button>
      </div>
      <SecurityNote />
      {onBack ? (
        <div className="kiosk-buttons" style={{ justifyContent: "center" }}>
          <button type="button" className="kiosk-btn" onClick={onBack}>
            Back to welcome
          </button>
        </div>
      ) : null}
    </main>
  );
}

function CheckoutQrPanel({
  onBack,
  onFind,
  onResolved,
}: {
  onBack: () => void;
  onFind: () => void;
  onResolved: (visit: VisitWithRelations) => Promise<void>;
}) {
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

  const reset = useCallback(() => {
    resolvingRef.current = false;
    lastTokenRef.current = null;
    setScanError(null);
    setResolving(false);
    setCameraStatus("loading");
    setScannerReady(false);
    setScannerKey((value) => value + 1);
  }, []);

  const handleResolveScan = useCallback(
    async (qrToken: string) => {
      if (resolvingRef.current) {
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
        const resolved = await resolveQrWithRetry(qrToken);
        if (resolved.kind === "aborted") {
          return;
        }
        if (resolved.kind === "failed") {
          setScanError({ title: resolved.title, message: resolved.message });
          return;
        }
        const visit = resolved.visit;
        if (visit.status === "CHECKED_OUT") {
          setScanError({
            title: "Already checked out",
            message: "This visitor has already completed check-out.",
          });
          return;
        }
        if (!canCheckOutVisit(visit.status)) {
          setScanError({
            title: "Not checked in",
            message: "This visitor is not currently on site. Check-in first, or see reception.",
          });
          return;
        }
        try {
          await onResolved(visit);
        } catch (error) {
          setScanError({
            title: "Check-out unavailable",
            message: error instanceof Error ? error.message : "Could not open check-out confirmation.",
          });
        }
      } finally {
        resolvingRef.current = false;
        setResolving(false);
      }
    },
    [onResolved],
  );

  const listening = !scanError;
  const { handleCameraDecode, setCameraReady, ingestWedgeText, wedgeError } = useDeviceQrScanners(
    listening,
    (scan) => {
      void handleResolveScan(scan.token);
    },
  );

  useEffect(() => {
    if (!wedgeError) {
      return;
    }
    const incomplete = /incomplete/i.test(wedgeError) || /cut off|finished reading/i.test(wedgeError);
    if (incomplete) {
      setScanError(formatQrVisitorError(mapIncompleteScanError(wedgeError)));
    } else {
      setScanError({ title: "QR scan failed", message: wedgeError });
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

  const scannerActive = !scanError && (cameraStatus === "loading" || cameraStatus === "ready");
  const cameraFailed = !scanError && cameraStatus !== "loading" && cameraStatus !== "ready";

  return (
    <main className="kiosk-flow">
      <WedgeCaptureField
        enabled={!scanError}
        onBulkInput={(text) => ingestWedgeText(text, "idle")}
      />
      <KioskProgress steps={CHECKOUT_SCAN_STEPS} states={checkoutSteps(0)} />
      <div className="scanner-layout">
        <div className="scanner" aria-live="polite">
          {scanError ? (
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
                Resolving visitor…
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
                onRestart={reset}
              />
            </div>
          )}
        </div>
        <div className="scanner-copy">
          <div className="eyebrow">Check-out</div>
          <h1>Scan your visitor QR code</h1>
          <p>Hold the arrival QR to the CECON scanner, or use the camera if available.</p>
          {scanError ? (
            <div className="kiosk-find-error" role="alert">
              <strong>{scanError.title}</strong>
              <p>{scanError.message}</p>
              <button type="button" className="kiosk-btn" onClick={reset}>
                Scan again
              </button>
            </div>
          ) : null}
          <div className="kiosk-buttons">
            <button type="button" className="kiosk-btn" onClick={onBack}>
              Back
            </button>
            <button type="button" className="kiosk-btn" onClick={onFind}>
              Find Visitor
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

function CheckoutFindPanel({
  onBack,
  onSelect,
}: {
  onBack: () => void;
  onSelect: (visit: VisitWithRelations) => Promise<void>;
}) {
  const [fields, setFields] = useState<KioskLookupFields>(EMPTY_FIELDS);
  const [formError, setFormError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<ListedVisit[]>([]);
  const [selectError, setSelectError] = useState<string | null>(null);

  async function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const lookup = kioskLookupInput(fields);
    if (!lookup.ok) {
      setFormError(lookup.message);
      return;
    }
    setFormError(null);
    setSelectError(null);
    setSearching(true);
    try {
      const found = await searchVisits(lookup.criteria);
      const eligible = found.visits.filter((visit) => kioskCheckoutEligibility(visit).listed);
      const presented = await Promise.all(
        eligible.map(async (visit) => {
          const checkedInAt = visit.checkedInAt ? new Date(visit.checkedInAt) : null;
          let reference = "—";
          let location = "—";
          try {
            const detail = await getRackCentreVisitDetail(visit.id);
            reference = detail.request.reference;
            location = detail.visit.location;
          } catch {
            /* keep placeholders */
          }
          return {
            visit,
            reference,
            location,
            checkInLabel: checkedInAt
              ? formatLagosStamp(checkedInAt.toISOString())
              : "Not recorded",
            duration: checkedInAt ? onsiteDurationLabel(checkedInAt, new Date()) : "—",
          };
        }),
      );
      setResults(presented);
      if (presented.length === 0) {
        setFormError("No checked-in visitors matched. Try different details or scan the QR code.");
      }
    } catch (error) {
      setResults([]);
      setFormError(error instanceof ApiError ? error.message : "Search failed.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <main className="kiosk-find">
      <KioskProgress steps={CHECKOUT_FIND_STEPS} states={checkoutSteps(0)} />
      <div className="kiosk-title">
        <h1>Find checked-in visitor</h1>
        <p>Search only visitors who are currently on site.</p>
      </div>
      <form className="kiosk-find-form" onSubmit={(event) => void handleSearch(event)}>
        <label>
          Request reference
          <input
            value={fields.reference}
            onChange={(event) => setFields((current) => ({ ...current, reference: event.target.value }))}
            autoComplete="off"
          />
        </label>
        <label>
          Full name
          <input
            value={fields.name}
            onChange={(event) => setFields((current) => ({ ...current, name: event.target.value }))}
            autoComplete="name"
          />
        </label>
        <label>
          Email
          <input
            type="email"
            value={fields.email}
            onChange={(event) => setFields((current) => ({ ...current, email: event.target.value }))}
            autoComplete="email"
          />
        </label>
        <label>
          Phone
          <input
            value={fields.phone}
            onChange={(event) => setFields((current) => ({ ...current, phone: event.target.value }))}
            autoComplete="tel"
          />
        </label>
        {formError ? (
          <p className="kiosk-find-error" role="alert">
            {formError}
          </p>
        ) : null}
        <div className="kiosk-buttons">
          <button type="button" className="kiosk-btn" onClick={onBack}>
            Back
          </button>
          <button type="submit" className="kiosk-btn primary" disabled={searching}>
            {searching ? "Searching…" : "Search"}
          </button>
        </div>
      </form>
      {results.length > 0 ? (
        <div className="kiosk-find-results">
          {selectError ? (
            <p className="kiosk-find-error" role="alert">
              {selectError}
            </p>
          ) : null}
          {results.map((row) => (
            <button
              key={row.visit.id}
              type="button"
              className="kiosk-find-result"
              onClick={() => {
                void onSelect(row.visit).catch((error) => {
                  setSelectError(error instanceof Error ? error.message : "Could not open visit.");
                });
              }}
            >
              <div>
                <strong>{visitorName(row.visit)}</strong>
                <span>
                  {row.reference} · {row.location} · In since {row.checkInLabel} · {row.duration}
                </span>
              </div>
              <RackCentreStatusBadge label="Checked in" tone="success" />
            </button>
          ))}
        </div>
      ) : null}
    </main>
  );
}
