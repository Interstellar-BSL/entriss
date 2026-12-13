import { lagosDayStart } from "@/lib/rack-centre/access-window";
import { HSE_CHECK_IN_MESSAGE } from "@/lib/rack-centre/hse";
import { lagosToday } from "@/lib/rack-centre/lagos-calendar-day";
import { formatLagosStamp, formatRequestWindow } from "@/lib/rack-centre/request-window-status";

/**
 * Rack Centre reception counts use Entriss Visit rows.
 * A physical arrival is Visit.checkedInAt. The imported Odoo check-in
 * snapshot is not an arrival. There is no separate "processed" status:
 * check-in is the reception completion, and a later checkout is departure.
 */

export const RECEPTION_SYSTEMS = [
  { key: "kantech", name: "Kantech" },
  { key: "hid", name: "HID Manager" },
  { key: "biostar", name: "BioStar 2" },
] as const;

export type ReceptionSystemKey = (typeof RECEPTION_SYSTEMS)[number]["key"];

export type ReceptionIdentity = "Not started" | "Pending" | "Verified" | "Failed" | "Manual review";
export type ReceptionHse = "Not started" | "Pending" | "Valid" | "Expiring soon" | "Expired";
export type ReceptionFingerprint = "Not available" | "Not enrolled" | "Enrolled";
export type ReceptionView = "awaiting" | "expected" | "onsite";
export type ReceptionArrivalFilter = "arrived" | "expected" | "awaiting" | "onsite";

/** No BioStar, Kantech, or HID connector has been implemented or tested. */
const IMPLEMENTED_ACCESS_CONTROL: Record<ReceptionSystemKey, boolean> = {
  kantech: false,
  hid: false,
  biostar: false,
};

export interface ReceptionFacts {
  status: string;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  scheduledAt: Date | null;
  identity: ReceptionIdentity;
  hse: ReceptionHse;
  identityRequired: boolean;
  hseRequired: boolean;
  hseAllowsCheckIn: boolean;
  windowDecision: { allowed: boolean; message: string } | null;
}

export interface LagosRange {
  start: Date;
  end: Date;
}

