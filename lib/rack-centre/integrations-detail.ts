import { prisma } from "@/lib/db/client";
import { asBlob } from "@/lib/devices/config";
import type { IdentityVerificationStatus } from "@prisma/client";

const ACTIVITY_LIMIT = 25;

export type PremblyActivityRow = {
  id: string;
  checkedAt: string | null;
  visitorName: string;
  status: IdentityVerificationStatus;
  responseCode: string | null;
};

export type EmailActivityRow = {
  id: string;
  emailType: string;
  status: string;
  occurredAt: string | null;
};

export type BioStarSyncRow = {
  id: string;
  visitorName: string;
  access: string;
  result: "Succeeded" | "Failed" | "Pending" | "Revoked";
  syncedAt: string | null;
};

export type HidCaptureRow = {
  id: string;
  visitorName: string;
  outcome: "Captured" | "Failed";
  capturedAt: string | null;
};

/** Stored verification outcomes only. Identity numbers and provider bodies are not selected. */
export async function listPremblyActivity(organizationId: string): Promise<PremblyActivityRow[]> {
  const rows = await prisma.identityVerification.findMany({
    where: { organizationId, checkedAt: { not: null } },
    orderBy: { checkedAt: "desc" },
    take: ACTIVITY_LIMIT,
    select: {
      id: true,
      status: true,
      responseCode: true,
      checkedAt: true,
      visitor: { select: { firstName: true, lastName: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    checkedAt: row.checkedAt?.toISOString() ?? null,
    visitorName: `${row.visitor.firstName} ${row.visitor.lastName}`.trim() || "Visitor",
    status: row.status,
    responseCode: row.responseCode,
  }));
}

/** Delivery log metadata only. Message bodies, tokens, and errors are not selected. */
export async function listEmailActivity(organizationId: string): Promise<EmailActivityRow[]> {
  const rows = await prisma.emailDeliveryLog.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take: ACTIVITY_LIMIT,
    select: {
      id: true,
      emailType: true,
      status: true,
      createdAt: true,
      sentAt: true,
    },
  });
  return rows.map((row) => ({
    id: row.id,
    emailType: row.emailType,
    status: row.status,
    occurredAt: (row.sentAt ?? row.createdAt).toISOString(),
  }));
}

export async function listBioStarSyncRows(organizationId: string): Promise<BioStarSyncRow[]> {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { settings: true },
  });
  const links = (asBlob(org?.settings) as {
    biostarLinks?: Record<
      string,
      { lastSyncedAt?: string; lastError?: string | null; accessStatus?: string; biostarUserId?: string }
    >;
  }).biostarLinks ?? {};
  const entries = Object.entries(links)
    .map(([visitorId, link]) => ({ visitorId, link }))
    .sort((left, right) => Date.parse(right.link.lastSyncedAt ?? "") - Date.parse(left.link.lastSyncedAt ?? ""))
    .slice(0, ACTIVITY_LIMIT);
  if (entries.length === 0) {
    return [];
  }
  const visitors = await prisma.visitor.findMany({
    where: { organizationId, id: { in: entries.map((entry) => entry.visitorId) } },
    select: { id: true, firstName: true, lastName: true },
  });
  const names = new Map(visitors.map((visitor) => [visitor.id, `${visitor.firstName} ${visitor.lastName}`.trim()]));
  return entries.map((entry) => {
    const result = entry.link.accessStatus === "revocation_pending"
      ? "Pending"
      : entry.link.accessStatus === "revoked"
        ? "Revoked"
        : entry.link.lastError
          ? "Failed"
          : entry.link.biostarUserId
            ? "Succeeded"
            : "Pending";
    return {
      id: entry.visitorId,
      visitorName: names.get(entry.visitorId) || "Visitor",
      access: accessLabel(entry.link.accessStatus),
      result,
      syncedAt: entry.link.lastSyncedAt ?? null,
    };
  });
}

export async function listHidCaptureRows(organizationId: string): Promise<HidCaptureRow[]> {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { settings: true },
  });
  const events = asBlob(org?.settings).fingerprintCaptureEvents ?? {};
  const entries = Object.entries(events)
    .map(([id, event]) => ({ id, event }))
    .sort((left, right) => Date.parse(right.event.capturedAt) - Date.parse(left.event.capturedAt))
    .slice(0, ACTIVITY_LIMIT);
  if (entries.length === 0) {
    return [];
  }
  const visitors = await prisma.visitor.findMany({
    where: { organizationId, id: { in: entries.map((entry) => entry.event.visitorId) } },
    select: { id: true, firstName: true, lastName: true },
  });
  const names = new Map(visitors.map((visitor) => [visitor.id, `${visitor.firstName} ${visitor.lastName}`.trim()]));
  return entries.map((entry) => ({
    id: entry.id,
    visitorName: names.get(entry.event.visitorId) || "Visitor",
    outcome: entry.event.outcome === "captured" ? "Captured" : "Failed",
    capturedAt: entry.event.capturedAt ?? null,
  }));
}

function accessLabel(status: string | undefined) {
  switch (status) {
    case "user_synced":
      return "User synced";
    case "card_assigned":
      return "Card assigned";
    case "access_active":
      return "Access active";
    case "revocation_pending":
      return "Revocation pending";
    case "revoked":
      return "Revoked";
    default:
      return "Not recorded";
  }
}
