import { getBiometricEnrollment } from "@/lib/devices/biometric-store";
import { enrollmentLabel } from "@/lib/devices/enrollment-label";
import { resolveFingerprintDeviceConfig } from "@/lib/devices/config";
import { signalsFromProbe } from "@/lib/devices/fingerprint-signals";
import { createFingerprintAdapter, isFingerprintProviderSupported } from "@/lib/devices/fingerprint/registry";
import { probeWindowsDevices } from "@/lib/devices/windows-probe";
import { prisma } from "@/lib/db/client";
import {
  readRackCentreVisitPurpose,
  readStoredAccessRequestSnapshot,
} from "@/lib/rack-centre/access-request-snapshot";
import {
  capturedVisitPhoto,
  identificationDocumentStatus,
  storedImageUrl,
  visitQrState,
} from "@/lib/rack-centre/visit-detail-presentation";
import { visitorIdentitySnapshot } from "@/lib/rack-centre/identity.service";
import { snapshotFromLogs } from "@/lib/rack-centre/invitation-message";
import { formatApprovedWindow } from "@/lib/rack-centre/request-window-status";
import { visitStatusLabel } from "@/lib/rack-centre/visit-register";
import { hseCompliance } from "@/lib/rack-centre/visitor-compliance";
import { formatProfileDate, formatProfileStamp } from "@/lib/rack-centre/visitor-profile";
import { getBioStarLink } from "@/lib/integrations/biostar/biostar-store";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { presentBioStarAccessStatus } from "@/lib/services/biostar-sync.service";
import { ServiceError } from "@/lib/services/errors";

type StepState = "complete" | "pending" | "warning" | "danger" | "current";

function locationLabel(branch: string | null, code: string | null) {
  const place = branch?.trim();
  const site = code?.trim();
  if (place && site) {
    return `${place} — ${site}`;
  }
  return place || site || "Location not specified";
}

function cardStatusLabel(status: string) {
  switch (status) {
    case "ACTIVE":
      return "Active";
    case "INACTIVE":
      return "Inactive";
    default:
      return "Unknown";
  }
}

