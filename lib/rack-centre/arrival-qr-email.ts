import { createHash, randomUUID } from "node:crypto";

import QRCode from "qrcode";

import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import { deliverTransactionalEmail } from "@/lib/notifications/channels/email.channel";
import type { EmailMessage } from "@/lib/notifications/channels/email.message";
import { buildArrivalQrEmail } from "@/lib/rack-centre/arrival-qr-message";
import {
  appBaseUrl,
  formatAccessWindow,
  redactInvitationError,
  siteLabel,
  snapshotFromLogs,
  type InvitationEmailReceipt,
  type InvitationEmailSnapshot,
} from "@/lib/rack-centre/invitation-message";

export const PRECHECKIN_ARRIVAL_QR_EMAIL = "PRECHECKIN_ARRIVAL_QR";
export { buildArrivalQrEmail };

const AUDIT_SENT = "ARRIVAL_QR_SENT";
const AUDIT_RESENT = "ARRIVAL_QR_RESENT";

export type ArrivalQrEmailReceipt = InvitationEmailReceipt;
export type ArrivalQrEmailSnapshot = InvitationEmailSnapshot;

function emptySnapshot(): ArrivalQrEmailSnapshot {
  return { status: "not_sent", lastSentAt: null, lastError: null };
}

function stableIdempotencyKey(preCheckInId: string, qrToken: string) {
  const digest = createHash("sha256").update(qrToken).digest("hex").slice(0, 24);
  return `arrival-qr:${preCheckInId}:${digest}`;
}

async function writeDelivery(input: {
  organizationId: string;
  preCheckInId: string;
  visitId: string | null;
  toEmail: string;
  status: Exclude<ArrivalQrEmailSnapshot["status"], "not_sent">;
  idempotencyKey: string;
  error?: string | null;
  sentAt?: Date | null;
}) {
  return prisma.emailDeliveryLog.create({
    data: {
      organizationId: input.organizationId,
      idempotencyKey: input.idempotencyKey,
      emailType: PRECHECKIN_ARRIVAL_QR_EMAIL,
      visitId: input.visitId,
      preCheckInId: input.preCheckInId,
      toEmail: input.toEmail.toLowerCase(),
      status: input.status,
      lastError: input.error ?? null,
      sentAt: input.status === "sent" || input.status === "delivered" ? input.sentAt ?? new Date() : null,
      deliveredAt: input.status === "delivered" ? new Date() : null,
    },
  });
}