export function lagosDayRange(now: Date): LagosRange {
  const start = lagosDayStart(now);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function visitWindow(facts: Pick<ReceptionFacts, "windowStart" | "windowEnd" | "scheduledAt">) {
  const start = facts.windowStart ?? facts.scheduledAt;
  const end = facts.windowEnd ?? start;
  if (!start || !end) {
    return null;
  }
  return { start, end };
}

export function windowOverlapsRange(
  facts: Pick<ReceptionFacts, "windowStart" | "windowEnd" | "scheduledAt">,
  range: LagosRange,
) {
  const window = visitWindow(facts);
  if (!window) {
    return false;
  }
  return window.start.getTime() < range.end.getTime() && window.end.getTime() >= range.start.getTime();
}

export function hasRecordedArrival(facts: Pick<ReceptionFacts, "checkedInAt">) {
  return Boolean(facts.checkedInAt);
}

export function arrivalDuring(facts: Pick<ReceptionFacts, "checkedInAt">, range: LagosRange) {
  if (!facts.checkedInAt) {
    return false;
  }
  const time = facts.checkedInAt.getTime();
  return time >= range.start.getTime() && time < range.end.getTime();
}

export function isOnsite(facts: Pick<ReceptionFacts, "status" | "checkedInAt" | "checkedOutAt">) {
  return facts.status === "CHECKED_IN" && Boolean(facts.checkedInAt) && !facts.checkedOutAt;
}

function closedOut(facts: Pick<ReceptionFacts, "status" | "checkedOutAt">) {
  return facts.status === "CHECKED_OUT" || Boolean(facts.checkedOutAt);
}

function excluded(facts: Pick<ReceptionFacts, "status">) {
  return facts.status === "CANCELLED" || facts.status === "REJECTED";
}

export function windowHasEnded(facts: Pick<ReceptionFacts, "windowEnd">, now: Date) {
  return Boolean(facts.windowEnd && facts.windowEnd.getTime() < now.getTime());
}

/** Failed identity, manual review, expired HSE, or an ended window while still onsite. */
export function needsReceptionReview(facts: ReceptionFacts, now: Date) {
  if (facts.identity === "Failed" || facts.identity === "Manual review" || facts.hse === "Expired") {
    return true;
  }
  return isOnsite(facts) && windowHasEnded(facts, now);
}

export function requiredWorkOutstanding(facts: ReceptionFacts) {
  if (facts.identity === "Failed" || facts.identity === "Manual review") {
    return true;
  }
  if (facts.identityRequired && facts.identity !== "Verified") {
    return true;
  }
  if (facts.hseRequired && !facts.hseAllowsCheckIn) {
    return true;
  }
  return false;
}

/**
 * Arrived, still onsite, and reception still has something to resolve.
 * Expected visitors without checkedInAt are not in this population.
 */
export function isAwaitingProcessing(facts: ReceptionFacts, now: Date) {
  if (!isOnsite(facts)) {
    return false;
  }
  return needsReceptionReview(facts, now) || requiredWorkOutstanding(facts);
}

/** Window overlaps the Lagos day. Includes visitors who have already arrived. */
export function countsAsExpected(facts: ReceptionFacts, range: LagosRange) {
  if (excluded(facts)) {
    return false;
  }
  return windowOverlapsRange(facts, range);
}

/** Not arrived, and the approved window overlaps the Lagos day. */
export function isExpectedQueue(facts: ReceptionFacts, range: LagosRange) {
  if (excluded(facts) || closedOut(facts) || hasRecordedArrival(facts) || facts.status === "CHECKED_IN") {
    return false;
  }
  return windowOverlapsRange(facts, range);
}

export function attentionRank(facts: ReceptionFacts, now: Date) {
  if (needsReceptionReview(facts, now)) {
    return 0;
  }
  if (requiredWorkOutstanding(facts) || (isOnsite(facts) && windowHasEnded(facts, now))) {
    return 1;
  }
  return 2;
}

export function arrivedAgo(at: Date, now: Date) {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 0) {
    return `Arrived ${formatLagosStamp(at.toISOString())}`;
  }
  if (minutes < 1) {
    return "Arrived just now";
  }
  if (minutes < 60) {
    return `Arrived ${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Arrived ${hours} hr ago`;
  }
  const days = Math.floor(hours / 24);
  return days === 1 ? "Arrived 1 day ago" : `Arrived ${days} days ago`;
}

export function arrivalStatusLabel(facts: ReceptionFacts, now: Date) {
  if (facts.checkedInAt && needsReceptionReview(facts, now)) {
    return { label: "Needs review", tone: "warning" };
  }
  if (facts.checkedInAt) {
    return { label: arrivedAgo(facts.checkedInAt, now), tone: "info" };
  }
  if (facts.identity === "Failed" || facts.identity === "Manual review" || facts.hse === "Expired") {
    return { label: "Needs review", tone: "warning" };
  }
  return { label: "Expected", tone: "" };
}

export function formatReceptionWindow(start: Date | null, end: Date | null, now: Date) {
  if (!start && !end) {
    return "Window not specified";
  }
  const full = formatRequestWindow(start?.toISOString() ?? null, end?.toISOString() ?? null);
  if (!start || !end || lagosToday(start) !== lagosToday(end)) {
    return full;
  }
  const clocks = full.includes("·") ? (full.split("·").pop()?.trim() ?? full) : full;
  return lagosToday(start) === lagosToday(now) ? clocks : full;
}

export function arrivedShare(arrived: number, expected: number) {
  if (expected <= 0) {
    return "No expected visitors today";
  }
  return `${Math.round((arrived / expected) * 100)}% of expected`;
}

export function onsiteDetail(locations: string[]) {
  const unique = [...new Set(locations.map((location) => location.trim()).filter(Boolean))];
  if (unique.length === 0) {
    return "None onsite";
  }
  if (unique.length === 1) {
    return unique[0];
  }
  return `Across ${unique.length} locations`;
}

