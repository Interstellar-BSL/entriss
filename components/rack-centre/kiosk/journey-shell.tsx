"use client";

import { RackIcon } from "@/components/rack-centre/shell/icon";
import type { KioskStepState } from "@/lib/rack-centre/kiosk-find-visit";

import "@/components/rack-centre/kiosk/journey.css";

export const SCAN_STEPS = ["Scan", "Confirm", "Fingerprint", "Check-In"] as const;
export const FIND_STEPS = ["Find Visit", "Confirm", "Fingerprint", "Check-In"] as const;
export const CHECKOUT_SCAN_STEPS = ["Scan", "Confirm", "Check-Out"] as const;
export const CHECKOUT_FIND_STEPS = ["Find Visitor", "Confirm", "Check-Out"] as const;

/** Exact Figma horizontal kiosk progress bar. */
export function KioskProgress({
  steps,
  states,
}: {
  steps: readonly string[];
  states: KioskStepState[];
}) {
  return (
    <div className="kiosk-progress" aria-label="Check-in progress">
      {steps.map((label, index) => {
        const state = states[index] ?? "pending";
        const className =
          state === "pending" ? undefined : state === "current" ? "active" : state === "completed" ? "done" : state;
        return (
          <div className={className} key={label}>
            <span>{state === "completed" ? <RackIcon name="check" size={14} /> : index + 1}</span>
            <strong>{label}</strong>
          </div>
        );
      })}
    </div>
  );
}

export function SecurityNote() {
  return (
    <aside className="kiosk-assist" aria-label="Contact Security">
      <span className="kiosk-assist-icon">
        <RackIcon name="help" size={22} />
      </span>
      <div>
        <strong>Need help?</strong>
        <span className="kiosk-assist-label">Contact Security</span>
        <p>Please speak to the security or reception officer at the desk for assistance.</p>
      </div>
    </aside>
  );
}

/** Figma KStatus tile with truthful value tones. */
export function KStatus({
  icon,
  label,
  value,
}: {
  icon: string;
  label: string;
  value: string;
}) {
  const tone =
    [
      "Verified",
      "Valid",
      "Enrolled",
      "Ready",
      "Captured",
      "Synchronized",
      "Not required",
      "On file",
    ].includes(value) || value.startsWith("Valid until")
      ? "ok"
      : [
            "Pending",
            "Expiring soon",
            "Not started",
            "Not recorded",
            "Next step",
            "Not enrolled",
            "Not available",
            "Enrollment unavailable",
            "Verification unavailable",
            "Not verified",
            "Capturing",
            "Synchronizing",
            "Not connected",
            "Missing",
            "Required",
          ].includes(value) ||
          value.startsWith("Opens") ||
          value.startsWith("Too early")
        ? "warning"
        : "danger";

  return (
    <div>
      <span>
        <RackIcon name={icon} />
      </span>
      <small>{label}</small>
      <strong>{value}</strong>
      <i className={tone === "ok" ? undefined : tone === "warning" ? "tone-warning" : "tone-danger"}>
        <RackIcon name={tone === "ok" ? "check" : "alert"} size={14} />
      </i>
    </div>
  );
}

export function CheckInSuccess({
  firstName,
  checkInTime,
  accessUntil,
  destination,
  onFinish,
}: {
  firstName: string;
  checkInTime: string;
  accessUntil: string;
  destination: string;
  onFinish: () => void;
}) {
  return (
    <main className="kiosk-result">
      <span className="success-orbit large">
        <RackIcon name="check" size={48} />
      </span>
      <div className="eyebrow">Check-in successful</div>
      <h1>You’re checked in, {firstName}</h1>
      <p>Please collect your visitor badge from reception before proceeding.</p>
      <div className="result-card">
        <div>
          <span>Check-in time</span>
          <strong>{checkInTime}</strong>
        </div>
        <div>
          <span>Access valid until</span>
          <strong>{accessUntil}</strong>
        </div>
        <div>
          <span>Destination</span>
          <strong>{destination}</strong>
        </div>
      </div>
      <button type="button" className="kiosk-btn primary" onClick={onFinish}>
        Process next visitor
      </button>
    </main>
  );
}

export function CheckOutSuccess({
  firstName,
  checkOutTime,
  onFinish,
}: {
  firstName: string;
  checkOutTime: string;
  onFinish: () => void;
}) {
  return (
    <main className="kiosk-result">
      <span className="success-orbit large">
        <RackIcon name="check" size={48} />
      </span>
      <div className="eyebrow">Check-out successful</div>
      <h1>You’re checked out, {firstName}</h1>
      <p>Thank you for visiting Rack Centre. Please return your visitor badge if issued.</p>
      <div className="result-card">
        <div>
          <span>Check-out time</span>
          <strong>{checkOutTime}</strong>
        </div>
      </div>
      <button type="button" className="kiosk-btn primary" onClick={onFinish}>
        Process next visitor
      </button>
    </main>
  );
}