export async function latestArrivalQrEmails(organizationId: string, preCheckInIds: string[]) {
  const map = new Map<string, ArrivalQrEmailSnapshot>();
  if (preCheckInIds.length === 0) {
    return map;
  }
  const logs = await prisma.emailDeliveryLog.findMany({
    where: {
      organizationId,
      preCheckInId: { in: preCheckInIds },
      emailType: PRECHECKIN_ARRIVAL_QR_EMAIL,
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

/**
 * Sends the arrival QR after successful pre-check-in completion.
 * Uses the stored visit QR token. Idempotent for the same QR payload.
 */
export async function sendArrivalQrEmail(input: {
  organizationId: string;
  preCheckInId: string;
  kind?: "initial" | "resend";
  actorId?: string | null;
  mailer?: (email: EmailMessage) => Promise<void>;
}): Promise<ArrivalQrEmailReceipt> {
  const kind = input.kind ?? "initial";
  const mailer = input.mailer ?? deliverTransactionalEmail;

  const row = await prisma.preCheckIn.findFirst({
    where: { id: input.preCheckInId, organizationId: input.organizationId },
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
    return { status: "failed", sentAt: null, error: "This pre-check-in could not be found." };
  }
  if (row.status !== "COMPLETED" || !row.qrToken) {
    return {
      status: "failed",
      sentAt: null,
      error: "A confirmation email is sent only after pre-check-in completes and a visit QR is issued.",
    };
  }

  const visitId = row.requestVisitor.visitId;
  const visitQr = visitId
    ? await prisma.visit.findFirst({
        where: { id: visitId, organizationId: input.organizationId },
        select: { qrToken: true },
      })
    : null;
  const qrToken = visitQr?.qrToken?.trim() || row.qrToken.trim();
  if (!qrToken) {
    return { status: "failed", sentAt: null, error: "No visit QR is available for this visitor." };
  }

  const reference = row.accessRequest.reference || row.accessRequest.odooId;
  const visitorName = `${row.visitor.firstName} ${row.visitor.lastName}`.trim();
  const toEmail = row.visitor.email?.trim().toLowerCase() ?? "";
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId: input.organizationId },
    select: { emailEnabled: true },
  });

  const baseKey = stableIdempotencyKey(row.id, qrToken);
  const idempotencyKey = kind === "resend" ? `${baseKey}:resend:${randomUUID()}` : baseKey;

  async function fail(error: string): Promise<ArrivalQrEmailReceipt> {
    await writeDelivery({
      organizationId: input.organizationId,
      preCheckInId: row!.id,
      visitId,
      toEmail: toEmail || "missing",
      status: "failed",
      idempotencyKey: `${idempotencyKey}:failed:${randomUUID()}`,
      error: redactInvitationError(error, qrToken),
    }).catch(() => undefined);
    return { status: "failed", sentAt: null, error };
  }

  if (settings && settings.emailEnabled === false) {
    return fail("Email is turned off for this workspace.");
  }
  if (!toEmail || !toEmail.includes("@")) {
    return fail("This visitor has no email address.");
  }

  if (kind === "initial") {
    const existing = await prisma.emailDeliveryLog.findFirst({
      where: {
        organizationId: input.organizationId,
        idempotencyKey: baseKey,
        emailType: PRECHECKIN_ARRIVAL_QR_EMAIL,
        status: { in: ["sent", "delivered", "pending"] },
      },
      select: { status: true, sentAt: true },
    });
    if (existing?.status === "sent" || existing?.status === "delivered") {
      return {
        status: existing.status === "delivered" ? "delivered" : "sent",
        sentAt: existing.sentAt?.toISOString() ?? null,
        error: null,
      };
    }
    if (existing?.status === "pending") {
      return { status: "pending", sentAt: null, error: null };
    }
  }

  let qrImageDataUrl: string;
  try {
    qrImageDataUrl = await QRCode.toDataURL(qrToken, {
      width: 256,
      margin: 2,
      errorCorrectionLevel: "M",
    });
  } catch {
    return fail("The arrival QR image could not be generated.");
  }

  const organizationName = row.accessRequest.organization.name;
  const message = buildArrivalQrEmail({
    visitorName,
    reference,
    site: siteLabel({
      branchName: row.accessRequest.branch?.name,
      locationCode: row.accessRequest.locationCode,
      organizationName,
    }),
    accessWindow: formatAccessWindow(row.accessRequest.windowStart, row.accessRequest.windowEnd),
    organizationName,
    qrImageDataUrl,
  });
  message.to = toEmail;

  let pending;
  try {
    pending = await writeDelivery({
      organizationId: input.organizationId,
      preCheckInId: row.id,
      visitId,
      toEmail,
      status: "pending",
      idempotencyKey,
    });
  } catch (error) {
    // Unique idempotency: another attempt already queued/sent this QR email.
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      const prior = await latestArrivalQrEmails(input.organizationId, [row.id]);
      const snapshot = prior.get(row.id) ?? emptySnapshot();
      if (snapshot.status === "sent" || snapshot.status === "delivered") {
        return {
          status: snapshot.status === "delivered" ? "delivered" : "sent",
          sentAt: snapshot.lastSentAt,
          error: null,
        };
      }
      return { status: "pending", sentAt: null, error: null };
    }
    throw error;
  }

  try {
    await mailer(message);
  } catch (error) {
    const reason = redactInvitationError(
      error instanceof Error ? error.message : "The arrival QR email could not be sent.",
      qrToken,
    );
    await prisma.emailDeliveryLog.update({
      where: { id: pending.id },
      data: { status: "failed", lastError: reason },
    });
    return { status: "failed", sentAt: null, error: reason };
  }

  const sentAt = new Date();
  await prisma.emailDeliveryLog.update({
    where: { id: pending.id },
    data: { status: "sent", sentAt, lastError: null },
  });
  await writeAuditLog({
    organizationId: input.organizationId,
    actorId: input.actorId ?? null,
    action: kind === "resend" ? AUDIT_RESENT : AUDIT_SENT,
    resourceType: "pre_check_in",
    resourceId: row.id,
    metadata: {
      visitorId: row.visitor.id,
      reference,
      toEmail,
      status: "sent",
      preCheckInId: row.id,
      visitId,
      appBase: appBaseUrl(),
    },
  });
  return { status: "sent", sentAt: sentAt.toISOString(), error: null };
}