export function confirmProcessingDecision(facts: ReceptionFacts) {
  const reasons: string[] = [];
  if (hasRecordedArrival(facts) || facts.status === "CHECKED_IN" || facts.status === "CHECKED_OUT") {
    if (facts.status === "CHECKED_OUT" || facts.checkedOutAt) {
      reasons.push("This visit is already checked out.");
    } else {
      reasons.push("Check-in is already recorded.");
    }
  } else if (facts.status !== "APPROVED") {
    reasons.push(statusBlock(facts.status));
  }
  if (facts.identity === "Failed" || facts.identity === "Manual review" || (facts.identityRequired && facts.identity !== "Verified")) {
    reasons.push(`Identity verification is ${facts.identity}.`);
  }
  if (facts.hseRequired && !facts.hseAllowsCheckIn) {
    reasons.push(HSE_CHECK_IN_MESSAGE);
  } else if (facts.hse === "Expired") {
    reasons.push("HSE induction is expired.");
  }
  if (facts.windowDecision && !facts.windowDecision.allowed) {
    reasons.push(facts.windowDecision.message);
  }
  return {
    allowed: reasons.length === 0,
    reason: reasons.length > 0 ? reasons.join(" ") : null,
  };
}

/** Short notice for a blocked check-in. The card keeps the status badges. */
export function confirmProcessingNotice(facts: ReceptionFacts) {
  const decision = confirmProcessingDecision(facts);
  if (decision.allowed) {
    return null;
  }
  const identityBlocked =
    facts.identity === "Failed" ||
    facts.identity === "Manual review" ||
    (facts.identityRequired && facts.identity !== "Verified");
  const hseBlocked = (facts.hseRequired && !facts.hseAllowsCheckIn) || facts.hse === "Expired";
  const messages: string[] = [];
  if (hasRecordedArrival(facts) || facts.status === "CHECKED_IN" || facts.status === "CHECKED_OUT") {
    messages.push(
      facts.status === "CHECKED_OUT" || facts.checkedOutAt
        ? "This visit is already checked out."
        : "Check-in is already recorded.",
    );
  } else if (facts.status !== "APPROVED") {
    messages.push(statusBlock(facts.status));
  }
  if (identityBlocked && hseBlocked) {
    messages.push("Identity verification and HSE induction must be completed before check-in.");
  } else if (identityBlocked) {
    messages.push("Identity verification must be completed before check-in.");
  } else if (hseBlocked) {
    messages.push("HSE induction must be completed before check-in.");
  }
  if (facts.windowDecision && !facts.windowDecision.allowed) {
    messages.push(facts.windowDecision.message);
  }
  return messages.length > 0 ? messages.join(" ") : decision.reason;
}

function statusBlock(status: string) {
  switch (status) {
    case "PENDING":
      return "This visit is pending approval.";
    case "REJECTED":
      return "This visit was rejected.";
    case "CANCELLED":
      return "This visit was cancelled.";
    default:
      return "This visit cannot be checked in.";
  }
}

export function syncLabel(at: Date | null, now: Date) {
  if (!at || Number.isNaN(at.getTime())) {
    return "Never synced";
  }
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 0) {
    return `Last sync · ${formatLagosStamp(at.toISOString())}`;
  }
  if (minutes < 1) {
    return "Last sync · just now";
  }
  if (minutes < 60) {
    return `Last sync · ${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Last sync · ${hours} hr ago`;
  }
  return `Last sync · ${formatLagosStamp(at.toISOString())}`;
}

export type IntegrationPresentation = "Connected" | "Not connected" | "Pending configuration" | "Error";

export function presentIntegration(input: {
  key: ReceptionSystemKey;
  storedStatus: "UNKNOWN" | "CONNECTED" | "DEGRADED" | "DISCONNECTED" | null;
}) {
  if (!IMPLEMENTED_ACCESS_CONTROL[input.key]) {
    if (input.storedStatus === "DISCONNECTED") {
      return { status: "Not connected" as const, tone: "warning" };
    }
    if (input.storedStatus === "DEGRADED") {
      return { status: "Error" as const, tone: "danger" };
    }
    return { status: "Pending configuration" as const, tone: "warning" };
  }
  switch (input.storedStatus) {
    case "CONNECTED":
      return { status: "Connected" as const, tone: "success" };
    case "DISCONNECTED":
      return { status: "Not connected" as const, tone: "warning" };
    case "DEGRADED":
      return { status: "Error" as const, tone: "danger" };
    default:
      return { status: "Pending configuration" as const, tone: "warning" };
  }
}

