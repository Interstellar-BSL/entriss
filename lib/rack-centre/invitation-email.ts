import { randomUUID } from "node:crypto";

import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import { deliverTransactionalEmail } from "@/lib/notifications/channels/email.channel";
import type { EmailMessage } from "@/lib/notifications/channels/email.message";
import type { TenantContext } from "@/lib/tenant/tenant-context";

import {
  appBaseUrl,
  buildPreCheckInInvitationEmail,
  formatAccessWindow,
  invitationAuditMetadata,
  redactInvitationError,
  siteLabel,
  snapshotFromLogs,
  type InvitationEmailReceipt,
  type InvitationEmailSnapshot,
  type InvitationEmailStatus,
} from "./invitation-message";

export const PRECHECKIN_INVITATION_EMAIL = "PRECHECKIN_INVITATION";

export type {
  InvitationEmailReceipt,
  InvitationEmailSnapshot,
  InvitationEmailStatus,
} from "./invitation-message";

export type ActiveInvitationEmail = {
  preCheckInId: string;
  requestId: string;
  requestVisitorId: string;
  visitorName: string;
  reference: string;
  email: string | null;
  status: InvitationEmailStatus;
  lastSentAt: string | null;
  lastError: string | null;
};

const AUDIT_SENT = "INVITATION_SENT";
const AUDIT_RESENT = "INVITATION_RESENT";

function emptySnapshot(): InvitationEmailSnapshot {
  return { status: "not_sent", lastSentAt: null, lastError: null };
}

async function writeDelivery(input: {
  organizationId: string;
  preCheckInId: string;
  visitId: string | null;
  toEmail: string;
  status: Exclude<InvitationEmailStatus, "not_sent">;
  error?: string | null;
  sentAt?: Date | null;
}) {
  const now = new Date();
  return prisma.emailDeliveryLog.create({
    data: {
      organizationId: input.organizationId,
      idempotencyKey: `precheckin:${input.preCheckInId}:${randomUUID()}`,
      emailType: PRECHECKIN_INVITATION_EMAIL,
      visitId: input.visitId,
      preCheckInId: input.preCheckInId,
      toEmail: input.toEmail.toLowerCase(),
      status: input.status,
      lastError: input.error ?? null,
      sentAt: input.status === "sent" || input.status === "delivered" ? input.sentAt ?? now : null,
      deliveredAt: input.status === "delivered" ? now : null,
    },
  });
}

export async function latestInvitationEmails(organizationId: string, preCheckInIds: string[]) {
  const map = new Map<string, InvitationEmailSnapshot>();
  if (preCheckInIds.length === 0) {
    return map;
  }
  const logs = await prisma.emailDeliveryLog.findMany({
    where: {
      organizationId,
      preCheckInId: { in: preCheckInIds },
      emailType: PRECHECKIN_INVITATION_EMAIL,
    },
    select: {
      preCheckInId: true,
      status: true,
      sentAt: true,
      createdAt: true,
      lastError: true,
    },
  });
  const grouped = new Map<string, typeof logs>();
  for (const log of logs) {
    if (!log.preCheckInId) {
      continue;
    }
    const bucket = grouped.get(log.preCheckInId) ?? [];
    bucket.push(log);
    grouped.set(log.preCheckInId, bucket);
  }
  for (const [preCheckInId, rows] of grouped) {
    map.set(preCheckInId, snapshotFromLogs(rows));
  }
  return map;
}

export async function listActiveInvitationEmails(
  organizationId: string,
): Promise<ActiveInvitationEmail[]> {
  const rows = await prisma.preCheckIn.findMany({
    where: { organizationId, activeKey: { not: null }, revokedAt: null },
    orderBy: { updatedAt: "desc" },
    take: 20,
    include: {
      visitor: { select: { firstName: true, lastName: true, email: true } },
      accessRequest: { select: { id: true, reference: true, odooId: true } },
    },
  });
  const emails = await latestInvitationEmails(
    organizationId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => {
    const delivery = emails.get(row.id) ?? emptySnapshot();
    return {
      preCheckInId: row.id,
      requestId: row.accessRequest.id,
      requestVisitorId: row.requestVisitorId,
      visitorName: `${row.visitor.firstName} ${row.visitor.lastName}`.trim(),
      reference: row.accessRequest.reference || row.accessRequest.odooId,
      email: row.visitor.email,
      status: delivery.status,
      lastSentAt: delivery.lastSentAt,
      lastError: delivery.lastError,
    };
  });
}

