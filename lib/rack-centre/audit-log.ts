import { formatDisplayDateTime } from "@/lib/datetime/display";

export const AUDIT_LOG_LIMIT = 2000;
export const AUDIT_PAGE_SIZE = 25;

export type AuditCategory =
  | "invitation"
  | "visitor"
  | "identity"
  | "hse"
  | "arrival"
  | "approval"
  | "integration";

export type AuditTone = "positive" | "warning" | "danger" | "";

export interface AuditEventDefinition {
  label: string;
  category: AuditCategory;
  status: string;
}

export const AUDIT_EVENTS: Record<string, AuditEventDefinition> = {
  INVITATION_SENT: { label: "Invitation sent", category: "invitation", status: "Sent" },
  INVITATION_RESENT: { label: "Invitation resent", category: "invitation", status: "Sent" },
  VISITOR_ADDED: { label: "Visitor added", category: "visitor", status: "Added" },
  RETURNING_VISITOR_RECOGNISED: {
    label: "Returning visitor recognised",
    category: "visitor",
    status: "Recognised",
  },
  PRECHECKIN_COMPLETED: {
    label: "Pre-check-in completed",
    category: "visitor",
    status: "Completed",
  },
  IDENTITY_VERIFIED: { label: "Identity verified", category: "identity", status: "Verified" },
  IDENTITY_REUSED: { label: "Identity reused", category: "identity", status: "Reused" },
  IDENTITY_REVERIFICATION_REQUIRED: {
    label: "Identity reverification required",
    category: "identity",
    status: "Review",
  },
  IDENTITY_FAILED: { label: "Identity check failed", category: "identity", status: "Failed" },
  IDENTITY_PENDING: { label: "Identity check pending", category: "identity", status: "Pending" },
  IDENTITY_REVIEW: { label: "Identity manual review", category: "identity", status: "Review" },
  HSE_COMPLETED: { label: "HSE completed", category: "hse", status: "Completed" },
  HSE_REUSED: { label: "HSE reused", category: "hse", status: "Reused" },
  HSE_STARTED: { label: "HSE started", category: "hse", status: "In progress" },
  HSE_EXPIRED: { label: "HSE expired", category: "hse", status: "Expired" },
  HSE_OVERRIDE: { label: "HSE override", category: "hse", status: "Override" },
  CHECK_IN: { label: "Check-in", category: "arrival", status: "Checked in" },
  CHECK_OUT: { label: "Check-out", category: "arrival", status: "Checked out" },
  FORCE_CHECK_IN: { label: "Forced check-in", category: "arrival", status: "Forced" },
  FORCE_CHECK_OUT: { label: "Forced check-out", category: "arrival", status: "Forced" },
  ARRIVAL_TOO_EARLY: { label: "Arrival too early", category: "arrival", status: "Blocked" },
  ACCESS_WINDOW_EXPIRED: { label: "Access window expired", category: "arrival", status: "Expired" },
  QR_CHECK_FAILED: { label: "QR check failed", category: "arrival", status: "Failed" },
  QR_VERIFIED: { label: "QR verified", category: "arrival", status: "Verified" },
  APPROVAL_GRANTED: { label: "Approval granted", category: "approval", status: "Approved" },
  APPROVAL_REJECTED: { label: "Approval rejected", category: "approval", status: "Rejected" },
  ODOO_OUTBOUND_QUEUED: {
    label: "Odoo outbound queued",
    category: "integration",
    status: "Queued",
  },
  ODOO_OUTBOUND_SUCCEEDED: {
    label: "Odoo outbound succeeded",
    category: "integration",
    status: "Succeeded",
  },
  ODOO_OUTBOUND_FAILED: {
    label: "Odoo outbound failed",
    category: "integration",
    status: "Failed",
  },
  BIOSTAR_HEALTH_SUCCEEDED: {
    label: "BioStar connection succeeded",
    category: "integration",
    status: "Succeeded",
  },
  BIOSTAR_HEALTH_FAILED: {
    label: "BioStar connection failed",
    category: "integration",
    status: "Failed",
  },
  BIOSTAR_USER_UPSERTED: {
    label: "BioStar user upserted",
    category: "integration",
    status: "Succeeded",
  },
  BIOSTAR_USER_SYNC_FAILED: {
    label: "BioStar user sync failed",
    category: "integration",
    status: "Failed",
  },
  BIOSTAR_CARD_ASSIGNED: {
    label: "BioStar card assigned",
    category: "integration",
    status: "Succeeded",
  },
  BIOSTAR_ACCESS_UPDATED: {
    label: "BioStar access updated",
    category: "integration",
    status: "Succeeded",
  },
  BIOSTAR_CREDENTIAL_REVOKED: {
    label: "BioStar credential revoked",
    category: "integration",
    status: "Succeeded",
  },
  BIOSTAR_PROVISIONING_FAILED: {
    label: "BioStar provisioning failed",
    category: "integration",
    status: "Failed",
  },
  BIOSTAR_FINGERPRINT_ENROLLED: {
    label: "BioStar fingerprint enrolled",
    category: "integration",
    status: "Succeeded",
  },
  BIOSTAR_FINGERPRINT_ENROLL_FAILED: {
    label: "BioStar fingerprint enrollment failed",
    category: "integration",
    status: "Failed",
  },
  FINGERPRINT_CAPTURE_COMPLETED: {
    label: "Fingerprint capture completed",
    category: "visitor",
    status: "Succeeded",
  },
  FINGERPRINT_CAPTURE_FAILED: {
    label: "Fingerprint capture failed",
    category: "visitor",
    status: "Failed",
  },
  BIOSTAR_VISITOR_SYNCHRONIZED: {
    label: "BioStar visitor synchronized",
    category: "integration",
    status: "Succeeded",
  },
  VISITOR_NOTE: { label: "Visitor note", category: "visitor", status: "Recorded" },
  VISITOR_TAGS_UPDATED: { label: "Visitor tags updated", category: "visitor", status: "Updated" },
  DUPLICATE_REVIEWED: { label: "Duplicate reviewed", category: "visitor", status: "Reviewed" },
};

