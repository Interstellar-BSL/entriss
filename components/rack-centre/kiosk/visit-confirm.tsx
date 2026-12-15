"use client";

import { useEffect, useRef, useState } from "react";

import { FingerprintCaptureSyncStep } from "@/components/rack-centre/kiosk/fingerprint-capture-sync-step";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import {
  CheckInSuccess,
  FIND_STEPS,
  KioskProgress,
  KStatus,
  SCAN_STEPS,
} from "@/components/rack-centre/kiosk/journey-shell";
import { ApiError } from "@/lib/api/client";
import { getOrganizationSettings } from "@/lib/api/settings";
import { getRackCentreVisitDetail } from "@/lib/api/visits";
import {
  getRackCentreVisitorProfile,
  type RackCentreVisitorProfile,
} from "@/lib/api/visitors";
import { ensureHidFingerprintSdkLoaded } from "@/lib/devices/fingerprint/browser/hid-fingerprint-client";
import { formatAccessClock } from "@/lib/rack-centre/access-window";
import { runKioskCheckIn } from "@/lib/kiosk/kiosk-check-in-workflow";
import { recordKioskTiming } from "@/lib/api/operational-reports";
import {
  endKioskTiming,
  newKioskTimingSessionId,
  startKioskTiming,
} from "@/lib/kiosk/kiosk-timing";
import {
  resolveKioskBlocker,
  statusClassForTone,
} from "@/lib/kiosk/kiosk-blocker-messages";
import { presentBiometricJourneyStatus } from "@/lib/rack-centre/precheckin-photo-capture";
import { storedImageUrl } from "@/lib/rack-centre/stored-image";
import {
  accessWindowSummary,
  deviceDeclarationLabel,
  kioskJourneyStates,
  type KioskJourneyPhase,
} from "@/lib/rack-centre/kiosk-find-visit";
import {
  confirmProcessingDecision,
  confirmProcessingNotice,
  type ReceptionHse,
  type ReceptionIdentity,
} from "@/lib/rack-centre/reception-queue";
import { formatLagosStamp } from "@/lib/rack-centre/request-window-status";
import type { VisitWithRelations } from "@/lib/services/internal/visit-include";

type Requirements = {
  earlyMinutes: number;
  lateMinutes: number;
  identityRequired: boolean;
  hseRequired: boolean;
};

export type ConfirmVisitContext = {
  visit: VisitWithRelations;
  reference: string;
  location: string;
  destination: string;
  windowEnd: Date | null;
};

type SuccessDetails = {
  firstName: string;
  checkInTime: string;
  accessUntil: string;
  destination: string;
};

type OutstandingItem = {
  id: string;
  label: string;
  action: string;
};

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function asIdentity(status: string): ReceptionIdentity {
  if (
    status === "Pending" ||
    status === "Verified" ||
    status === "Failed" ||
    status === "Manual review"
  ) {
    return status;
  }
  return "Not started";
}

function asHse(status: string): ReceptionHse {
  if (
    status === "Pending" ||
    status === "Valid" ||
    status === "Expiring soon" ||
    status === "Expired"
  ) {
    return status;
  }
  return "Not started";
}

export async function loadConfirmVisitContext(visit: VisitWithRelations): Promise<ConfirmVisitContext> {
  const detail = await getRackCentreVisitDetail(visit.id);
  const destination =
    detail.areas.length > 0 ? detail.areas.join(" · ") : detail.visit.location || "Destination not recorded";
  return {
    visit,
    reference: detail.request.reference,
    location: detail.visit.location,
    destination,
    windowEnd: visit.windowEnd ? new Date(visit.windowEnd) : null,
  };
}