export async function sendPreCheckInInvitationEmail(
  ctx: TenantContext,
  input: { preCheckInId: string; token: string; kind: "initial" | "resend"; tokenReplaced?: boolean },
  mailer: (email: EmailMessage) => Promise<void> = deliverTransactionalEmail,
): Promise<InvitationEmailReceipt> {
  const row = await prisma.preCheckIn.findFirst({
    where: { id: input.preCheckInId, organizationId: ctx.organizationId },
    include: {
      visitor: { select: { id: true, firstName: true, lastName: true, email: true } },
      requestVisitor: { select: { visitId: true } },
      accessRequest: {
        select: {
          reference: true,
          odooId: true,
          locationCode: true,
          windowStart: true,
          windowEnd: true,
          branch: { select: { name: true } },
          organization: { select: { name: true } },
        },
      },
    },
  });
  if (!row) {
    return { status: "failed", sentAt: null, error: "This invitation could not be found." };
  }

  const preCheckInId = row.id;
  const visitId = row.requestVisitor.visitId;
  const reference = row.accessRequest.reference || row.accessRequest.odooId;
  const visitorName = `${row.visitor.firstName} ${row.visitor.lastName}`.trim();
  const toEmail = row.visitor.email?.trim().toLowerCase() ?? "";
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId: ctx.organizationId },
    select: { emailEnabled: true },
  });

  async function fail(error: string): Promise<InvitationEmailReceipt> {
    await writeDelivery({
      organizationId: ctx.organizationId,
      preCheckInId,
      visitId,
      toEmail: toEmail || "missing",
      status: "failed",
      error: redactInvitationError(error, input.token),
    });
    return { status: "failed", sentAt: null, error };
  }

  if (settings && settings.emailEnabled === false) {
    return fail("Email is turned off for this workspace.");
  }
  if (!toEmail || !toEmail.includes("@")) {
    return fail("This visitor has no email address.");
  }

  const organizationName = row.accessRequest.organization.name;
  const message = buildPreCheckInInvitationEmail({
    visitorName,
    reference,
    site: siteLabel({
      branchName: row.accessRequest.branch?.name,
      locationCode: row.accessRequest.locationCode,
      organizationName,
    }),
    accessWindow: formatAccessWindow(row.accessRequest.windowStart, row.accessRequest.windowEnd),
    link: `${appBaseUrl()}/pre-check-in/${input.token}`,
    organizationName,
  });
  message.to = toEmail;

  const pending = await writeDelivery({
    organizationId: ctx.organizationId,
    preCheckInId: row.id,
    visitId: row.requestVisitor.visitId,
    toEmail,
    status: "pending",
  });

  try {
    await mailer(message);
  } catch (error) {
    const reason = redactInvitationError(
      error instanceof Error ? error.message : "The invitation email could not be sent.",
      input.token,
    );
    await prisma.emailDeliveryLog.update({
      where: { id: pending.id },
      data: { status: "failed", lastError: reason },
    });
    await prisma.emailFailureLog.create({
      data: {
        organizationId: ctx.organizationId,
        idempotencyKey: pending.idempotencyKey,
        emailType: PRECHECKIN_INVITATION_EMAIL,
        toEmail,
        payload: {
          emailType: PRECHECKIN_INVITATION_EMAIL,
          toEmail,
          reference,
          preCheckInId: row.id,
          kind: input.kind,
        },
        error: reason,
        retryCount: 0,
      },
    }).catch(() => undefined);
    return { status: "failed", sentAt: null, error: reason };
  }

  const sentAt = new Date();
  await prisma.emailDeliveryLog.update({
    where: { id: pending.id },
    data: { status: "sent", sentAt, lastError: null },
  });
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: input.kind === "resend" ? AUDIT_RESENT : AUDIT_SENT,
    resourceType: "pre_check_in",
    resourceId: row.id,
    metadata: {
      ...invitationAuditMetadata({
        visitorId: row.visitor.id,
        reference,
        toEmail,
        status: "sent",
        preCheckInId: row.id,
      }),
      ...(input.tokenReplaced ? { tokenReplaced: true } : {}),
    },
  });
  return { status: "sent", sentAt: sentAt.toISOString(), error: null };
}