const STORED_ACTION: Record<string, string> = {
  INVITATION_SENT: "INVITATION_SENT",
  INVITATION_RESENT: "INVITATION_RESENT",
  VISITOR_ADDED: "VISITOR_ADDED",
  RETURNING_VISITOR_RECOGNISED: "RETURNING_VISITOR_RECOGNISED",
  PRECHECKIN_COMPLETED: "PRECHECKIN_COMPLETED",
  IDENTITY_VERIFICATION_VERIFIED: "IDENTITY_VERIFIED",
  IDENTITY_VERIFICATION_FAILED: "IDENTITY_FAILED",
  IDENTITY_VERIFICATION_PENDING: "IDENTITY_PENDING",
  IDENTITY_VERIFICATION_REVIEW: "IDENTITY_REVIEW",
  IDENTITY_REUSED: "IDENTITY_REUSED",
  IDENTITY_REVERIFICATION_REQUIRED: "IDENTITY_REVERIFICATION_REQUIRED",
  HSE_COMPLETED: "HSE_COMPLETED",
  HSE_REUSED: "HSE_REUSED",
  HSE_STARTED: "HSE_STARTED",
  HSE_EXPIRED: "HSE_EXPIRED",
  HSE_OVERRIDE: "HSE_OVERRIDE",
  "visit.checked_in.manual": "CHECK_IN",
  "visit.checked_in.qr": "CHECK_IN",
  "check_in.manual": "CHECK_IN",
  "qr.check_in.success": "CHECK_IN",
  "visit.checked_out.manual": "CHECK_OUT",
  "visit.checked_out.qr": "CHECK_OUT",
  "qr.check_out.success": "CHECK_OUT",
  FORCE_CHECKIN: "FORCE_CHECK_IN",
  FORCE_CHECKOUT: "FORCE_CHECK_OUT",
  "access_window.early_arrival": "ARRIVAL_TOO_EARLY",
  "access_window.expired": "ACCESS_WINDOW_EXPIRED",
  "qr.check_in.failed": "QR_CHECK_FAILED",
  "qr.check_out.failed": "QR_CHECK_FAILED",
  "qr.verify.failed": "QR_CHECK_FAILED",
  "qr.verify.success": "QR_VERIFIED",
  APPROVED_VISIT: "APPROVAL_GRANTED",
  REJECTED_VISIT: "APPROVAL_REJECTED",
  ODOO_OUTBOUND_QUEUED: "ODOO_OUTBOUND_QUEUED",
  ODOO_OUTBOUND_SUCCEEDED: "ODOO_OUTBOUND_SUCCEEDED",
  ODOO_OUTBOUND_FAILED: "ODOO_OUTBOUND_FAILED",
  BIOSTAR_HEALTH_SUCCEEDED: "BIOSTAR_HEALTH_SUCCEEDED",
  BIOSTAR_HEALTH_FAILED: "BIOSTAR_HEALTH_FAILED",
  BIOSTAR_USER_UPSERTED: "BIOSTAR_USER_UPSERTED",
  BIOSTAR_USER_SYNC_FAILED: "BIOSTAR_USER_SYNC_FAILED",
  BIOSTAR_CARD_ASSIGNED: "BIOSTAR_CARD_ASSIGNED",
  BIOSTAR_ACCESS_UPDATED: "BIOSTAR_ACCESS_UPDATED",
  BIOSTAR_CREDENTIAL_REVOKED: "BIOSTAR_CREDENTIAL_REVOKED",
  BIOSTAR_PROVISIONING_FAILED: "BIOSTAR_PROVISIONING_FAILED",
  BIOSTAR_FINGERPRINT_ENROLLED: "BIOSTAR_FINGERPRINT_ENROLLED",
  BIOSTAR_FINGERPRINT_ENROLL_FAILED: "BIOSTAR_FINGERPRINT_ENROLL_FAILED",
  FINGERPRINT_CAPTURE_COMPLETED: "FINGERPRINT_CAPTURE_COMPLETED",
  FINGERPRINT_CAPTURE_FAILED: "FINGERPRINT_CAPTURE_FAILED",
  BIOSTAR_VISITOR_SYNCHRONIZED: "BIOSTAR_VISITOR_SYNCHRONIZED",
  NOTE_CREATED: "VISITOR_NOTE",
  NOTE_UPDATED: "VISITOR_NOTE",
  NOTE_DELETED: "VISITOR_NOTE",
  VISITOR_TAGS_UPDATED: "VISITOR_TAGS_UPDATED",
  DUPLICATE_REVIEWED: "DUPLICATE_REVIEWED",
};

