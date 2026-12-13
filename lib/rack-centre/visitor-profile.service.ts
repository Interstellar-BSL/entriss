import { getBiometricEnrollment } from "@/lib/devices/biometric-store";
import { enrollmentLabel } from "@/lib/devices/enrollment-label";
import { resolveFingerprintDeviceConfig } from "@/lib/devices/config";
import { signalsFromProbe } from "@/lib/devices/fingerprint-signals";
import { createFingerprintAdapter, isFingerprintProviderSupported } from "@/lib/devices/fingerprint/registry";
import { probeWindowsDevices } from "@/lib/devices/windows-probe";
import { prisma } from "@/lib/db/client";
import { LOCAL_PARTNER_PREFIX } from "@/lib/rack-centre/batch-registration";
import { identityStatusLabel } from "@/lib/rack-centre/identity";
import { visitorIdentitySnapshot } from "@/lib/rack-centre/identity.service";
import { AUDIT_EVENTS, operationalEventCode } from "@/lib/rack-centre/audit-log";
import { formatApprovedWindow } from "@/lib/rack-centre/request-window-status";
import { storedImageUrl } from "@/lib/rack-centre/stored-image";
import {
  formatOnsiteSince,
  formatProfileCreated,
  formatProfileDate,
  formatProfileStamp,
  pickCurrentVisit,
  readDeclaredDevices,
  verificationEyebrow,
} from "@/lib/rack-centre/visitor-profile";
import { hseCompliance } from "@/lib/rack-centre/visitor-compliance";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";
import { normalizePhone } from "@/lib/validations/visitor";
import { z } from "zod";

import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { ServiceError } from "@/lib/services/errors";

const IMPORTED_FIELD_MESSAGE =
  "Imported name, company, and existing contact details stay with the approved request.";

export const visitorProfileUpdateSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  company: z.string().trim().max(255).optional(),
  email: z.union([z.literal(""), z.email()]).optional(),
  phone: z.string().trim().max(30).optional(),
});

export type VisitorProfileUpdate = z.infer<typeof visitorProfileUpdateSchema>;

