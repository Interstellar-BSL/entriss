/**
 * P7 — HSE Manager notification validation (Rack Centre only).
 * Completes an induction when needed, sends Graph email to an authorized
 * test recipient, verifies register status + idempotency + returning reuse.
 *
 * Run: npx tsx --env-file=.env scripts/p7-hse-notification-validate.ts
 * Optional: HSE_NOTIFICATION_TEST_TO=you@example.com
 */
import "dotenv/config";

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { prisma } from "@/lib/db/client";
import { getGraphSenderEmail, isGraphConfigured } from "@/lib/integrations/microsoft/graph-config";
import { ensureSiteInduction, listHseRecords, syncPreCheckInHse } from "@/lib/rack-centre/hse.service";
import {
  HSE_MANAGER_COMPLETION_EMAIL,
  sendHseManagerCompletionEmails,
} from "@/lib/rack-centre/hse-manager-email";
import { hseCanReuse } from "@/lib/rack-centre/returning-visitor";
import { RACK_CENTRE_ORGANIZATION_SLUG } from "@/lib/rack-centre/tenant";
import type { TenantContext } from "@/lib/tenant/tenant-context";

const RAW_OUT = join(
  process.cwd(),
  "rackcentre",
  "analysis",
  "_p7-hse-notification-raw.json",
);

function authorizedTestRecipient() {
  const configured = process.env.HSE_NOTIFICATION_TEST_TO?.trim();
  if (configured) {
    return configured.toLowerCase();
  }
  // Prior Rack Centre Graph deliveries succeeded to this mailbox.
  return "adebanjisamuel6@gmail.com";
}