export const OPERATIONAL_AUDIT_ACTIONS = Object.keys(STORED_ACTION);

const CATEGORY_LABEL: Record<AuditCategory, string> = {
  invitation: "Invitation",
  visitor: "Visitor",
  identity: "Identity",
  hse: "HSE",
  arrival: "Arrival and departure",
  approval: "Approval",
  integration: "Integration",
};

/** Figma Audit Logs "Module" column — product surface, not internal category id. */
export function auditModuleLabel(category: AuditCategory, event: string): string {
  if (event.startsWith("BIOSTAR") || event.startsWith("FINGERPRINT")) {
    return "BioStar 2";
  }
  if (event.startsWith("ODOO")) {
    return "Odoo";
  }
  switch (category) {
    case "invitation":
    case "visitor":
    case "approval":
      return "Access Requests";
    case "arrival":
      return "Reception";
    case "identity":
      return "Verification";
    case "hse":
      return "HSE";
    case "integration":
      return "Integrations";
    default:
      return CATEGORY_LABEL[category];
  }
}

export type AuditOutcomeTone = "success" | "warning" | "danger" | "neutral";

/**
 * Map stored status/tone to Figma Outcome badge.
 * Does not invent success: only positive-tone definitions become Successful.
 */
export function auditOutcomePresentation(status: string, tone: AuditTone): {
  label: string;
  tone: AuditOutcomeTone;
} {
  const normalized = status.trim();
  if (tone === "danger" || DANGER.has(normalized)) {
    return { label: normalized === "Failed" ? "Failed" : normalized || "Failed", tone: "danger" };
  }
  if (tone === "warning" || WARNING.has(normalized)) {
    if (/pending/i.test(normalized)) {
      return { label: "Pending", tone: "warning" };
    }
    return { label: normalized || "Pending", tone: "warning" };
  }
  if (tone === "positive") {
    return { label: "Successful", tone: "success" };
  }
  return { label: normalized || "Recorded", tone: "neutral" };
}