export async function getRackCentreVisitorProfile(ctx: TenantContext, visitorId: string) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);
  const now = new Date();
  const visitor = await prisma.visitor.findFirst({
    where: {
      id: visitorId,
      organizationId: ctx.organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      company: true,
      photoUrl: true,
      createdAt: true,
      odooPartnerId: true,
    },
  });
  if (!visitor) {
    throw new ServiceError("VISITOR_NOT_FOUND", "Visitor not found");
  }

  const [identity, completions, visits, links, audits] = await Promise.all([
    visitorIdentitySnapshot(ctx.organizationId, visitor.id),
    prisma.hseCompletion.findMany({
      where: { organizationId: ctx.organizationId, visitorId: visitor.id },
      orderBy: { createdAt: "desc" },
      select: {
        status: true,
        courseVersion: true,
        completedAt: true,
        createdAt: true,
        requirement: { select: { title: true, courseVersion: true } },
        validity: { select: { validFrom: true, validUntil: true } },
      },
    }),
    prisma.visit.findMany({
      where: {
        organizationId: ctx.organizationId,
        visitorId: visitor.id,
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
        branch: { select: { name: true } },
        odooAccessRequest: {
          select: { reference: true, odooId: true, locationCode: true },
        },
      },
    }),
    prisma.odooRequestVisitor.findMany({
      where: { organizationId: ctx.organizationId, visitorId: visitor.id },
      select: {
        visitId: true,
        accessRequest: { select: { reference: true, odooId: true } },
        preCheckIns: {
          orderBy: { createdAt: "desc" },
          select: { draftData: true, completedAt: true, qrExpiresAt: true },
        },
      },
    }),
    prisma.auditLog.findMany({
      where: {
        organizationId: ctx.organizationId,
        OR: [
          { resourceType: "visitor", resourceId: visitor.id },
          { metadata: { path: ["visitorId"], equals: visitor.id } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 80,
      select: {
        id: true,
        action: true,
        createdAt: true,
        actor: { select: { name: true } },
      },
    }),
  ]);

  const latestHse = completions[0] ?? null;
  const hse = hseCompliance({
    status: latestHse?.status ?? null,
    validUntil: latestHse?.validity?.validUntil ?? null,
    now,
  });
  const identityLabel = identity.status;
  const orderedVisits = [...visits].sort((left, right) => visitRecency(right) - visitRecency(left));
  const current = pickCurrentVisit(orderedVisits, now);
  const devices = links.flatMap((link) => {
    const reference = link.accessRequest.reference?.trim() || link.accessRequest.odooId;
    return link.preCheckIns.flatMap((row) => {
      const parsed = readDeclaredDevices(row.draftData);
      if (!parsed.recorded) {
        return [];
      }
      if (parsed.items.length === 0) {
        return [{
          reference,
          visitId: link.visitId,
          type: "No devices declared",
          description: "The visitor completed pre-check-in without declaring a device.",
          model: "Not recorded",
          serial: "Not recorded",
        }];
      }
      return parsed.items.map((item) => ({
        reference,
        visitId: link.visitId,
        type: item,
        description: item,
        model: "Not recorded",
        serial: "Not recorded",
      }));
    });
  });
  const recordedDeclarations = links.flatMap((link) =>
    link.preCheckIns.map((row) => readDeclaredDevices(row.draftData)),
  );
  const declaredItems = recordedDeclarations.filter((item) => item.recorded);
  const deviceNames = [...new Set(declaredItems.flatMap((item) => item.items))];
  const deviceSummary = deviceNames.length
    ? { value: `${deviceNames.length} ${deviceNames.length === 1 ? "device" : "devices"}`, detail: deviceNames.join(", ") }
    : declaredItems.length
      ? { value: "No devices declared", detail: "The visitor submitted an empty declaration." }
      : { value: "Not recorded", detail: "No device declaration has been submitted." };

  const activity = [
    {
      id: `created-${visitor.id}`,
      label: "Profile created",
      actor: visitor.odooPartnerId?.startsWith(LOCAL_PARTNER_PREFIX) ? "Rack Centre" : "Odoo import",
      at: visitor.createdAt.toISOString(),
      outcome: "Recorded",
    },
    ...audits.flatMap((row) => {
      const code = operationalEventCode(row.action);
      const definition = code ? AUDIT_EVENTS[code] : null;
      if (!definition) {
        return [];
      }
      return [{
        id: row.id,
        label: definition.label,
        actor: row.actor?.name?.trim() || "System",
        at: row.createdAt.toISOString(),
        outcome: definition.status,
      }];
    }),
    ...links.flatMap((link) =>
      link.preCheckIns.flatMap((row) => {
        if (!row.qrExpiresAt || !row.completedAt) {
          return [];
        }
        return [{
          id: `qr-${link.visitId ?? row.completedAt.toISOString()}`,
          label: "QR issued",
          actor: "Pre-check-in",
          at: row.completedAt.toISOString(),
          outcome: "Issued",
        }];
      }),
    ),
  ].sort((left, right) => right.at.localeCompare(left.at));

  return {
    visitor: {
      id: visitor.id,
      firstName: visitor.firstName,
      lastName: visitor.lastName,
      email: visitor.email,
      phone: visitor.phone,
      company: visitor.company,
      photoUrl: storedImageUrl(visitor.photoUrl),
      createdAt: visitor.createdAt.toISOString(),
      createdLabel: formatProfileCreated(visitor.createdAt),
      imported: Boolean(visitor.odooPartnerId) && !visitor.odooPartnerId?.startsWith(LOCAL_PARTNER_PREFIX),
    },
    verification: {
      eyebrow: verificationEyebrow(identityLabel),
      status: identityLabel,
      provider: identity.provider,
      reference: identity.reference,
      checkedAt: identity.checkedAt,
      checkedLabel: formatProfileDate(identity.checkedAt ? new Date(identity.checkedAt) : null),
      value:
        identityLabel === "Verified"
          ? `Verified by ${identity.provider?.trim() || "the provider"}`
          : identityLabel,
    },
    hse: {
      status: hse.label,
      detail: latestHse?.validity?.validUntil
        ? `Until ${formatProfileDate(latestHse.validity.validUntil)}`
        : "Not recorded",
      course: latestHse?.requirement.title ?? "Not recorded",
      courseVersion: latestHse?.courseVersion ?? latestHse?.requirement.courseVersion ?? null,
      completedLabel: formatProfileDate(latestHse?.completedAt ?? null),
      validFrom: latestHse?.validity?.validFrom?.toISOString() ?? null,
      validUntil: latestHse?.validity?.validUntil?.toISOString() ?? null,
      history: completions.map((row) => ({
        status: hseCompliance({
          status: row.status,
          validUntil: row.validity?.validUntil ?? null,
          now,
        }).label,
        course: row.requirement.title,
        courseVersion: row.courseVersion,
        completedLabel: formatProfileDate(row.completedAt),
        validLabel: formatProfileDate(row.validity?.validUntil ?? null),
      })),
    },
    fingerprint: await (async () => {
      const org = await prisma.organization.findFirst({
        where: { id: ctx.organizationId, deletedAt: null },
        select: { settings: true },
      });
      const enrollment = await getBiometricEnrollment(ctx.organizationId, visitorId);
      const fpConfig = resolveFingerprintDeviceConfig(org?.settings);
      let readerReady = false;
      let detail = "Enrollment is not recorded";
      if (fpConfig.enabled && isFingerprintProviderSupported(fpConfig.provider)) {
        const probe = await probeWindowsDevices();
        const adapter = createFingerprintAdapter(fpConfig.provider, signalsFromProbe(probe));
        const status = await adapter.getStatus();
        readerReady = status.availability === "available";
        detail = enrollment
          ? `Enrolled via ${enrollment.provider} (reference stored; raw samples not kept)`
          : status.message;
      } else if (!isFingerprintProviderSupported(fpConfig.provider)) {
        detail = `Unsupported fingerprint provider: ${fpConfig.provider}`;
      }
      return {
        value: enrollmentLabel(enrollment, readerReady),
        detail,
      };
    })(),
    devices: {
      ...deviceSummary,
      items: devices,
    },
    currentVisit: current ? presentVisit(current, now) : null,
    visits: orderedVisits.map((visit) => presentVisit(visit, now)),
    activity,
  };
}

export async function updateRackCentreVisitorProfile(
  ctx: TenantContext,
  visitorId: string,
  input: VisitorProfileUpdate,
) {
  requirePermission(ctx, PERMISSIONS.VISITOR_UPDATE);
  await assertRackCentreEnabled(ctx);
  const visitor = await prisma.visitor.findFirst({
    where: { id: visitorId, organizationId: ctx.organizationId, deletedAt: null },
  });
  if (!visitor) {
    throw new ServiceError("VISITOR_NOT_FOUND", "Visitor not found");
  }
  const local = visitor.odooPartnerId?.startsWith(LOCAL_PARTNER_PREFIX) ?? false;
  const email = input.email?.trim() ? input.email.trim().toLowerCase() : undefined;
  const phone = input.phone?.trim() ? normalizePhone(input.phone) : undefined;
  if (!local) {
    const changesImportedName =
      (input.firstName && input.firstName !== visitor.firstName) ||
      (input.lastName && input.lastName !== visitor.lastName) ||
      (input.company !== undefined && (input.company || null) !== visitor.company);
    const changesExistingContact =
      (email && visitor.email && email !== visitor.email) ||
      (phone && visitor.phone && phone !== visitor.phone);
    if (changesImportedName || changesExistingContact) {
      throw new ServiceError("VALIDATION_ERROR", IMPORTED_FIELD_MESSAGE);
    }
  }
  const data: {
    firstName?: string;
    lastName?: string;
    company?: string | null;
    email?: string | null;
    phone?: string | null;
  } = {};
  if (local && input.firstName) {
    data.firstName = input.firstName;
  }
  if (local && input.lastName) {
    data.lastName = input.lastName;
  }
  if (local && input.company !== undefined) {
    data.company = input.company || null;
  }
  if (email && (local || !visitor.email)) {
    data.email = email;
  }
  if (phone && (local || !visitor.phone)) {
    data.phone = phone;
  }
  if (Object.keys(data).length === 0) {
    return getRackCentreVisitorProfile(ctx, visitorId);
  }
  await prisma.visitor.update({
    where: { id: visitor.id, organizationId: ctx.organizationId },
    data,
  });
  return getRackCentreVisitorProfile(ctx, visitorId);
}

function presentVisit(
  visit: {
    id: string;
    status: string;
    scheduledAt: Date | null;
    windowStart: Date | null;
    windowEnd: Date | null;
    checkedInAt: Date | null;
    checkedOutAt: Date | null;
    branch: { name: string };
    odooAccessRequest: { reference: string | null; odooId: string; locationCode: string | null } | null;
  },
  now: Date,
) {
  const request = visit.odooAccessRequest;
  const onsite = visit.status === "CHECKED_IN" && visit.checkedInAt && !visit.checkedOutAt;
  return {
    id: visit.id,
    reference: request?.reference?.trim() || request?.odooId || "Request not specified",
    location: locationLabel(visit.branch.name, request?.locationCode ?? null),
    window: formatApprovedWindow(
      (visit.windowStart ?? visit.scheduledAt)?.toISOString() ?? null,
      visit.windowEnd?.toISOString() ?? null,
    ),
    status: visit.status,
    statusLabel: onsite && visit.checkedInAt ? formatOnsiteSince(visit.checkedInAt, now) : visitStatusLabel(visit.status),
    checkedIn: formatProfileStamp(visit.checkedInAt),
    checkedOut: formatProfileStamp(visit.checkedOutAt),
  };
}

function locationLabel(branch: string | null, code: string | null) {
  const place = branch?.trim();
  const site = code?.trim();
  if (place && site) {
    return `${place} — ${site}`;
  }
  return place || site || "Location not specified";
}

function visitStatusLabel(status: string) {
  switch (status) {
    case "CHECKED_IN":
      return "Onsite";
    case "CHECKED_OUT":
      return "Checked out";
    case "APPROVED":
    case "PENDING":
      return "Expected";
    case "CANCELLED":
      return "Cancelled";
    case "REJECTED":
      return "Rejected";
    default:
      return status;
  }
}

function visitRecency(visit: {
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  windowStart: Date | null;
  scheduledAt: Date | null;
}) {
  return Math.max(
    visit.checkedOutAt?.getTime() ?? 0,
    visit.checkedInAt?.getTime() ?? 0,
    visit.windowStart?.getTime() ?? 0,
    visit.scheduledAt?.getTime() ?? 0,
  );
}
