"use client";

import { useEffect, useState } from "react";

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
import { formatAccessClock } from "@/lib/rack-centre/access-window";
import { runKioskCheckIn } from "@/lib/kiosk/kiosk-check-in-workflow";
import {
  resolveKioskBlocker,
  statusClassForTone,
} from "@/lib/kiosk/kiosk-blocker-messages";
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
  const [phase, setPhase] = useState<"confirm" | "success">("confirm");
  const [profile, setProfile] = useState<RackCentreVisitorProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [requirements, setRequirements] = useState<Requirements | null | "error">(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [blockedStep, setBlockedStep] = useState<"validate" | "compliance" | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  const [success, setSuccess] = useState<SuccessDetails | null>(null);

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

  function journeyPhase(): KioskJourneyPhase {
    if (phase === "success") {
      return "success";
    }
    if (blockedStep === "compliance") {
      return "compliance";
    }
    if (blockedStep === "validate") {
      return "validate";
    }
    return "confirm";
  }

  async function confirmAndCheckIn() {
    if (checkingIn) {
      return;
    }
    if (!profile || requirements === "error" || !requirements) {
      setNotice("Visit requirements could not be loaded. Please see the reception officer.");
      return;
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
      return;
    }

    setCheckingIn(true);
    setNotice(null);
    setBlockedStep(null);
    try {
      const outcome = await runKioskCheckIn({
        visitId: selected.visit.id,
        visitorId: selected.visit.visitor.id,
        source: "kiosk",
      });
      if (outcome.kind === "checked-in") {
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
      if (outcome.kind === "approval-required" || outcome.kind === "pending") {
        setNotice("Check-in is waiting for approval. Please see the reception officer.");
        setBlockedStep("validate");
        return;
      }
      const blocker = resolveKioskBlocker(outcome.code, outcome.message);
      setNotice(`${blocker.title}: ${blocker.message}`);
      setBlockedStep(
        outcome.code === "IDENTITY_REQUIRED" || outcome.code === "HSE_REQUIRED"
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
        onFinish={onBack}
      />
    );
  }

  return (
    <main className="kiosk-flow">
      <KioskProgress steps={steps} states={kioskJourneyStates(journeyPhase(), blockedStep)} />
      <div className="kiosk-confirm">
        <div className="visitor-confirm">
          <span className="avatar lg">{initials(name)}</span>
          <div>
            <div className="eyebrow">Visitor found</div>
            <h1>Welcome back, {selected.visit.visitor.firstName}</h1>
            <p>
              {company} · Request {selected.reference}
            </p>
          </div>
        </div>
        {loadingProfile ? <p className="kiosk-find-note">Loading visit requirements…</p> : null}
        <div className="kiosk-status-grid">
          <KStatus icon="calendar" label="Access window" value={window.value} />
          <KStatus icon="shield" label="Identity" value={identity} />
          <KStatus icon="check" label="HSE induction" value={hse} />
          <KStatus icon="device" label="Devices" value={devices} />
        </div>
        <div className="fingerprint-callout">
          <RackIcon name="fingerprint" size={42} />
          <div>
            <strong>
              {profile?.fingerprint.value === "Enrolled"
                ? "Fingerprint enrolled"
                : profile?.fingerprint.value === "Not enrolled"
                  ? "Fingerprint enrollment required"
                  : /WBF|Lite Client|Workstation|WebSDK|driver OK|agent/i.test(
                        profile?.fingerprint.detail ?? "",
                      )
                    ? "Fingerprint runtime not ready"
                    : "Fingerprint reader unavailable"}
            </strong>
            <span>
              {profile?.fingerprint.value === "Enrolled"
                ? "Enrollment is on file for this visitor."
                : profile?.fingerprint.detail ||
                  "A reception officer will assist after you confirm. Check-in is not marked enrolled until a real capture succeeds."}
            </span>
          </div>
          <span
            className={statusClassForTone(
              profile?.fingerprint.value === "Enrolled"
                ? "ready"
                : profile?.fingerprint.value === "Not enrolled"
                  ? "warning"
                  : "warning",
            )}
          >
            <i />
            {profile?.fingerprint.value === "Enrolled"
              ? "Ready"
              : profile?.fingerprint.value === "Not enrolled"
                ? "Enrollment required"
                : /ConfigManagerErrorCode 28/i.test(profile?.fingerprint.detail ?? "")
                  ? "Driver missing"
                  : /WBF|Lite Client|Workstation|WebSDK|driver OK/i.test(
                        profile?.fingerprint.detail ?? "",
                      )
                    ? "SDK unavailable"
                    : "Reader unavailable"}
          </span>
        </div>
        {notice ? (
          <p className="kiosk-find-error" role="alert">
            {notice}
          </p>
        ) : null}
        {!notice && window.allowed && identity === "Verified" && (hse === "Valid" || hse === "Expiring soon") ? (
          <p className="kiosk-find-note" role="status">
            <span className={statusClassForTone("ready")}>
              <i />
              Ready for check-in
            </span>
          </p>
        ) : null}
        <div className="kiosk-buttons">
          <button type="button" className="kiosk-btn" onClick={onReject}>
            This is not me
          </button>
          <button
            type="button"
            className="kiosk-btn primary"
            onClick={() => void confirmAndCheckIn()}
            disabled={checkingIn || loadingProfile}
          >
            {checkingIn ? "Checking you in…" : "Confirm & check in"}
            {checkingIn ? null : <RackIcon name="arrow" />}
          </button>
        </div>
      </div>
    </main>
  );
}