export function receptionSystemsHeadline(statuses: string[]) {
  if (statuses.length > 0 && statuses.every((status) => status === "Connected")) {
    return { label: "Systems operational", tone: "success" };
  }
  return { label: "Access control integrations pending", tone: "warning" };
}

export interface ReceptionQueueCard {
  visitId: string;
  visitorId: string;
  requestId: string | null;
  name: string;
  company: string;
  reference: string;
  photoUrl: string | null;
  location: string;
  destination: string;
  accessWindow: string;
  arrivalLabel: string;
  arrivalTone: string;
  identityLabel: ReceptionIdentity;
  identityTone: string;
  hseLabel: ReceptionHse;
  hseTone: string;
  fingerprintLabel: ReceptionFingerprint;
  fingerprintTone: string;
  /** HID capture event — not enrollment. */
  fingerprintCaptureLabel: string | null;
  fingerprintCaptureTone: string;
  /** BioStar user sync after capture — not fingerprint enrollment. */
  biostarSyncLabel: string | null;
  biostarSyncTone: string;
  biostarUserId: string | null;
  /** Always distinct from capture/sync; Enrolled only after real BioStar FP enroll. */
  fingerprintEnrollmentLabel: string;
  fingerprintEnrollmentTone: string;
  /** BioStar credential lifecycle — separate from fingerprint enrollment. */
  biostarAccessLabel: string | null;
  biostarAccessTone: string;
  confirmAllowed: boolean;
  confirmReason: string | null;
  canCheckOut: boolean;
  awaiting: boolean;
  expected: boolean;
  onsite: boolean;
  arrivedToday: boolean;
  countsAsExpected: boolean;
  attention: number;
  arrivalMs: number;
  windowStartMs: number;
}

export interface ReceptionQueueFilters {
  view: ReceptionView;
  q?: string;
  identity?: ReceptionIdentity;
  hse?: ReceptionHse;
  fingerprint?: ReceptionFingerprint;
  arrival?: ReceptionArrivalFilter;
  location?: string;
}

export function cardMatches(card: ReceptionQueueCard, filters: ReceptionQueueFilters) {
  const query = filters.q?.trim().toLowerCase();
  if (query) {
    const haystack = `${card.name} ${card.company} ${card.reference}`.toLowerCase();
    if (!haystack.includes(query)) {
      return false;
    }
  }
  if (filters.identity && card.identityLabel !== filters.identity) {
    return false;
  }
  if (filters.hse && card.hseLabel !== filters.hse) {
    return false;
  }
  if (filters.fingerprint && card.fingerprintLabel !== filters.fingerprint) {
    return false;
  }
  if (filters.location && card.location !== filters.location) {
    return false;
  }
  if (filters.arrival === "arrived" && card.arrivalMs <= 0) {
    return false;
  }
  if (filters.arrival === "expected" && card.arrivalMs > 0) {
    return false;
  }
  if (filters.arrival === "onsite" && !card.onsite) {
    return false;
  }
  if (filters.arrival === "awaiting" && !card.awaiting) {
    return false;
  }
  return true;
}

export function compareReceptionCards(view: ReceptionView, left: ReceptionQueueCard, right: ReceptionQueueCard) {
  if (view === "awaiting" && left.attention !== right.attention) {
    return left.attention - right.attention;
  }
  const leftTime = view === "expected" ? left.windowStartMs || Number.MAX_SAFE_INTEGER : left.arrivalMs || Number.MAX_SAFE_INTEGER;
  const rightTime = view === "expected" ? right.windowStartMs || Number.MAX_SAFE_INTEGER : right.arrivalMs || Number.MAX_SAFE_INTEGER;
  if (leftTime !== rightTime) {
    return leftTime - rightTime;
  }
  return left.name.localeCompare(right.name);
}

export function inReceptionView(card: ReceptionQueueCard, view: ReceptionView) {
  if (view === "awaiting") {
    return card.awaiting;
  }
  if (view === "onsite") {
    return card.onsite;
  }
  return card.expected;
}