const POSITIVE = new Set([
  "Sent",
  "Added",
  "Recognised",
  "Completed",
  "Verified",
  "Reused",
  "Checked in",
  "Approved",
  "Succeeded",
  "Recorded",
  "Updated",
  "Reviewed",
]);

const WARNING = new Set([
  "Review",
  "Pending",
  "In progress",
  "Queued",
  "Override",
  "Forced",
  "Blocked",
]);

const DANGER = new Set(["Failed", "Expired", "Rejected"]);

const HIDDEN_METADATA = new Set([
  "visitorId",
  "visitId",
  "visitorName",
  "completionId",
  "preCheckInId",
  "requestVisitorId",
  "accessRequestId",
  "tokenPrefix",
  "organizationId",
  "userId",
  "resourceId",
  "nin",
  "ninHash",
  "password",
  "passwordHash",
  "apiToken",
  "accessToken",
  "refreshToken",
  "sessionToken",
  "fingerprint",
  "fingerprintTemplate",
  "biometricTemplate",
  "rawSnapshot",
  "payload",
  "requestBody",
  "responseBody",
]);

const METADATA_LABEL: Record<string, string> = {
  reference: "Request reference",
  requestReference: "Request reference",
  toEmail: "Sent to",
  status: "Recorded status",
  reason: "Reason",
  notes: "Notes",
  method: "Method",
  mode: "Mode",
  eventType: "Outbound type",
  attemptCount: "Attempts",
  designation: "Designation",
  provider: "Provider",
  responseCode: "Response code",
  courseVersion: "Course version",
  completedAt: "Completed",
  expiresAt: "Expires",
  validUntil: "Valid until",
  errorSummary: "Outcome",
  summary: "Outcome",
  targetStatus: "Resulting status",
  reusedProfile: "Existing profile reused",
  company: "Company",
  hostName: "Host",
  siteName: "Site",
  deviceId: "Device",
  kioskId: "Kiosk",
  correlationId: "Correlation ID",
};

export interface AuditLink {
  label: string;
  href: string;
}

export interface AuditFact {
  label: string;
  value: string;
}

export interface AuditLogEntry {
  id: string;
  occurredAt: string;
  event: string;
  eventLabel: string;
  category: AuditCategory;
  categoryLabel: string;
  moduleLabel: string;
  visitorName: string | null;
  requestReference: string | null;
  actorName: string;
  details: string;
  status: string;
  tone: AuditTone;
  outcomeLabel: string;
  outcomeTone: AuditOutcomeTone;
  facts: AuditFact[];
  links: AuditLink[];
}