export async function getRackCentreVisitDetail(ctx: TenantContext, visitId: string) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);
  const visit = await prisma.visit.findFirst({
    where: {
      id: visitId,
      organizationId: ctx.organizationId,
      odooAccessRequestId: { not: null },
    },
    select: {
      id: true,
      status: true,
      scheduledAt: true,
      windowStart: true,
      windowEnd: true,
      checkedInAt: true,
      checkedOutAt: true,
      qrToken: true,
      qrExpiresAt: true,
      badgeNumber: true,
      createdAt: true,
      visitor: {
        select: { id: true, firstName: true, lastName: true, company: true, photoUrl: true },
      },
      branch: { select: { name: true } },
      host: { select: { user: { select: { name: true } } } },
      checkedInBy: { select: { name: true } },
      checkedOutBy: { select: { name: true } },
      odooAccessRequest: {
        select: {
          id: true,
          reference: true,
          odooId: true,
          locationCode: true,
          hostLabel: true,
          rawSnapshot: true,
        },
      },
    },
  });
  if (!visit || !visit.odooAccessRequest) {
    throw new ServiceError("VISIT_NOT_FOUND", "Visit not found");
  }
  const request = visit.odooAccessRequest;
  const now = new Date();
  const [identity, hseRow, link, card, captureEvents] = await Promise.all([
    visitorIdentitySnapshot(ctx.organizationId, visit.visitor.id),
    prisma.hseCompletion.findFirst({
      where: { organizationId: ctx.organizationId, visitorId: visit.visitor.id },
      orderBy: { createdAt: "desc" },
      select: {
        status: true,
        completedAt: true,
        requirement: { select: { title: true } },
        validity: { select: { validUntil: true } },
      },
    }),
    prisma.odooRequestVisitor.findFirst({
      where: { organizationId: ctx.organizationId, visitId: visit.id },
      select: {
        id: true,
        preCheckIns: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            id: true,
            status: true,
            completedAt: true,
            qrToken: true,
            qrExpiresAt: true,
            draftData: true,
          },
        },
      },
    }),
    prisma.accessCard.findFirst({
      where: {
        organizationId: ctx.organizationId,
        visitorId: visit.visitor.id,
        accessRequestId: request.id,
      },
      orderBy: { updatedAt: "desc" },
      select: {
        cardNumber: true,
        status: true,
        validFrom: true,
        validTo: true,
        createdAt: true,
      },
    }),
    prisma.visitEvent.findMany({
      where: {
        organizationId: ctx.organizationId,
        visitId: visit.id,
        type: {
          in: [
            "check_in.capture",
            "visit.checked_in.manual",
            "visit.checked_in.qr",
            "check_in.approved",
          ],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { payload: true },
    }),
  ]);
  const biostarLink = await getBioStarLink(ctx.organizationId, visit.visitor.id);
  const biostarAccess = presentBioStarAccessStatus(biostarLink?.accessStatus);
  const preCheck = link?.preCheckIns[0] ?? null;
  const emailLogs = preCheck
    ? await prisma.emailDeliveryLog.findMany({
        where: {
          organizationId: ctx.organizationId,
          preCheckInId: preCheck.id,
          emailType: "PRECHECKIN_INVITATION",
        },
        select: { status: true, sentAt: true, createdAt: true, lastError: true },
      })
    : [];
  const invitation = snapshotFromLogs(emailLogs);
  const hse = hseCompliance({
    status: hseRow?.status ?? null,
    validUntil: hseRow?.validity?.validUntil ?? null,
    now,
  });
  const snapshot = readStoredAccessRequestSnapshot(request.rawSnapshot);
  const capturedPhoto = capturedVisitPhoto(captureEvents);
  const qrPayload = visit.qrToken?.trim() || preCheck?.qrToken?.trim() || null;
  const qrExpires = visit.qrExpiresAt ?? preCheck?.qrExpiresAt ?? null;
  const qrStatus = visitQrState({
    payload: qrPayload,
    expiresAt: qrExpires,
    revoked: preCheck?.status === "REVOKED",
    now,
  });
  const cardValidity = card?.validTo
    ? `Until ${formatProfileDate(card.validTo)}`
    : card?.validFrom
      ? `From ${formatProfileDate(card.validFrom)}`
      : null;
  const invitationDetail =
    invitation.status === "delivered" && invitation.lastSentAt
      ? `Delivered ${formatProfileDate(new Date(invitation.lastSentAt))}`
      : invitation.status === "sent" && invitation.lastSentAt
        ? `Sent ${formatProfileDate(new Date(invitation.lastSentAt))}`
        : invitation.status === "failed"
          ? "Failed"
          : invitation.status === "pending"
            ? "Pending"
            : "Not sent";
  const invitationState: StepState =
    invitation.status === "sent" || invitation.status === "delivered"
      ? "complete"
      : invitation.status === "failed"
        ? "danger"
        : invitation.status === "pending"
          ? "current"
          : "pending";
  const preCheckDetail =
    preCheck?.status === "COMPLETED"
      ? "Complete"
      : preCheck?.status === "IN_PROGRESS"
        ? "In progress"
        : preCheck?.status === "REVOKED"
          ? "Revoked"
          : "Not started";
  const preCheckState: StepState =
    preCheck?.status === "COMPLETED" ? "complete" : preCheck?.status === "REVOKED" ? "danger" : preCheck?.status === "IN_PROGRESS" ? "current" : "pending";
  const identityState: StepState =
    identity.status === "Verified"
      ? "complete"
      : identity.status === "Failed"
        ? "danger"
        : identity.status === "Manual review"
          ? "warning"
          : identity.status === "Pending"
            ? "current"
            : "pending";
  const hseState: StepState =
    hse.label === "Valid"
      ? "complete"
      : hse.label === "Expiring soon"
        ? "warning"
        : hse.label === "Expired"
          ? "danger"
          : hse.label === "Pending"
            ? "current"
            : "pending";
  const steps = [
    { label: "Invitation", detail: invitationDetail, state: invitationState },
    { label: "Pre-check-in", detail: preCheckDetail, state: preCheckState },
    { label: "Identity", detail: identity.status, state: identityState },
    { label: "HSE", detail: hse.label, state: hseState },
    {
      label: "Check-in",
      detail: visit.checkedInAt ? formatProfileStamp(visit.checkedInAt) : "Pending",
      state: visit.checkedInAt ? "complete" : "pending",
    },
    {
      label: "Check-out",
      detail: visit.checkedOutAt ? formatProfileStamp(visit.checkedOutAt) : "Pending",
      state: visit.checkedOutAt ? "complete" : "pending",
    },
  ] as const;
  const cardValue = card
    ? `${card.cardNumber} · ${cardStatusLabel(card.status)}${card.validTo ? ` · Until ${formatProfileDate(card.validTo)}` : ""}`
    : "Not assigned";
  const events: Array<{ id: string; label: string; actor: string; at: string; outcome: string }> = [
    {
      id: "created",
      label: "Visit recorded",
      actor: "Odoo import",
      at: visit.createdAt.toISOString(),
      outcome: "Recorded",
    },
  ];
  if (invitation.lastSentAt) {
    events.push({
      id: "invitation",
      label: invitation.status === "delivered" ? "Invitation delivered" : "Invitation sent",
      actor: "Rack Centre",
      at: invitation.lastSentAt,
      outcome: invitation.status === "delivered" ? "Delivered" : "Sent",
    });
  }
  if (preCheck?.completedAt) {
    events.push({
      id: "precheck",
      label: "Pre-check-in completed",
      actor: "Visitor",
      at: preCheck.completedAt.toISOString(),
      outcome: "Complete",
    });
  }
  if (identity.checkedAt && identity.status !== "Not started") {
    events.push({
      id: "identity",
      label: "Identity verification",
      actor: identity.provider?.trim() || "Prembly",
      at: identity.checkedAt,
      outcome: identity.status,
    });
  }
  if (hseRow?.completedAt) {
    events.push({
      id: "hse",
      label: "HSE completed",
      actor: hseRow.requirement.title,
      at: hseRow.completedAt.toISOString(),
      outcome: hse.label,
    });
  }
  if (preCheck?.completedAt && preCheck.qrExpiresAt) {
    events.push({
      id: "qr",
      label: "QR issued",
      actor: "Pre-check-in",
      at: preCheck.completedAt.toISOString(),
      outcome: "Issued",
    });
  }
  if (visit.checkedInAt) {
    events.push({
      id: "check-in",
      label: "Visitor checked in",
      actor: visit.checkedInBy?.name?.trim() || "Reception",
      at: visit.checkedInAt.toISOString(),
      outcome: "Onsite",
    });
  }
  if (card) {
    events.push({
      id: "card",
      label: "Access card assigned",
      actor: "Odoo import",
      at: card.createdAt.toISOString(),
      outcome: cardStatusLabel(card.status),
    });
  }
  if (visit.checkedOutAt) {
    events.push({
      id: "check-out",
      label: "Visitor checked out",
      actor: visit.checkedOutBy?.name?.trim() || "Reception",
      at: visit.checkedOutAt.toISOString(),
      outcome: "Checked out",
    });
  }
  events.sort((left, right) => right.at.localeCompare(left.at));

  const org = await prisma.organization.findFirst({
    where: { id: ctx.organizationId, deletedAt: null },
    select: { settings: true },
  });
  const enrollment = await getBiometricEnrollment(ctx.organizationId, visit.visitor.id);
  const fpConfig = resolveFingerprintDeviceConfig(org?.settings);
  let readerReady = false;
  if (fpConfig.enabled && isFingerprintProviderSupported(fpConfig.provider)) {
    const probe = await probeWindowsDevices();
    const adapter = createFingerprintAdapter(fpConfig.provider, signalsFromProbe(probe));
    readerReady = (await adapter.getStatus()).availability === "available";
  }
  const fingerprint = enrollmentLabel(enrollment, readerReady);

  return {
    visit: {
      id: visit.id,
      status: visit.status,
      statusLabel: visitStatusLabel(visit.status),
      purpose: readRackCentreVisitPurpose(request.rawSnapshot),
      window: formatApprovedWindow(
        (visit.windowStart ?? visit.scheduledAt)?.toISOString() ?? null,
        visit.windowEnd?.toISOString() ?? null,
      ),
      location: locationLabel(visit.branch.name, request.locationCode),
      checkedIn: visit.checkedInAt ? formatProfileStamp(visit.checkedInAt) : "Pending",
      checkedOut: visit.checkedOutAt ? formatProfileStamp(visit.checkedOutAt) : "Pending",
      canCheckIn: visit.status === "APPROVED",
      canCheckOut: visit.status === "CHECKED_IN",
      qrAvailable: qrStatus === "active",
    },
    visitor: {
      id: visit.visitor.id,
      firstName: visit.visitor.firstName,
      lastName: visit.visitor.lastName,
      company: visit.visitor.company,
      photoUrl: storedImageUrl(visit.visitor.photoUrl),
      capturedPhotoUrl: capturedPhoto,
    },
    request: {
      id: request.id,
      reference: request.reference?.trim() || request.odooId,
    },
    host: visit.host.user.name?.trim() || request.hostLabel?.trim() || null,
    areas: snapshot?.areasAccessed ?? [],
    card: cardValue,
    accessCard: card
      ? {
          number: card.cardNumber,
          status: cardStatusLabel(card.status),
          validity: cardValidity,
        }
      : null,
    fingerprint,
    biostarAccess: biostarAccess
      ? {
          label: biostarAccess.label,
          tone: biostarAccess.tone,
          biostarUserId: biostarLink?.biostarUserId ?? null,
          cardNumber: biostarLink?.cardNumber ?? null,
        }
      : null,
    document: identificationDocumentStatus(captureEvents),
    qr: {
      status: qrStatus,
      expiresLabel: qrExpires ? formatProfileStamp(qrExpires) : null,
      payload: qrStatus === "active" ? qrPayload : null,
    },
    barcode: visit.badgeNumber?.trim() || null,
    steps,
    timeline: events.map((event) => ({
      ...event,
      atLabel: formatProfileStamp(new Date(event.at)),
    })),
  };
}