export function RackCentreVisitConfirm({
  selected,
  journey,
  onReject,
  onBack,
}: {
  selected: ConfirmVisitContext;
  journey: "scan" | "find";
  onReject: () => void;
  onBack: () => void;
}) {
  const steps = journey === "scan" ? SCAN_STEPS : FIND_STEPS;
  const [phase, setPhase] = useState<"confirm" | "fingerprint" | "checkin" | "success">("confirm");
  const [profile, setProfile] = useState<RackCentreVisitorProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [requirements, setRequirements] = useState<Requirements | null | "error">(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [blockedStep, setBlockedStep] = useState<"validate" | "compliance" | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [success, setSuccess] = useState<SuccessDetails | null>(null);
  const [captureSyncMessage, setCaptureSyncMessage] = useState<string | null>(null);
  const [biostarUserId, setBiostarUserId] = useState<string | null>(null);
  const timingSessionRef = useRef(newKioskTimingSessionId());
  const checkInStartedRef = useRef(false);

  useEffect(() => {
    startKioskTiming(timingSessionRef.current, "qr_to_confirm");
    endKioskTiming(timingSessionRef.current, "qr_to_confirm");
    startKioskTiming(timingSessionRef.current, "qr_to_checkin_total");
    void ensureHidFingerprintSdkLoaded().catch(() => {
      // Warm-up is best-effort; fingerprint step surfaces reader errors.
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getOrganizationSettings()
      .then((result) => {
        if (cancelled) {
          return;
        }
        setRequirements({
          earlyMinutes: result.config.checkIn.earlyArrivalGraceMinutes,
          lateMinutes: result.config.checkIn.lateArrivalGraceMinutes,
          identityRequired: result.config.checkIn.identityVerificationRequired,
          hseRequired: result.config.checkIn.hseRequired,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setRequirements("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingProfile(true);
    setNotice(null);
    void getRackCentreVisitorProfile(selected.visit.visitor.id)
      .then((next) => {
        if (!cancelled) {
          setProfile(next);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setNotice(error instanceof ApiError ? error.message : "The visit details could not be loaded.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingProfile(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selected.visit.visitor.id]);

  const grace =
    requirements && requirements !== "error"
      ? { earlyMinutes: requirements.earlyMinutes, lateMinutes: requirements.lateMinutes }
      : { earlyMinutes: 0, lateMinutes: 0 };
  const window = accessWindowSummary(selected.visit, new Date(), grace);
  const identity = profile ? asIdentity(profile.verification.status) : "Not started";
  const hse = profile ? asHse(profile.hse.status) : "Not started";
  const devices = profile
    ? deviceDeclarationLabel({
        summary: profile.devices.value,
        visitId: selected.visit.id,
        items: profile.devices.items,
      })
    : "Not recorded";
  const name = `${selected.visit.visitor.firstName} ${selected.visit.visitor.lastName}`.trim();
  const company = selected.visit.visitor.company?.trim() || "Company not specified";
  const photoUrl =
    storedImageUrl(profile?.visitor.photoUrl) ??
    storedImageUrl(selected.visit.visitor.photoUrl);
  const photoStatus = photoUrl ? "On file" : "Missing";
  const biometric = presentBiometricJourneyStatus({
    captureSucceeded: Boolean(captureSyncMessage),
    enrollmentConfirmed: false,
    verificationSucceeded: false,
    enrollmentServiceAvailable: false,
    matchingServiceAvailable: false,
  });

  const outstanding: OutstandingItem[] = [];
  if (!photoUrl) {
    outstanding.push({
      id: "photo",
      label: "Visitor photo required",
      action: "Capture or upload a visitor photograph at reception / assisted check-in.",
    });
  }
  if (requirements && requirements !== "error") {
    if (requirements.identityRequired && identity !== "Verified") {
      outstanding.push({
        id: "identity",
        label: "Identity verification incomplete",
        action: "Complete Prembly identity verification before check-in.",
      });
    }
    if (requirements.hseRequired && hse !== "Valid" && hse !== "Expiring soon") {
      outstanding.push({
        id: "hse",
        label: hse === "Expired" ? "HSE induction expired" : "HSE induction incomplete",
        action: "Complete or renew the site safety induction.",
      });
    }
  }
  const advisory: OutstandingItem[] = [];
  if (devices === "Not recorded") {
    advisory.push({
      id: "devices",
      label: "Device declaration not recorded",
      action: "Review the visitor device declaration with security if required by site policy.",
    });
  }
  const blockingOutstanding = outstanding;
  const visibleOutstanding = [...outstanding, ...advisory];

  function journeyPhase(): KioskJourneyPhase {
    if (phase === "success") {
      return "success";
    }
    if (phase === "fingerprint") {
      return "fingerprint";
    }
    if (phase === "checkin") {
      return "checkin";
    }
    if (blockedStep === "compliance") {
      return "compliance";
    }
    if (blockedStep === "validate") {
      return "validate";
    }
    return "confirm";
  }

  function validateEligibility(): boolean {
    if (!profile || requirements === "error" || !requirements) {
      setNotice("Visit requirements could not be loaded. Please see the reception officer.");
      return false;
    }

    if (!photoUrl) {
      setBlockedStep("compliance");
      const blocker = resolveKioskBlocker("PHOTO_REQUIRED");
      setNotice(`${blocker.title}: ${blocker.message}`);
      return false;
    }

    const identityLabel = asIdentity(profile.verification.status);
    const hseLabel = asHse(profile.hse.status);
    const facts = {
      status: selected.visit.status,
      checkedInAt: selected.visit.checkedInAt ? new Date(selected.visit.checkedInAt) : null,
      checkedOutAt: selected.visit.checkedOutAt ? new Date(selected.visit.checkedOutAt) : null,
      windowStart: selected.visit.windowStart ? new Date(selected.visit.windowStart) : null,
      windowEnd: selected.visit.windowEnd ? new Date(selected.visit.windowEnd) : null,
      scheduledAt: selected.visit.scheduledAt ? new Date(selected.visit.scheduledAt) : null,
      identity: identityLabel,
      hse: hseLabel,
      identityRequired: requirements.identityRequired,
      hseRequired: requirements.hseRequired,
      hseAllowsCheckIn: !requirements.hseRequired || hseLabel === "Valid" || hseLabel === "Expiring soon",
      windowDecision: window.allowed ? null : { allowed: false, message: window.message },
    };
    const decision = confirmProcessingDecision(facts);
    if (!decision.allowed) {
      const identityBlocked =
        identityLabel === "Failed" ||
        identityLabel === "Manual review" ||
        (requirements.identityRequired && identityLabel !== "Verified");
      const hseBlocked = (requirements.hseRequired && !facts.hseAllowsCheckIn) || hseLabel === "Expired";
      setBlockedStep(!window.allowed || selected.visit.status !== "APPROVED" ? "validate" : identityBlocked || hseBlocked ? "compliance" : "validate");
      const noticeText = confirmProcessingNotice(facts) ?? decision.reason;
      if (!window.allowed) {
        const blocker = resolveKioskBlocker(
          window.message.toLowerCase().includes("expir")
            ? "ACCESS_WINDOW_EXPIRED"
            : "ACCESS_TOO_EARLY",
          noticeText,
        );
        setNotice(`${blocker.title}: ${blocker.message}`);
      } else if (identityBlocked) {
        const blocker = resolveKioskBlocker("IDENTITY_REQUIRED", noticeText);
        setNotice(`${blocker.title}: ${blocker.message}`);
      } else if (hseBlocked) {
        const blocker = resolveKioskBlocker("HSE_REQUIRED", noticeText);
        setNotice(`${blocker.title}: ${blocker.message}`);
      } else {
        setNotice(noticeText);
      }
      return false;
    }
    setBlockedStep(null);
    setNotice(null);
    return true;
  }

  function continueToFingerprint() {
    if (!validateEligibility()) {
      return;
    }
    startKioskTiming(timingSessionRef.current, "confirm_to_fingerprint_start");
    endKioskTiming(timingSessionRef.current, "confirm_to_fingerprint_start");
    startKioskTiming(timingSessionRef.current, "fingerprint_start_to_capture");
    setPhase("fingerprint");
  }

  async function confirmAndCheckIn() {
    if (checkingIn || checkInStartedRef.current) {
      return;
    }
    if (!validateEligibility()) {
      return;
    }
    if (!captureSyncMessage) {
      setPhase("fingerprint");
      setNotice("Complete fingerprint capture and BioStar visitor sync before check-in.");
      return;
    }

    checkInStartedRef.current = true;
    setCheckingIn(true);
    setNotice(null);
    setBlockedStep(null);
    setPhase("checkin");
    startKioskTiming(timingSessionRef.current, "biostar_to_checkin");
    try {
      const outcome = await runKioskCheckIn({
        visitId: selected.visit.id,
        visitorId: selected.visit.visitor.id,
        photoUrl,
        photo: photoUrl,
        source: "kiosk",
      });
      endKioskTiming(timingSessionRef.current, "biostar_to_checkin", {
        outcome: outcome.kind,
      });
      const totalMark = endKioskTiming(timingSessionRef.current, "qr_to_checkin_total", {
        outcome: outcome.kind,
      });
      if (outcome.kind === "checked-in") {
        if (totalMark) {
          void recordKioskTiming({
            visitId: selected.visit.id,
            durationMs: totalMark.durationMs,
            stage: "qr_to_checkin_total",
            preCheckInCompleted: Boolean(
              profile?.activity?.some((row) => /pre-check/i.test(row.label)),
            ),
            returning: (profile?.visits?.length ?? 0) > 1,
            sessionId: timingSessionRef.current,
          }).catch(() => {
            // Measurement persistence must not block the visitor journey.
          });
        }
        const stamped = outcome.visit.checkedInAt
          ? formatAccessClock(new Date(outcome.visit.checkedInAt))
          : formatLagosStamp(new Date().toISOString());
        const accessUntil = selected.windowEnd
          ? formatAccessClock(selected.windowEnd)
          : window.value.replace(/^Valid until /, "") || "Not recorded";
        setSuccess({
          firstName: selected.visit.visitor.firstName,
          checkInTime: stamped,
          accessUntil,
          destination: selected.destination,
        });
        setPhase("success");
        return;
      }
      checkInStartedRef.current = false;
      if (outcome.kind === "approval-required" || outcome.kind === "pending") {
        setNotice("Check-in is waiting for approval. Please see the reception officer.");
        setBlockedStep("validate");
        setPhase("confirm");
        return;
      }
      const blocker = resolveKioskBlocker(outcome.code, outcome.message);
      setNotice(`${blocker.title}: ${blocker.message}`);
      setBlockedStep(
        outcome.code === "IDENTITY_REQUIRED" ||
          outcome.code === "HSE_REQUIRED" ||
          outcome.code === "PHOTO_REQUIRED" ||
          outcome.code === "DOCUMENTS_REQUIRED"
          ? "compliance"
          : "validate",
      );
      setPhase("confirm");
    } finally {
      setCheckingIn(false);
    }
  }

  function finishAndClear() {
    setProfile(null);
    setCaptureSyncMessage(null);
    setBiostarUserId(null);
    setSuccess(null);
    setNotice(null);
    onBack();
  }

  async function confirmAndCheckInAfterCapture(
    message: string,
    nextBiostarUserId: string | null,
  ) {
    if (checkingIn || checkInStartedRef.current) {
      return;
    }
    if (!photoUrl) {
      setPhase("confirm");
      const blocker = resolveKioskBlocker("PHOTO_REQUIRED");
      setNotice(`${blocker.title}: ${blocker.message}`);
      return;
    }
    if (!profile || requirements === "error" || !requirements) {
      setPhase("confirm");
      setNotice("Visit requirements could not be loaded. Please see the reception officer.");
      return;
    }

    checkInStartedRef.current = true;
    setCheckingIn(true);
    setNotice(null);
    setBlockedStep(null);
    setCaptureSyncMessage(message);
    setBiostarUserId(nextBiostarUserId);
    setPhase("checkin");
    startKioskTiming(timingSessionRef.current, "biostar_to_checkin");
    try {
      const outcome = await runKioskCheckIn({
        visitId: selected.visit.id,
        visitorId: selected.visit.visitor.id,
        photoUrl,
        photo: photoUrl,
        source: "kiosk",
      });
      endKioskTiming(timingSessionRef.current, "biostar_to_checkin", {
        outcome: outcome.kind,
      });
      const totalMark = endKioskTiming(timingSessionRef.current, "qr_to_checkin_total", {
        outcome: outcome.kind,
      });
      if (outcome.kind === "checked-in") {
        if (totalMark) {
          void recordKioskTiming({
            visitId: selected.visit.id,
            durationMs: totalMark.durationMs,
            stage: "qr_to_checkin_total",
            preCheckInCompleted: Boolean(
              profile?.activity?.some((row) => /pre-check/i.test(row.label)),
            ),
            returning: (profile?.visits?.length ?? 0) > 1,
            sessionId: timingSessionRef.current,
          }).catch(() => {
            // Measurement persistence must not block the visitor journey.
          });
        }
        const stamped = outcome.visit.checkedInAt
          ? formatAccessClock(new Date(outcome.visit.checkedInAt))
          : formatLagosStamp(new Date().toISOString());
        const accessUntil = selected.windowEnd
          ? formatAccessClock(selected.windowEnd)
          : window.value.replace(/^Valid until /, "") || "Not recorded";
        setSuccess({
          firstName: selected.visit.visitor.firstName,
          checkInTime: stamped,
          accessUntil,
          destination: selected.destination,
        });
        setPhase("success");
        return;
      }
      checkInStartedRef.current = false;
      setPhase("confirm");
      if (outcome.kind === "approval-required" || outcome.kind === "pending") {
        setNotice("Check-in is waiting for approval. Please see the reception officer.");
        setBlockedStep("validate");
        return;
      }
      const blocker = resolveKioskBlocker(outcome.code, outcome.message);
      setNotice(`${blocker.title}: ${blocker.message}`);
      setBlockedStep(
        outcome.code === "PHOTO_REQUIRED" ||
          outcome.code === "DOCUMENTS_REQUIRED" ||
          outcome.code === "IDENTITY_REQUIRED" ||
          outcome.code === "HSE_REQUIRED"
          ? "compliance"
          : "validate",
      );
    } finally {
      setCheckingIn(false);
    }
  }

  if (phase === "success" && success) {
    return (
      <CheckInSuccess
        firstName={success.firstName}
        checkInTime={success.checkInTime}
        accessUntil={success.accessUntil}
        destination={success.destination}
        onFinish={finishAndClear}
      />
    );
  }

  if (phase === "fingerprint" || phase === "checkin") {
    return (
      <main className="kiosk-flow">
        <KioskProgress steps={steps} states={kioskJourneyStates(journeyPhase(), blockedStep)} />
        {phase === "checkin" && checkingIn ? (
          <div className="kiosk-confirm">
            <div className="visitor-confirm">
              <RackIcon name="check" size={48} />
              <div>
                <div className="eyebrow">Check-in</div>
                <h1>Checking you in…</h1>
                <p>Confirming access window, photo, and visit requirements.</p>
              </div>
            </div>
          </div>
        ) : (
          <FingerprintCaptureSyncStep
            visitorId={selected.visit.visitor.id}
            visitId={selected.visit.id}
            visitorFirstName={selected.visit.visitor.firstName}
            timingSessionId={timingSessionRef.current}
            onBack={() => setPhase("confirm")}
            onComplete={(result) => {
              setCaptureSyncMessage(result.message);
              setBiostarUserId(result.biostarUserId);
              void confirmAndCheckInAfterCapture(result.message, result.biostarUserId);
            }}
          />
        )}
      </main>
    );
  }

  return (
    <main className="kiosk-flow">
      <KioskProgress steps={steps} states={kioskJourneyStates(journeyPhase(), blockedStep)} />
      <div className="kiosk-confirm">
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
            <div className="eyebrow">Confirm identity</div>
            <h1>{name}</h1>
            <p>
              {company} · Request {selected.reference}
              {selected.location ? ` · ${selected.location}` : ""}
            </p>
          </div>
        </div>
        {loadingProfile ? <p className="kiosk-find-note">Loading visit requirements…</p> : null}
        <div className="kiosk-status-grid">
          <KStatus icon="calendar" label="Access window" value={window.value} />
          <KStatus icon="shield" label="Identity" value={identity} />
          <KStatus icon="check" label="HSE induction" value={hse} />
          <KStatus icon="device" label="Devices" value={devices} />
          <KStatus icon="user" label="Visitor photo" value={photoStatus} />
          <KStatus
            icon="fingerprint"
            label="Fingerprint capture"
            value={biometric.capture === "Captured" ? "Captured" : "Required"}
          />
          <KStatus
            icon="shield"
            label="Biometric enrollment"
            value={biometric.enrollment}
          />
        </div>
        {visibleOutstanding.length > 0 ? (
          <div className="fingerprint-callout" role="status">
            <RackIcon name="alert" size={42} />
            <div>
              <strong>
                {blockingOutstanding.length > 0
                  ? "Additional information required"
                  : "Review before continuing"}
              </strong>
              <span>
                {visibleOutstanding.map((item) => item.label).join(" · ")}.
                {blockingOutstanding.length > 0
                  ? " Resolve blocking items, then return to fast check-in."
                  : " Device declaration is advisory and does not block fingerprint capture."}
              </span>
              <ul style={{ margin: "0.75rem 0 0", paddingLeft: "1.2rem" }}>
                {visibleOutstanding.map((item) => (
                  <li key={item.id}>
                    {item.label} — {item.action}
                  </li>
                ))}
              </ul>
            </div>
            <span className={statusClassForTone(blockingOutstanding.length > 0 ? "warning" : "ready")}>
              <i />
              {blockingOutstanding.length > 0 ? "Pending" : "Ready"}
            </span>
          </div>
        ) : (
          <div className="fingerprint-callout">
            <RackIcon name="fingerprint" size={42} />
            <div>
              <strong>
                {captureSyncMessage
                  ? "Fingerprint captured · BioStar visitor ready"
                  : "Fingerprint capture then BioStar visitor sync"}
              </strong>
              <span>
                {captureSyncMessage ?? biometric.limitation}
                {biostarUserId ? ` BioStar user ${biostarUserId}.` : ""}
              </span>
            </div>
            <span className={statusClassForTone(captureSyncMessage ? "ready" : "warning")}>
              <i />
              {captureSyncMessage ? "Ready" : biometric.enrollment}
            </span>
          </div>
        )}
        {notice ? (
          <p className="kiosk-find-error" role="alert">
            {notice}
          </p>
        ) : null}
        {!notice && blockingOutstanding.length === 0 && window.allowed && identity === "Verified" && (hse === "Valid" || hse === "Expiring soon") ? (
          <p className="kiosk-find-note" role="status">
            <span className={statusClassForTone("ready")}>
              <i />
              {captureSyncMessage ? "Ready for check-in" : "Ready for fingerprint capture"}
            </span>
          </p>
        ) : null}
        <div className="kiosk-buttons">
          <button type="button" className="kiosk-btn" onClick={onReject}>
            This is not me
          </button>
          {captureSyncMessage ? (
            <button
              type="button"
              className="kiosk-btn primary"
              onClick={() => void confirmAndCheckIn()}
              disabled={checkingIn || loadingProfile || blockingOutstanding.length > 0}
            >
              {checkingIn ? "Checking you in…" : "Confirm & check in"}
              {checkingIn ? null : <RackIcon name="arrow" />}
            </button>
          ) : (
            <button
              type="button"
              className="kiosk-btn primary"
              onClick={continueToFingerprint}
              disabled={loadingProfile || blockingOutstanding.length > 0}
            >
              Continue to fingerprint
              <RackIcon name="arrow" />
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