export interface AuditLookups {
  visitors: Map<string, string>;
  visits: Map<
    string,
    {
      visitorId: string;
      visitorName: string;
      requestReference: string | null;
      accessRequestId: string | null;
    }
  >;
  preCheckIns: Map<
    string,
    {
      visitorId: string;
      visitorName: string;
      reference: string | null;
      visitId: string | null;
      accessRequestId: string;
    }
  >;
  identities: Map<string, { visitorId: string; visitorName: string }>;
  completions: Map<
    string,
    {
      visitorId: string;
      visitorName: string;
      visitId: string | null;
      requestReference: string | null;
      accessRequestId: string | null;
    }
  >;
  outbound: Map<
    string,
    {
      reference: string | null;
      visitId: string | null;
      visitorId: string | null;
      accessRequestId: string | null;
    }
  >;
  requests: Map<string, string | null>;
  requestsByReference: Map<
    string,
    {
      id: string;
      visitors: Array<{ visitorId: string; visitorName: string; visitId: string | null }>;
    }
  >;
  requestVisitors: Map<
    string,
    {
      visitorId: string;
      visitorName: string;
      visitId: string | null;
      accessRequestId: string;
      reference: string | null;
    }
  >;
}

export function operationalEventCode(action: string): string | null {
  return STORED_ACTION[action] ?? null;
}

export function auditCategoryLabel(category: AuditCategory): string {
  return CATEGORY_LABEL[category];
}

export function auditStatusTone(status: string): AuditTone {
  if (POSITIVE.has(status)) {
    return "positive";
  }
  if (WARNING.has(status)) {
    return "warning";
  }
  if (DANGER.has(status)) {
    return "danger";
  }
  return "";
}

export function asMetadata(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function text(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return null;
}

function clip(value: string | null): string | null {
  if (!value) {
    return null;
  }
  return value.length > 180 ? `${value.slice(0, 177)}...` : value;
}

function displayTime(value: string | null): string | null {
  if (!value) {
    return null;
  }
  return formatDisplayDateTime(value) ?? value;
}

export function presentAuditEntry(input: {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
  actorName: string | null;
  lookups: AuditLookups;
}): AuditLogEntry | null {
  const event = operationalEventCode(input.action);
  if (!event) {
    return null;
  }
  const definition = AUDIT_EVENTS[event];
  const meta = input.metadata;
  const visitId = firstId(
    input.resourceType === "Visit" ? input.resourceId : null,
    text(meta.visitId),
  );
  const visit = visitId ? input.lookups.visits.get(visitId) : undefined;
  const preCheckInId = firstId(
    input.resourceType === "pre_check_in" ? input.resourceId : null,
    text(meta.preCheckInId),
  );
  const preCheckIn = preCheckInId ? input.lookups.preCheckIns.get(preCheckInId) : undefined;
  const identity =
    input.resourceType === "identity_verification"
      ? input.lookups.identities.get(input.resourceId)
      : undefined;
  const completionId = firstId(
    input.resourceType === "hse_completion" ? input.resourceId : null,
    text(meta.completionId),
  );
  const completion = completionId ? input.lookups.completions.get(completionId) : undefined;
  const outbound =
    input.resourceType === "odoo_outbound_event"
      ? input.lookups.outbound.get(input.resourceId)
      : undefined;
  const accessRequestId = firstId(
    input.resourceType === "access_request" ? input.resourceId : null,
    text(meta.accessRequestId),
    visit?.accessRequestId,
    preCheckIn?.accessRequestId,
    completion?.accessRequestId,
    outbound?.accessRequestId,
  );
  const visitorId = firstId(
    text(meta.visitorId),
    visit?.visitorId,
    preCheckIn?.visitorId,
    identity?.visitorId,
    completion?.visitorId,
    outbound?.visitorId,
  );
  const visitorName =
    text(meta.visitorName) ||
    (visitorId ? input.lookups.visitors.get(visitorId) : null) ||
    visit?.visitorName ||
    preCheckIn?.visitorName ||
    identity?.visitorName ||
    completion?.visitorName ||
    null;
  const requestReference = requestFor(event, meta, {
    visit,
    preCheckIn,
    completion,
    outbound,
    accessRequestId,
    requests: input.lookups.requests,
  });
  const fromLink = text(meta.requestVisitorId)
    ? input.lookups.requestVisitors.get(text(meta.requestVisitorId) as string)
    : undefined;
  const fromRequest = requestReference
    ? input.lookups.requestsByReference.get(requestReference)
    : undefined;
  const matchedVisitor = fromRequest
    ? fromRequest.visitors.find((item) => item.visitorId === visitorId) ||
      (fromRequest.visitors.length === 1 ? fromRequest.visitors[0] : undefined)
    : undefined;
  const resolvedName = visitorName || fromLink?.visitorName || matchedVisitor?.visitorName || null;
  const resolvedVisitId =
    visitId ||
    preCheckIn?.visitId ||
    completion?.visitId ||
    outbound?.visitId ||
    fromLink?.visitId ||
    matchedVisitor?.visitId ||
    null;
  const resolvedRequestId = accessRequestId || fromLink?.accessRequestId || fromRequest?.id || null;

  const status = definition.status;
  const tone = auditStatusTone(status);
  const outcome = auditOutcomePresentation(status, tone);
  return {
    id: input.id,
    occurredAt: input.createdAt.toISOString(),
    event,
    eventLabel: definition.label,
    category: definition.category,
    categoryLabel: CATEGORY_LABEL[definition.category],
    moduleLabel: auditModuleLabel(definition.category, event),
    visitorName: resolvedName,
    requestReference,
    actorName: actorFor(input.actorName, definition.category, event),
    details: detailsFor(event, definition.label, meta, requestReference),
    status,
    tone,
    outcomeLabel: outcome.label,
    outcomeTone: outcome.tone,
    facts: factsFor(event, meta),
    links: linksFor({
      event,
      visitorName: resolvedName,
      resolvedVisitId,
      preCheckInId,
      accessRequestId: resolvedRequestId,
      resourceType: input.resourceType,
    }),
  };
}

function firstId(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    if (value && value !== "unknown") {
      return value;
    }
  }
  return null;
}

