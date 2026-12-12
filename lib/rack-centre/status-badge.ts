/**
 * Consistent Rack Centre status badge semantics.
 * Colour is never the only signal — every status also has readable text.
 */

export type StatusBadgeTone =
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "neutral";

export interface StatusBadgeModel {
  label: string;
  tone: StatusBadgeTone;
}

function model(label: string, tone: StatusBadgeTone): StatusBadgeModel {
  return { label, tone };
}

/** Map free-form operational status text to a badge. */
export function resolveStatusBadge(raw: string | null | undefined): StatusBadgeModel {
  const value = (raw ?? "").trim();
  if (!value) {
    return model("Unknown", "neutral");
  }

  const lower = value.toLowerCase();

  if (
    lower.includes("ready") ||
    lower === "approved" ||
    lower === "verified" ||
    lower === "valid" ||
    lower === "complete" ||
    lower === "completed" ||
    lower === "active" ||
    lower === "sent" ||
    lower === "delivered"
  ) {
    return model(value, "success");
  }

  if (
    lower.includes("checked in") ||
    lower === "checked_in" ||
    lower === "onsite" ||
    lower === "arrived"
  ) {
    return model(value, "info");
  }

  if (
    lower.includes("checked out") ||
    lower === "checked_out" ||
    lower === "neutral" ||
    lower === "not started" ||
    lower === "not available" ||
    lower === "not enrolled" ||
    lower === "not assigned" ||
    lower === "not sent" ||
    lower === "not linked"
  ) {
    return model(value, "neutral");
  }

  if (
    lower.includes("expired") ||
    lower.includes("rejected") ||
    lower.includes("cancelled") ||
    lower.includes("canceled") ||
    lower.includes("failed") ||
    lower.includes("revoked") ||
    lower.includes("not eligible")
  ) {
    return model(value, "danger");
  }

  if (
    lower.includes("pending") ||
    lower.includes("progress") ||
    lower.includes("awaiting") ||
    lower.includes("required") ||
    lower.includes("review") ||
    lower.includes("verification") ||
    lower.includes("not yet") ||
    lower.includes("expiring")
  ) {
    return model(value, "warning");
  }

  return model(value, "neutral");
}

export function visitStatusBadge(status: string | null | undefined): StatusBadgeModel {
  switch ((status ?? "").toUpperCase()) {
    case "APPROVED":
      return model("Approved", "success");
    case "PENDING":
      return model("Pending", "warning");
    case "CHECKED_IN":
      return model("Checked In", "info");
    case "CHECKED_OUT":
      return model("Checked Out", "neutral");
    case "REJECTED":
      return model("Rejected", "danger");
    case "CANCELLED":
      return model("Cancelled", "danger");
    case "EXPIRED":
      return model("Expired", "danger");
    default:
      return resolveStatusBadge(status);
  }
}
