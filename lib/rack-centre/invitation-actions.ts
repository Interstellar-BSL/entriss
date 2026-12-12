import type { AccessRequestVisitorSummary } from "@/lib/services/access-request.service";

export type InvitationMenuAction = "send" | "resend" | "send-new" | "revoke";

export type InvitationSendKind = "issue" | "send-new";

type InvitationVisitor = Pick<
  AccessRequestVisitorSummary,
  "email" | "preCheckInStatus" | "invitationEmailStatus" | "visitStatus" | "checkInStatus" | "preCheckInPercent"
>;

/** A recorded arrival or departure. Another invitation must not be issued for that visit. */
export function visitAlreadyRecorded(visitor: Pick<InvitationVisitor, "visitStatus" | "checkInStatus">) {
  return (
    visitor.visitStatus === "CHECKED_IN" ||
    visitor.visitStatus === "CHECKED_OUT" ||
    visitor.checkInStatus === "checked_in" ||
    visitor.checkInStatus === "checked_out"
  );
}

export function invitationMenuActions(visitor: InvitationVisitor): InvitationMenuAction[] {
  if (visitAlreadyRecorded(visitor)) {
    return [];
  }
  if (visitor.preCheckInStatus === "EXPIRED" || visitor.preCheckInStatus === "REVOKED") {
    return ["send-new"];
  }
  if (visitor.preCheckInStatus === "IN_PROGRESS" || visitor.preCheckInStatus === "COMPLETED") {
    return ["resend", "revoke"];
  }
  return ["send"];
}

/** Header send may issue a first invitation or a new one after expiry or revocation. It does not resend a valid link. */
export function invitationSendKind(visitor: InvitationVisitor): InvitationSendKind | null {
  if (visitAlreadyRecorded(visitor) || !visitor.email?.trim()) {
    return null;
  }
  if (visitor.preCheckInStatus === "NOT_STARTED") {
    return "issue";
  }
  if (visitor.preCheckInStatus === "EXPIRED" || visitor.preCheckInStatus === "REVOKED") {
    return "send-new";
  }
  return null;
}

export function needsContactEmail(visitor: InvitationVisitor) {
  if (visitor.email?.trim() || visitAlreadyRecorded(visitor)) {
    return false;
  }
  return (
    visitor.preCheckInStatus === "NOT_STARTED" ||
    visitor.preCheckInStatus === "EXPIRED" ||
    visitor.preCheckInStatus === "REVOKED"
  );
}

export function invitationQueueLabel(visitor: InvitationVisitor) {
  if (visitAlreadyRecorded(visitor)) {
    return "Visit already recorded";
  }
  if (visitor.preCheckInStatus === "REVOKED") {
    return "Revoked";
  }
  if (visitor.preCheckInStatus === "EXPIRED") {
    return "Expired";
  }
  if (visitor.preCheckInStatus === "COMPLETED") {
    return "Completed";
  }
  if (visitor.preCheckInStatus === "IN_PROGRESS") {
    if (visitor.invitationEmailStatus === "failed") {
      return "Failed";
    }
    if (visitor.invitationEmailStatus === "pending") {
      return "Pending";
    }
    if (visitor.preCheckInPercent > 0) {
      return "In progress";
    }
    return "Already invited";
  }
  if (!visitor.email?.trim()) {
    return "Email missing";
  }
  if (visitor.invitationEmailStatus === "failed") {
    return "Failed";
  }
  if (visitor.invitationEmailStatus === "pending") {
    return "Pending";
  }
  return "Ready to send";
}