function requestFor(
  event: string,
  meta: Record<string, unknown>,
  sources: {
    visit?: { requestReference: string | null };
    preCheckIn?: { reference: string | null };
    completion?: { requestReference: string | null };
    outbound?: { reference: string | null };
    accessRequestId: string | null;
    requests: Map<string, string | null>;
  },
): string | null {
  const explicit = text(meta.requestReference);
  if (explicit) {
    return explicit;
  }
  if (!event.startsWith("IDENTITY_")) {
    const reference = text(meta.reference);
    if (reference) {
      return reference;
    }
  }
  return (
    sources.visit?.requestReference ||
    sources.preCheckIn?.reference ||
    sources.completion?.requestReference ||
    sources.outbound?.reference ||
    (sources.accessRequestId ? sources.requests.get(sources.accessRequestId) ?? null : null) ||
    null
  );
}

function actorFor(name: string | null, category: AuditCategory, event: string): string {
  if (name?.trim()) {
    return name.trim();
  }
  if (
    category === "integration" ||
    category === "invitation" ||
    category === "approval" ||
    event === "HSE_EXPIRED" ||
    event === "VISITOR_ADDED" ||
    event === "VISITOR_NOTE" ||
    event === "VISITOR_TAGS_UPDATED" ||
    event === "DUPLICATE_REVIEWED"
  ) {
    return "System";
  }
  return "Visitor";
}