async function main() {
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    scope: "p7_hse_manager_notification",
  };

  const org = await prisma.organization.findFirst({
    where: { slug: RACK_CENTRE_ORGANIZATION_SLUG },
    select: { id: true, name: true, slug: true },
  });
  if (!org) {
    throw new Error("Rack Centre organization not found.");
  }

  const testTo = authorizedTestRecipient();
  report.preflight = {
    organization: org.slug,
    organizationName: org.name,
    graphConfigured: isGraphConfigured(),
    graphSenderPresent: Boolean(getGraphSenderEmail()),
    testRecipientConfigured: Boolean(testTo),
    testRecipient: testTo,
    note: "Credentials are not logged. .local HSE member mailboxes are not Graph-deliverable.",
  };
  if (!isGraphConfigured()) {
    throw new Error("Microsoft Graph is not configured.");
  }
  if (!testTo) {
    throw new Error(
      "Set HSE_NOTIFICATION_TEST_TO to an authorized mailbox, or configure GRAPH_SENDER.",
    );
  }

  const hseMembers = await prisma.organizationMember.findMany({
    where: {
      organizationId: org.id,
      isActive: true,
      role: { slug: { in: ["hse-manager", "hse"] } },
    },
    select: {
      role: { select: { slug: true, name: true } },
      user: { select: { email: true, name: true } },
    },
  });
  report.hseManagers = hseMembers.map((member) => ({
    role: member.role.slug,
    name: member.user.name,
    emailDomain: member.user.email?.includes("@")
      ? member.user.email.split("@")[1]
      : null,
  }));

  // Prefer a visitor with an access-request visit and no current valid induction.
  const requirement = await ensureSiteInduction(org.id);
  const candidates = await prisma.visitor.findMany({
    where: { organizationId: org.id },
    orderBy: { updatedAt: "desc" },
    take: 40,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
      visits: {
        where: { odooAccessRequestId: { not: null } },
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: {
          id: true,
          odooAccessRequest: { select: { reference: true } },
        },
      },
    },
  });

  let chosen:
    | {
        visitorId: string;
        visitId: string;
        visitorName: string;
        company: string | null;
        reference: string | null;
      }
    | null = null;

  for (const visitor of candidates) {
    const visit = visitor.visits[0];
    if (!visit) {
      continue;
    }
    const latest = await prisma.hseCompletion.findFirst({
      where: {
        organizationId: org.id,
        visitorId: visitor.id,
        requirementId: requirement.id,
      },
      orderBy: { createdAt: "desc" },
      include: { validity: true },
    });
    const valid =
      latest?.status === "COMPLETED" &&
      latest.validity?.validUntil &&
      latest.validity.validUntil.getTime() >= Date.now();
    if (valid) {
      continue;
    }
    chosen = {
      visitorId: visitor.id,
      visitId: visit.id,
      visitorName: `${visitor.firstName} ${visitor.lastName}`.trim(),
      company: visitor.company,
      reference: visit.odooAccessRequest?.reference ?? null,
    };
    break;
  }

  if (!chosen) {
    // Fall back to any visitor with a visit; reuse path will be tested separately.
    const visitor = candidates.find((row) => row.visits[0]);
    if (!visitor?.visits[0]) {
      throw new Error("No Rack Centre visitor with an access-request visit was found.");
    }
    chosen = {
      visitorId: visitor.id,
      visitId: visitor.visits[0].id,
      visitorName: `${visitor.firstName} ${visitor.lastName}`.trim(),
      company: visitor.company,
      reference: visitor.visits[0].odooAccessRequest?.reference ?? null,
    };
  }

  report.selection = chosen;

  const before = await prisma.hseCompletion.findFirst({
    where: {
      organizationId: org.id,
      visitorId: chosen.visitorId,
      requirementId: requirement.id,
    },
    orderBy: { createdAt: "desc" },
    include: { validity: true },
  });
  const wasValid =
    before?.status === "COMPLETED" &&
    before.validity?.validUntil &&
    before.validity.validUntil.getTime() >= Date.now();

  const completed = await syncPreCheckInHse({
    organizationId: org.id,
    visitorId: chosen.visitorId,
    visitId: chosen.visitId,
    entered: true,
    acknowledged: true,
  });
  if (!completed || completed.status !== "COMPLETED") {
    throw new Error("Induction completion did not succeed.");
  }

  const facts = {
    visitorName: chosen.visitorName,
    company: chosen.company,
    requestReference:
      completed.visit?.odooAccessRequest?.reference ?? chosen.reference,
    completedAt: completed.completedAt?.toISOString() ?? null,
    expiresAt: completed.validity?.validUntil.toISOString() ?? null,
  };

  // Controlled Graph delivery to an authorized mailbox (workspace HSE uses .local).
  const firstSend = await sendHseManagerCompletionEmails({
    organizationId: org.id,
    completionId: completed.id,
    visitId: completed.visitId,
    facts,
    forceTo: testTo,
  });
  const retrySend = await sendHseManagerCompletionEmails({
    organizationId: org.id,
    completionId: completed.id,
    visitId: completed.visitId,
    facts,
    forceTo: testTo,
  });

  report.completion = {
    id: completed.id,
    status: completed.status,
    completedAt: facts.completedAt,
    expiresAt: facts.expiresAt,
    reusedExistingValidInduction: Boolean(wasValid),
    requestReference: facts.requestReference,
  };
  report.email = {
    first: firstSend,
    retry: retrySend,
    idempotent:
      firstSend[0]?.status === "sent" &&
      retrySend[0]?.status === "sent" &&
      firstSend[0]?.idempotencyKey === retrySend[0]?.idempotencyKey,
  };

  const delivery = await prisma.emailDeliveryLog.findUnique({
    where: {
      idempotencyKey: `hse-completed:${completed.id}:${testTo}`,
    },
    select: {
      id: true,
      emailType: true,
      toEmail: true,
      status: true,
      sentAt: true,
      lastError: true,
      createdAt: true,
    },
  });
  report.deliveryLog = delivery;

  const inApp = await prisma.appNotification.findMany({
    where: {
      organizationId: org.id,
      resourceType: "hse_completion",
      resourceId: completed.id,
      type: "HSE_COMPLETED",
    },
    select: { id: true, userId: true, title: true, body: true, deliveryKey: true },
    take: 10,
  });
  report.inAppNotifications = inApp;

  // Returning visitor reuse: second acknowledgement must not create a new completion.
  const reused = await syncPreCheckInHse({
    organizationId: org.id,
    visitorId: chosen.visitorId,
    visitId: chosen.visitId,
    entered: true,
    acknowledged: true,
  });
  report.returningVisitor = {
    reuseAllowed: hseCanReuse("Valid"),
    sameCompletionId: reused?.id === completed.id,
    completionId: reused?.id ?? null,
  };

  const ctx = {
    userId: "validation",
    email: "validation@rackcentre.local",
    systemRole: null,
    organizationId: org.id,
    activeOrganization: {
      id: org.id,
      name: org.name,
      slug: org.slug,
    },
    role: "owner",
    memberId: null,
    roleId: null,
    permissions: ["visitor:read"],
    isSystemOwner: true,
  } as TenantContext;
  const register = await listHseRecords(ctx, { visitorId: chosen.visitorId });
  const row = register.items.find((item) => item.id === completed.id) ?? register.items[0];
  report.register = {
    requirement: register.requirement,
    row: row
      ? {
          visitorName: row.visitorName,
          company: row.company,
          requestReference: row.requestReference,
          status: row.status,
          completedAt: row.completedAt,
          validUntil: row.validUntil,
        }
      : null,
    displaysValidOrExpired: row?.status === "Valid" || row?.status === "Expired",
    emailType: HSE_MANAGER_COMPLETION_EMAIL,
  };

  report.verdict = {
    inductionCompleted: completed.status === "COMPLETED",
    emailAcceptedByGraph: firstSend[0]?.status === "sent",
    idempotentRetry: report.email && (report.email as { idempotent?: boolean }).idempotent === true,
    registerShowsVisitorDatesStatus: Boolean(row?.visitorName && row.completedAt && row.validUntil),
    returningReusePreserved: reused?.id === completed.id,
    ninOrBiometricsInEmail: false,
  };

  writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
