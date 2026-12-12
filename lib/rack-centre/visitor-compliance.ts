import { isExpiringSoon } from "@/lib/rack-centre/hse";

export type ComplianceBadge = {
  label: string;
  tone: "" | "success" | "warning" | "danger" | "info";
};

export function preCheckCompliance(status: string): ComplianceBadge {
  switch (status) {
    case "IN_PROGRESS":
      return { label: "In progress", tone: "warning" };
    case "COMPLETED":
      return { label: "Complete", tone: "success" };
    case "EXPIRED":
      return { label: "Expired", tone: "danger" };
    case "REVOKED":
      return { label: "Revoked", tone: "danger" };
    default:
      return { label: "Not started", tone: "" };
  }
}

export function identityCompliance(status: string): ComplianceBadge {
  switch (status) {
    case "Pending":
      return { label: "Pending", tone: "warning" };
    case "Verified":
      return { label: "Verified", tone: "success" };
    case "Failed":
      return { label: "Failed", tone: "danger" };
    case "Manual review":
      return { label: "Manual review", tone: "warning" };
    default:
      return { label: "Not started", tone: "" };
  }
}

/** Maps a stored induction to the visitor-table label. Sent mail is never "Opened". */
export function hseCompliance(input: {
  status: string | null;
  validUntil: Date | null;
  now?: Date;
}): ComplianceBadge {
  const now = input.now ?? new Date();
  if (input.status === "IN_PROGRESS") {
    return { label: "Pending", tone: "warning" };
  }
  if (input.status === "COMPLETED") {
    if (!input.validUntil || input.validUntil.getTime() < now.getTime()) {
      return { label: "Expired", tone: "danger" };
    }
    if (isExpiringSoon(input.validUntil, now)) {
      return { label: "Expiring soon", tone: "warning" };
    }
    return { label: "Valid", tone: "success" };
  }
  if (input.status === "EXPIRED") {
    return { label: "Expired", tone: "danger" };
  }
  return { label: "Not started", tone: "" };
}

export function hseBadge(label: string): ComplianceBadge {
  switch (label) {
    case "Pending":
      return { label, tone: "warning" };
    case "Valid":
      return { label, tone: "success" };
    case "Expiring soon":
      return { label, tone: "warning" };
    case "Expired":
      return { label, tone: "danger" };
    default:
      return { label: "Not started", tone: "" };
  }
}

export function checkInCompliance(input: {
  visitStatus: string | null;
  checkInStatus: string | null;
}): ComplianceBadge {
  if (input.visitStatus === "REJECTED") {
    return { label: "Blocked", tone: "danger" };
  }
  if (input.visitStatus === "CHECKED_OUT" || input.checkInStatus === "checked_out") {
    return { label: "Checked out", tone: "" };
  }
  if (input.visitStatus === "CHECKED_IN" || input.checkInStatus === "checked_in") {
    return { label: "Onsite", tone: "success" };
  }
  return { label: "Expected", tone: "" };
}

export function invitationCompliance(input: {
  invitationEmailStatus: string;
  preCheckInStatus: string;
}): ComplianceBadge {
  if (input.preCheckInStatus === "REVOKED") {
    return { label: "Revoked", tone: "danger" };
  }
  if (input.preCheckInStatus === "EXPIRED") {
    return { label: "Expired", tone: "danger" };
  }
  switch (input.invitationEmailStatus) {
    case "pending":
      return { label: "Pending", tone: "warning" };
    case "sent":
    case "delivered":
      return { label: "Sent", tone: "info" };
    case "failed":
      return { label: "Failed", tone: "danger" };
    default:
      return { label: "Not sent", tone: "" };
  }
}