function detailsFor(
  event: string,
  label: string,
  meta: Record<string, unknown>,
  request: string | null,
): string {
  const reason = clip(text(meta.reason) || text(meta.notes) || text(meta.errorSummary));
  const requestBit = request ? ` for ${request}` : "";
  switch (event) {
    case "INVITATION_SENT":
      return `Invitation sent${requestBit}`;
    case "INVITATION_RESENT":
      return `Invitation resent${requestBit}`;
    case "VISITOR_ADDED":
      return `Visitor added to the request${requestBit}`;
    case "PRECHECKIN_COMPLETED":
      return `Pre-check-in completed${requestBit}`;
    case "IDENTITY_VERIFIED":
      return "Identity verified";
    case "IDENTITY_REUSED":
      return "A current identity verification was reused";
    case "IDENTITY_REVERIFICATION_REQUIRED":
      return "Identity must be checked again";
    case "IDENTITY_FAILED":
      return "The identity check did not succeed";
    case "HSE_COMPLETED":
      return hseDetail("Induction completed", meta, request);
    case "HSE_REUSED":
      return hseDetail("A current induction was reused", meta, request);
    case "HSE_EXPIRED":
      return "The induction is no longer valid";
    case "HSE_OVERRIDE":
      return reason ? `Induction requirement overridden. ${reason}` : "Induction requirement overridden";
    case "CHECK_IN":
      return text(meta.method) === "qr" ? "Checked in with a QR code" : "Checked in";
    case "CHECK_OUT":
      return text(meta.method) === "qr" ? "Checked out with a QR code" : "Checked out";
    case "FORCE_CHECK_IN":
      return reason ? `Reception forced check-in. ${reason}` : "Reception forced check-in";
    case "FORCE_CHECK_OUT":
      return reason ? `Reception forced check-out. ${reason}` : "Reception forced check-out";
    case "APPROVAL_GRANTED":
      return reason ? `Approval granted. ${reason}` : "Approval granted";
    case "APPROVAL_REJECTED":
      return reason ? `Approval rejected. ${reason}` : "Approval rejected";
    case "ODOO_OUTBOUND_QUEUED":
      return `Outbound event queued${requestBit}`;
    case "ODOO_OUTBOUND_SUCCEEDED":
      return `Outbound event succeeded${requestBit}`;
    case "ODOO_OUTBOUND_FAILED":
      return reason ? `Outbound event failed. ${reason}` : `Outbound event failed${requestBit}`;
    case "QR_CHECK_FAILED":
      return reason ? `QR check failed. ${reason}` : "QR check failed";
    default:
      return reason ? `${label}. ${reason}` : label;
  }
}

function hseDetail(lead: string, meta: Record<string, unknown>, request: string | null): string {
  const expires = displayTime(text(meta.expiresAt) || text(meta.validUntil));
  return [lead, request, expires ? `Expires ${expires}` : null].filter(Boolean).join(" · ");
}

function factsFor(event: string, meta: Record<string, unknown>): AuditFact[] {
  const facts: AuditFact[] = [];
  for (const [key, value] of Object.entries(meta)) {
    if (HIDDEN_METADATA.has(key)) {
      continue;
    }
    if (event.startsWith("IDENTITY_") && key === "reference") {
      const reference = text(value);
      if (reference) {
        facts.push({ label: "Verification reference", value: reference });
      }
      continue;
    }
    const raw = text(value);
    if (!raw) {
      continue;
    }
    const shown =
      key === "completedAt" || key === "expiresAt" || key === "validUntil"
        ? displayTime(raw) ?? raw
        : raw;
    facts.push({ label: METADATA_LABEL[key] ?? key, value: shown });
  }
  return facts;
}

