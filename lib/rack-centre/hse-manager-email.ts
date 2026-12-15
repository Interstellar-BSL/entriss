import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import { deliverTransactionalEmail } from "@/lib/notifications/channels/email.channel";
import type { EmailMessage } from "@/lib/notifications/channels/email.message";

import {
  HSE_MANAGER_COMPLETION_EMAIL,
  buildHseManagerCompletionEmail,
  hseManagerEmailIdempotencyKey,
  type HseManagerEmailFacts,
} from "./hse-manager-message";

export {
  HSE_MANAGER_COMPLETION_EMAIL,
  buildHseManagerCompletionEmail,
  hseManagerEmailIdempotencyKey,
  type HseManagerEmailFacts,
} from "./hse-manager-message";

export type HseManagerEmailReceipt = {
  toEmail: string;
  status: "sent" | "failed" | "skipped";
  sentAt: string | null;
  error: string | null;
  idempotencyKey: string;
};

function isDeliverableAddress(email: string) {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed.includes("@") || trimmed.endsWith(".local")) {
    return false;
  }
  return true;
}

async function resolveRecipientEmails(organizationId: string): Promise<string[]> {
  const members = await prisma.organizationMember.findMany({
    where: {
      organizationId,
      isActive: true,
      role: {
        OR: [
          { name: { equals: "HSE Manager", mode: "insensitive" } },
          { slug: { in: ["hse-manager", "hse"] } },
          { slug: "security" },
        ],
      },
    },
    select: {
      role: { select: { name: true, slug: true } },
      user: { select: { email: true } },
    },
  });
  const namedHse = members.filter(
    (member) => /hse/i.test(member.role.name) || /hse/i.test(member.role.slug),
  );
  const recipients = namedHse.length > 0 ? namedHse : members;
  const emails = [
    ...new Set(
      recipients
        .map((member) => member.user.email?.trim().toLowerCase() ?? "")
        .filter((email) => isDeliverableAddress(email)),
    ),
  ];

  const override = process.env.HSE_NOTIFICATION_TEST_TO?.trim().toLowerCase();
  if (override && isDeliverableAddress(override) && !emails.includes(override)) {
    emails.push(override);
  }
  return emails;
}

/**
 * Sends HSE Manager completion emails after a successful induction.
 * Idempotent per completion + recipient. Failures are logged; they do not throw.
 */
export async function sendHseManagerCompletionEmails(
  input: {
    organizationId: string;
    completionId: string;
    visitId?: string | null;
    facts: HseManagerEmailFacts;
    /** Controlled validation: send only to this address. */
    forceTo?: string | null;
  },
  mailer: (email: EmailMessage) => Promise<void> = deliverTransactionalEmail,
): Promise<HseManagerEmailReceipt[]> {
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId: input.organizationId },
    select: { emailEnabled: true },
  });
  if (settings && settings.emailEnabled === false) {
    return [];
  }

  const targets = input.forceTo?.trim()
    ? [input.forceTo.trim().toLowerCase()].filter(isDeliverableAddress)
    : await resolveRecipientEmails(input.organizationId);

  if (targets.length === 0) {
    return [];
  }

  const template = buildHseManagerCompletionEmail(input.facts);
  const receipts: HseManagerEmailReceipt[] = [];

  for (const toEmail of targets) {
    const idempotencyKey = hseManagerEmailIdempotencyKey(input.completionId, toEmail);
    const existing = await prisma.emailDeliveryLog.findUnique({
      where: { idempotencyKey },
      select: { status: true, sentAt: true, lastError: true },
    });
    if (existing?.status === "sent" || existing?.status === "delivered") {
      receipts.push({
        toEmail,
        status: "sent",
        sentAt: existing.sentAt?.toISOString() ?? null,
        error: null,
        idempotencyKey,
      });
      continue;
    }
    if (existing?.status === "pending") {
      receipts.push({
        toEmail,
        status: "skipped",
        sentAt: null,
        error: null,
        idempotencyKey,
      });
      continue;
    }

    let pendingId: string;
    try {
      const pending = await prisma.emailDeliveryLog.create({
        data: {
          organizationId: input.organizationId,
          idempotencyKey,
          emailType: HSE_MANAGER_COMPLETION_EMAIL,
          visitId: input.visitId ?? null,
          toEmail,
          status: "pending",
        },
      });
      pendingId = pending.id;
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        (error as { code?: string }).code === "P2002"
      ) {
        receipts.push({
          toEmail,
          status: "skipped",
          sentAt: null,
          error: null,
          idempotencyKey,
        });
        continue;
      }
      throw error;
    }

    const message: EmailMessage = { ...template, to: toEmail };
    try {
      await mailer(message);
    } catch (error) {
      const reason =
        error instanceof Error ? error.message.slice(0, 500) : "HSE Manager email could not be sent.";
      await prisma.emailDeliveryLog.update({
        where: { id: pendingId },
        data: { status: "failed", lastError: reason },
      });
      await prisma.emailFailureLog.create({
        data: {
          organizationId: input.organizationId,
          idempotencyKey,
          emailType: HSE_MANAGER_COMPLETION_EMAIL,
          toEmail,
          payload: {
            emailType: HSE_MANAGER_COMPLETION_EMAIL,
            completionId: input.completionId,
            visitId: input.visitId ?? null,
            visitorName: input.facts.visitorName,
            company: input.facts.company,
            requestReference: input.facts.requestReference,
            completedAt: input.facts.completedAt,
            expiresAt: input.facts.expiresAt,
          },
          error: reason,
          retryCount: 0,
        },
      });
      receipts.push({
        toEmail,
        status: "failed",
        sentAt: null,
        error: reason,
        idempotencyKey,
      });
      continue;
    }

    const sentAt = new Date();
    await prisma.emailDeliveryLog.update({
      where: { id: pendingId },
      data: { status: "sent", sentAt, lastError: null },
    });
    await writeAuditLog({
      organizationId: input.organizationId,
      actorId: null,
      action: "HSE_MANAGER_EMAIL_SENT",
      resourceType: "hse_completion",
      resourceId: input.completionId,
      metadata: {
        toEmail,
        visitorName: input.facts.visitorName,
        company: input.facts.company,
        requestReference: input.facts.requestReference,
        completedAt: input.facts.completedAt,
        expiresAt: input.facts.expiresAt,
        status: "sent",
      },
    });
    receipts.push({
      toEmail,
      status: "sent",
      sentAt: sentAt.toISOString(),
      error: null,
      idempotencyKey,
    });
  }

  return receipts;
}