function linksFor(input: {
  event: string;
  visitorName: string | null;
  resolvedVisitId: string | null;
  preCheckInId: string | null;
  accessRequestId: string | null;
  resourceType: string;
}): AuditLink[] {
  const links: AuditLink[] = [];
  const visitorHref = input.visitorName
    ? `/visitors?q=${encodeURIComponent(input.visitorName)}`
    : null;
  if (input.resolvedVisitId) {
    links.push({ label: "Visit", href: `/visits?visit=${input.resolvedVisitId}` });
  }
  if (input.preCheckInId && input.resolvedVisitId) {
    links.push({ label: "Pre-Check-In", href: `/visits?visit=${input.resolvedVisitId}` });
  }
  if (
    visitorHref &&
    (input.event.startsWith("IDENTITY_") || input.resourceType === "identity_verification")
  ) {
    links.push({ label: "Identity verification", href: visitorHref });
  }
  if (input.event.startsWith("HSE_") && input.visitorName) {
    links.push({
      label: "HSE completion",
      href: `/hse?visitor=${encodeURIComponent(input.visitorName)}`,
    });
  }
  if (input.resourceType === "odoo_outbound_event" || input.event.startsWith("ODOO_")) {
    links.push({ label: "Outbound Odoo event", href: "/integrations" });
  }
  if (input.accessRequestId) {
    links.push({
      label: "Access request",
      href: `/access-requests/${input.accessRequestId}`,
    });
  }
  if (visitorHref) {
    links.push({ label: "Visitor profile", href: visitorHref });
  }
  return links;
}

export function auditEntryMatches(
  entry: Pick<
    AuditLogEntry,
    | "event"
    | "visitorName"
    | "requestReference"
    | "actorName"
    | "eventLabel"
    | "status"
    | "moduleLabel"
    | "outcomeLabel"
    | "category"
  >,
  filters: {
    event?: string;
    visitor?: string;
    request?: string;
    actor?: string;
    status?: string;
    module?: string;
    q?: string;
  },
): boolean {
  if (filters.event && entry.event !== filters.event) {
    return false;
  }
  if (filters.status && entry.status !== filters.status && entry.outcomeLabel !== filters.status) {
    return false;
  }
  if (filters.module && entry.moduleLabel !== filters.module && entry.category !== filters.module) {
    return false;
  }
  if (filters.visitor && !contains(entry.visitorName, filters.visitor)) {
    return false;
  }
  if (filters.request && !contains(entry.requestReference, filters.request)) {
    return false;
  }
  if (filters.actor && !contains(entry.actorName, filters.actor)) {
    return false;
  }
  if (filters.q) {
    const haystack = [
      entry.visitorName,
      entry.requestReference,
      entry.actorName,
      entry.event,
      entry.eventLabel,
      entry.moduleLabel,
      entry.outcomeLabel,
      entry.status,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(filters.q.trim().toLowerCase())) {
      return false;
    }
  }
  return true;
}

function contains(value: string | null, query: string): boolean {
  return (value ?? "").toLowerCase().includes(query.trim().toLowerCase());
}

export function emptyAuditCopy(filters: {
  event?: string;
  visitor?: string;
  request?: string;
  actor?: string;
  status?: string;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
}): { title: string; body: string } {
  const filtered = Boolean(
    filters.event ||
      filters.visitor ||
      filters.request ||
      filters.actor ||
      filters.status ||
      filters.q ||
      filters.dateFrom ||
      filters.dateTo,
  );
  const category = filters.event ? AUDIT_EVENTS[filters.event]?.category : undefined;
  if (category === "identity") {
    return {
      title: "No identity events were recorded during this period.",
      body: "Identity checks, reuse, and reverification appear here when they are recorded.",
    };
  }
  if (category === "hse") {
    return {
      title: "No HSE events were recorded during this period.",
      body: "Induction completion, reuse, and expiry appear here when they are recorded.",
    };
  }
  if (category === "visitor") {
    return {
      title: "No visitor events were recorded during this period.",
      body: "Added visitors and completed pre-check-ins appear here when they are recorded.",
    };
  }
  if (filtered) {
    return {
      title: "No audit activity matches the selected filters.",
      body: "Clear a filter or widen the date range to see more of the operational record.",
    };
  }
  return {
    title: "No operational activity has been recorded yet.",
    body: "Invitations, identity checks, inductions, arrivals, approvals, and Odoo events appear here.",
  };
}

export function lagosDayBounds(now = new Date()): { start: Date; end: Date } {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const start = new Date(`${day}T00:00:00+01:00`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}
