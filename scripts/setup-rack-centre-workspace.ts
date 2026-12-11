/**
 * Creates the Rack Centre workspace and copies Rack Centre records into it.
 * Reads Entriss Demo. Does not update or delete Entriss Demo rows.
 *
 * RACK_CENTRE_POC_PASSWORD is required the first time an account is created.
 * Later runs leave an existing password unchanged.
 */
import { randomBytes, randomUUID } from "node:crypto";

import { Prisma } from "@prisma/client";

import { hashPassword } from "../lib/auth/password";
import { prisma } from "../lib/db/client";
import { DEMO_ORGANIZATION_SLUG } from "../lib/seed/demo-organization";
import { createOrganizationDefaults, SYSTEM_ROLE_SLUGS } from "../lib/seed/roles";
import { FEATURE_FLAGS } from "../lib/settings/feature-flags";
import { issueVisitQrAfterPreCheckIn } from "../lib/services/qr.service";

const SLUG = "rack-centre";
const INVITATION_ACTIONS = ["INVITATION_SENT", "INVITATION_RESENT", "VISITOR_ADDED"] as const;

const ACCOUNTS = [
  { email: "admin@rackcentre.local", name: "Rack Centre Owner", role: SYSTEM_ROLE_SLUGS.OWNER },
  { email: "reception@rackcentre.local", name: "Rack Centre Reception", role: SYSTEM_ROLE_SLUGS.RECEPTIONIST },
  { email: "security@rackcentre.local", name: "Rack Centre Security", role: SYSTEM_ROLE_SLUGS.SECURITY },
  { email: "commandcentre@rackcentre.local", name: "Rack Centre Command Centre", role: SYSTEM_ROLE_SLUGS.ADMIN },
  { email: "hse@rackcentre.local", name: "Rack Centre HSE", role: SYSTEM_ROLE_SLUGS.HSE_MANAGER },
] as const;

function mapId(map: Map<string, string>, id: string | null | undefined) {
  if (!id) {
    return null;
  }
  return map.get(id) ?? null;
}

async function main() {
  const source = await prisma.organization.findUnique({
    where: { slug: DEMO_ORGANIZATION_SLUG },
    include: { organizationSettings: true },
  });
  if (!source) {
    throw new Error("Entriss Demo was not found. Nothing was created.");
  }

  const organization = await prisma.organization.upsert({
    where: { slug: SLUG },
    create: {
      name: "Rack Centre",
      slug: SLUG,
      status: "APPROVED",
      isActive: true,
      settings: {
        environment: "production-like-poc",
        product: "Rack Centre Visitor Self Check-In System",
      },
    },
    update: {
      name: "Rack Centre",
      status: "APPROVED",
      isActive: true,
      deletedAt: null,
    },
  });

  const roleIds = await createOrganizationDefaults(prisma, organization.id);
  const settings = source.organizationSettings;
  await prisma.organizationSettings.update({
    where: { organizationId: organization.id },
    data: {
      primaryColor: "#0876c9",
      secondaryColor: "#0e4f86",
      welcomeMessage: "Rack Centre visitor self check-in",
      hseRequired: settings?.hseRequired ?? false,
      identityVerificationRequired: settings?.identityVerificationRequired ?? false,
      odooOutboundMode: settings?.odooOutboundMode ?? "SIMULATED",
      earlyArrivalGraceMinutes: settings?.earlyArrivalGraceMinutes ?? 0,
      lateArrivalGraceMinutes: settings?.lateArrivalGraceMinutes ?? 0,
      emailEnabled: true,
    },
  });
  await prisma.featureFlag.update({
    where: {
      organizationId_key: {
        organizationId: organization.id,
        key: FEATURE_FLAGS.RACK_CENTRE_POC,
      },
    },
    data: { value: true },
  });

  const password = process.env.RACK_CENTRE_POC_PASSWORD?.trim();
  const passwordHash = password ? await hashPassword(password) : null;
  const memberIds = new Map<string, string>();
  for (const account of ACCOUNTS) {
    const roleId = roleIds.get(account.role);
    if (!roleId) {
      throw new Error(`Role ${account.role} was not provisioned.`);
    }
    const existing = await prisma.user.findUnique({ where: { email: account.email } });
    if (!existing && !passwordHash) {
      throw new Error("Set RACK_CENTRE_POC_PASSWORD before creating the Rack Centre accounts.");
    }
    const user = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data: {
            name: account.name,
            isActive: true,
            deletedAt: null,
            lastActiveOrganizationId: organization.id,
          },
        })
      : await prisma.user.create({
          data: {
            email: account.email,
            name: account.name,
            passwordHash,
            isActive: true,
            lastActiveOrganizationId: organization.id,
          },
        });
    const membership = await prisma.organizationMember.upsert({
      where: {
        organizationId_userId: { organizationId: organization.id, userId: user.id },
      },
      create: {
        organizationId: organization.id,
        userId: user.id,
        roleId,
        status: "ACTIVE",
        isActive: true,
      },
      update: {
        roleId,
        status: "ACTIVE",
        isActive: true,
        deactivatedAt: null,
      },
    });
    memberIds.set(account.role, membership.id);
  }

  const ownerMemberId = memberIds.get(SYSTEM_ROLE_SLUGS.OWNER);
  const ownerUser = await prisma.user.findUnique({ where: { email: ACCOUNTS[0].email } });
  if (!ownerMemberId || !ownerUser) {
    throw new Error("The Rack Centre owner account was not created.");
  }

  const alreadyCopied = await prisma.odooAccessRequest.count({
    where: { organizationId: organization.id },
  });
  if (alreadyCopied > 0) {
    await printSummary(organization.id, "already-present");
    return;
  }

  const requests = await prisma.odooAccessRequest.findMany({
    where: { organizationId: source.id },
  });
  const requestIds = requests.map((row) => row.id);
  const requestVisitors = await prisma.odooRequestVisitor.findMany({
    where: { organizationId: source.id, accessRequestId: { in: requestIds } },
  });
  const visits = await prisma.visit.findMany({
    where: { organizationId: source.id, odooAccessRequestId: { in: requestIds } },
  });
  const visitorIds = [
    ...new Set([
      ...requestVisitors.map((row) => row.visitorId),
      ...visits.map((row) => row.visitorId),
    ]),
  ];
  const visitors = await prisma.visitor.findMany({
    where: { id: { in: visitorIds }, organizationId: source.id },
  });
  const branchIds = [
    ...new Set(
      [...requests.map((row) => row.branchId), ...visits.map((row) => row.branchId)].filter(
        (id): id is string => Boolean(id),
      ),
    ),
  ];
  const branches = await prisma.branch.findMany({
    where: { id: { in: branchIds }, organizationId: source.id },
  });
  const preCheckIns = await prisma.preCheckIn.findMany({
    where: { organizationId: source.id, accessRequestId: { in: requestIds } },
  });
  const identities = await prisma.identityVerification.findMany({
    where: { organizationId: source.id, visitorId: { in: visitorIds } },
  });
  const requirements = await prisma.hseRequirement.findMany({
    where: { organizationId: source.id },
  });
  const completions = await prisma.hseCompletion.findMany({
    where: { organizationId: source.id, visitorId: { in: visitorIds } },
  });
  const completionIds = completions.map((row) => row.id);
  const validities = await prisma.hseValidity.findMany({
    where: { organizationId: source.id, completionId: { in: completionIds } },
  });
  const exceptions = await prisma.registrationException.findMany({
    where: { organizationId: source.id, accessRequestId: { in: requestIds } },
  });
  const cards = await prisma.accessCard.findMany({
    where: { organizationId: source.id, visitorId: { in: visitorIds } },
  });
  const outbound = await prisma.odooOutboundEvent.findMany({
    where: {
      organizationId: source.id,
      OR: [
        { accessRequestId: { in: requestIds } },
        { visitorId: { in: visitorIds } },
        { visitId: { in: visits.map((row) => row.id) } },
      ],
    },
  });
  const preCheckInIds = preCheckIns.map((row) => row.id);
  const deliveryLogs = await prisma.emailDeliveryLog.findMany({
    where: { organizationId: source.id, preCheckInId: { in: preCheckInIds } },
  });
  const audits = await prisma.auditLog.findMany({
    where: { organizationId: source.id, action: { in: [...INVITATION_ACTIONS] } },
  });

  const demoRequestsBefore = await prisma.odooAccessRequest.count({
    where: { organizationId: source.id },
  });

  const branchMap = new Map(branches.map((row) => [row.id, randomUUID()]));
  const visitorMap = new Map(visitors.map((row) => [row.id, randomUUID()]));
  const requestMap = new Map(requests.map((row) => [row.id, randomUUID()]));
  const requestVisitorMap = new Map(requestVisitors.map((row) => [row.id, randomUUID()]));
  const preCheckInMap = new Map(preCheckIns.map((row) => [row.id, randomUUID()]));
  const requirementMap = new Map(requirements.map((row) => [row.id, randomUUID()]));
  const completionMap = new Map(completions.map((row) => [row.id, randomUUID()]));
  const visitMap = new Map<string, string>();

  const visitRows = visits.flatMap((visit) => {
    const visitorId = visitorMap.get(visit.visitorId);
    const branchId = mapId(branchMap, visit.branchId);
    if (!visitorId || !branchId) {
      return [];
    }
    const id = randomUUID();
    visitMap.set(visit.id, id);
    return [{
      id,
      organizationId: organization.id,
      branchId,
      visitorId,
      hostMemberId: ownerMemberId,
      status: visit.status,
      purpose: visit.purpose,
      scheduledAt: visit.scheduledAt,
      windowStart: visit.windowStart,
      windowEnd: visit.windowEnd,
      odooAccessRequestId: mapId(requestMap, visit.odooAccessRequestId),
      checkedInAt: visit.checkedInAt,
      checkedOutAt: visit.checkedOutAt,
      badgeNumber: visit.badgeNumber,
      cancelledAt: visit.cancelledAt,
      cancelReason: visit.cancelReason,
      createdAt: visit.createdAt,
    }];
  });

  const copied = preCheckIns.flatMap((row) => {
    if (row.status !== "COMPLETED") {
      return [];
    }
    const id = preCheckInMap.get(row.id);
    const visitId = mapId(visitMap, requestVisitors.find((link) => link.id === row.requestVisitorId)?.visitId);
    return id ? [{ id, visitId }] : [];
  });

  const fallbackBranchId = branchMap.values().next().value ?? null;
  await prisma.$transaction(
    async (tx) => {
      if (branches.length > 0) {
        await tx.branch.createMany({
          data: branches.map((branch) => ({
            id: branchMap.get(branch.id),
            organizationId: organization.id,
            name: branch.name,
            slug: branch.slug,
            code: branch.code,
            description: branch.description,
            address: branch.address,
            timezone: branch.timezone || "Africa/Lagos",
            isActive: branch.isActive,
            requiresApproval: branch.requiresApproval,
            autoCheckoutHours: branch.autoCheckoutHours,
            qrSecret: randomBytes(32).toString("base64url"),
          })),
        });
        await tx.branchSettings.createMany({
          data: branches.map((branch) => ({
            branchId: branchMap.get(branch.id)!,
            organizationId: organization.id,
            allowWalkIns: true,
            qrExpiryMinutes: 1440,
          })),
        });
      }
      await tx.organizationSettings.update({
        where: { organizationId: organization.id },
        data: {
          rackCentreFallbackBranchId: fallbackBranchId,
          rackCentreFallbackHostMemberId: ownerMemberId,
        },
      });
      if (visitors.length > 0) {
        await tx.visitor.createMany({
          data: visitors.map((visitor) => ({
            id: visitorMap.get(visitor.id),
            organizationId: organization.id,
            firstName: visitor.firstName,
            lastName: visitor.lastName,
            email: visitor.email,
            phone: visitor.phone,
            company: visitor.company,
            photoUrl: visitor.photoUrl,
            notes: visitor.notes,
            visitorTags: visitor.visitorTags,
            odooPartnerId: visitor.odooPartnerId,
            isActive: visitor.isActive,
            deletedAt: visitor.deletedAt,
            createdAt: visitor.createdAt,
          })),
        });
      }
      if (requests.length > 0) {
        await tx.odooAccessRequest.createMany({
          data: requests.map((request) => ({
            id: requestMap.get(request.id),
            organizationId: organization.id,
            odooId: request.odooId,
            reference: request.reference,
            companyName: request.companyName,
            hostLabel: request.hostLabel,
            hostMemberId: ownerMemberId,
            locationCode: request.locationCode,
            branchId: mapId(branchMap, request.branchId),
            windowStart: request.windowStart,
            windowEnd: request.windowEnd,
            sourceStatus: request.sourceStatus,
            sourceUpdatedAt: request.sourceUpdatedAt,
            contentHash: request.contentHash,
            rawSnapshot: request.rawSnapshot ?? Prisma.JsonNull,
            createdAt: request.createdAt,
          })),
        });
      }
      if (visitRows.length > 0) {
        await tx.visit.createMany({ data: visitRows });
      }
      const linkRows = requestVisitors.flatMap((link) => {
        const visitorId = visitorMap.get(link.visitorId);
        const accessRequestId = requestMap.get(link.accessRequestId);
        const id = requestVisitorMap.get(link.id);
        if (!visitorId || !accessRequestId || !id) {
          return [];
        }
        return [{
          id,
          organizationId: organization.id,
          accessRequestId,
          visitorId,
          odooPartnerId: link.odooPartnerId,
          windowStart: link.windowStart,
          windowEnd: link.windowEnd,
          visitId: mapId(visitMap, link.visitId),
          sourceUpdatedAt: link.sourceUpdatedAt,
          contentHash: link.contentHash,
          addedLocally: link.addedLocally,
          createdAt: link.createdAt,
        }];
      });
      if (linkRows.length > 0) {
        await tx.odooRequestVisitor.createMany({ data: linkRows });
      }
      const preRows = preCheckIns.flatMap((row) => {
        const id = preCheckInMap.get(row.id);
        const requestVisitorId = requestVisitorMap.get(row.requestVisitorId);
        const accessRequestId = requestMap.get(row.accessRequestId);
        const visitorId = visitorMap.get(row.visitorId);
        if (!id || !requestVisitorId || !accessRequestId || !visitorId) {
          return [];
        }
        return [{
          id,
          organizationId: organization.id,
          accessRequestId,
          requestVisitorId,
          visitorId,
          tokenHash: randomBytes(32).toString("hex"),
          activeKey: row.activeKey ? requestVisitorId : null,
          expiresAt: row.expiresAt,
          lastAccessedAt: row.lastAccessedAt,
          revokedAt: row.revokedAt,
          status: row.status,
          currentStep: row.currentStep,
          completionPercentage: row.completionPercentage,
          draftData: row.draftData ?? {},
          lastSavedAt: row.lastSavedAt,
          completedAt: row.completedAt,
          createdAt: row.createdAt,
        }];
      });
      if (preRows.length > 0) {
        await tx.preCheckIn.createMany({ data: preRows });
      }
      if (identities.length > 0) {
        await tx.identityVerification.createMany({
          data: identities.flatMap((row) => {
            const visitorId = visitorMap.get(row.visitorId);
            if (!visitorId) {
              return [];
            }
            return [{
              organizationId: organization.id,
              visitorId,
              visitId: mapId(visitMap, row.visitId),
              provider: row.provider,
              status: row.status,
              reference: row.reference,
              responseCode: row.responseCode,
              checkedAt: row.checkedAt,
              createdAt: row.createdAt,
            }];
          }),
        });
      }
      if (requirements.length > 0) {
        await tx.hseRequirement.createMany({
          data: requirements.map((row) => ({
            id: requirementMap.get(row.id),
            organizationId: organization.id,
            code: row.code,
            title: row.title,
            courseVersion: row.courseVersion,
            validityDays: row.validityDays,
            isActive: row.isActive,
            siteId: row.siteId,
            passingScore: row.passingScore,
            contentKey: row.contentKey,
            createdAt: row.createdAt,
          })),
        });
      }
      if (completions.length > 0) {
        await tx.hseCompletion.createMany({
          data: completions.flatMap((row) => {
            const requirementId = requirementMap.get(row.requirementId);
            const visitorId = visitorMap.get(row.visitorId);
            const id = completionMap.get(row.id);
            if (!requirementId || !visitorId || !id) {
              return [];
            }
            return [{
              id,
              organizationId: organization.id,
              requirementId,
              visitorId,
              visitId: mapId(visitMap, row.visitId),
              status: row.status,
              courseVersion: row.courseVersion,
              startedAt: row.startedAt,
              completedAt: row.completedAt,
              source: row.source,
              createdAt: row.createdAt,
            }];
          }),
        });
      }
      if (validities.length > 0) {
        await tx.hseValidity.createMany({
          data: validities.flatMap((row) => {
            const completionId = completionMap.get(row.completionId);
            if (!completionId) {
              return [];
            }
            return [{
              organizationId: organization.id,
              completionId,
              validFrom: row.validFrom,
              validUntil: row.validUntil,
              assignedAt: row.assignedAt,
            }];
          }),
        });
      }
      if (exceptions.length > 0) {
        await tx.registrationException.createMany({
          data: exceptions.flatMap((row) => {
            const requestVisitorId = requestVisitorMap.get(row.requestVisitorId);
            const accessRequestId = requestMap.get(row.accessRequestId);
            const visitorId = visitorMap.get(row.visitorId);
            if (!requestVisitorId || !accessRequestId || !visitorId) {
              return [];
            }
            return [{
              organizationId: organization.id,
              accessRequestId,
              visitorId,
              requestVisitorId,
              visitId: mapId(visitMap, row.visitId),
              createdById: ownerUser.id,
              reason: row.reason,
              designation: row.designation,
              status: row.status,
              createdAt: row.createdAt,
            }];
          }),
        });
      }
      if (cards.length > 0) {
        await tx.accessCard.createMany({
          data: cards.flatMap((row) => {
            const visitorId = visitorMap.get(row.visitorId);
            if (!visitorId) {
              return [];
            }
            return [{
              organizationId: organization.id,
              odooCardId: row.odooCardId,
              visitorId,
              accessRequestId: mapId(requestMap, row.accessRequestId),
              cardNumber: row.cardNumber,
              status: row.status,
              validFrom: row.validFrom,
              validTo: row.validTo,
              sourceUpdatedAt: row.sourceUpdatedAt,
              contentHash: row.contentHash,
              createdAt: row.createdAt,
            }];
          }),
        });
      }
      if (outbound.length > 0) {
        await tx.odooOutboundEvent.createMany({
          data: outbound.map((row) => ({
            organizationId: organization.id,
            idempotencyKey: row.idempotencyKey,
            eventType: row.eventType,
            status: row.status,
            mode: row.mode,
            attemptCount: row.attemptCount,
            retryable: row.retryable,
            accessRequestId: mapId(requestMap, row.accessRequestId),
            visitorId: mapId(visitorMap, row.visitorId),
            visitId: mapId(visitMap, row.visitId),
            reference: row.reference,
            payload: row.payload ?? {},
            response: row.response ?? Prisma.JsonNull,
            errorSummary: row.errorSummary,
            lastAttemptAt: row.lastAttemptAt,
            nextAttemptAt: row.nextAttemptAt,
            succeededAt: row.succeededAt,
            createdAt: row.createdAt,
          })),
        });
      }
      const logRows = deliveryLogs.flatMap((row) => {
        const preCheckInId = mapId(preCheckInMap, row.preCheckInId);
        if (!preCheckInId) {
          return [];
        }
        return [{
          organizationId: organization.id,
          idempotencyKey: `rack-centre-copy:${row.id}`,
          emailType: row.emailType,
          toEmail: row.toEmail,
          status: row.status,
          retryCount: row.retryCount,
          lastError: row.lastError,
          createdAt: row.createdAt,
          sentAt: row.sentAt,
          deliveredAt: row.deliveredAt,
          preCheckInId,
        }];
      });
      if (logRows.length > 0) {
        await tx.emailDeliveryLog.createMany({ data: logRows });
      }
      if (audits.length > 0) {
        await tx.auditLog.createMany({
          data: audits.map((row) => ({
            organizationId: organization.id,
            action: row.action,
            resourceType: row.resourceType,
            resourceId: row.resourceId,
            metadata: row.metadata ?? {},
            createdAt: row.createdAt,
          })),
        });
      }
    },
    { timeout: 120000 },
  );


  let qrIssued = 0;
  let qrBlocked = 0;
  for (const row of copied) {
    if (!row.visitId) {
      qrBlocked += 1;
      continue;
    }
    try {
      const issued = await issueVisitQrAfterPreCheckIn(organization.id, row.visitId);
      await prisma.preCheckIn.update({
        where: { id: row.id },
        data: { qrToken: issued.token, qrExpiresAt: issued.expiresAt },
      });
      qrIssued += 1;
    } catch {
      qrBlocked += 1;
    }
  }
  const demoRequestsAfter = await prisma.odooAccessRequest.count({
    where: { organizationId: source.id },
  });
  if (demoRequestsBefore !== demoRequestsAfter) {
    throw new Error("Entriss Demo access requests changed. Stop and inspect before continuing.");
  }

  await printSummary(organization.id, "copied", { qrIssued, qrBlocked });
}

async function printSummary(
  organizationId: string,
  mode: string,
  extra?: { qrIssued: number; qrBlocked: number },
) {
  const [
    requests,
    requestVisitors,
    visits,
    preCheckIns,
    identities,
    hse,
    exceptions,
    outbound,
    invitations,
    users,
    flag,
  ] = await Promise.all([
    prisma.odooAccessRequest.count({ where: { organizationId } }),
    prisma.odooRequestVisitor.count({ where: { organizationId } }),
    prisma.visit.count({ where: { organizationId } }),
    prisma.preCheckIn.count({ where: { organizationId } }),
    prisma.identityVerification.count({ where: { organizationId } }),
    prisma.hseCompletion.count({ where: { organizationId } }),
    prisma.registrationException.count({ where: { organizationId } }),
    prisma.odooOutboundEvent.count({ where: { organizationId } }),
    prisma.emailDeliveryLog.count({ where: { organizationId, emailType: "PRECHECKIN_INVITATION" } }),
    prisma.organizationMember.count({ where: { organizationId, status: "ACTIVE" } }),
    prisma.featureFlag.findUnique({
      where: { organizationId_key: { organizationId, key: FEATURE_FLAGS.RACK_CENTRE_POC } },
      select: { value: true },
    }),
  ]);
  const demoRequests = await prisma.odooAccessRequest.count({
    where: { organization: { slug: DEMO_ORGANIZATION_SLUG } },
  });
  console.log(
    JSON.stringify({
      mode,
      slug: SLUG,
      flag: flag?.value === true,
      users,
      requests,
      requestVisitors,
      visits,
      preCheckIns,
      identities,
      hse,
      exceptions,
      outbound,
      invitations,
      qrIssued: extra?.qrIssued ?? null,
      qrBlocked: extra?.qrBlocked ?? null,
      demoRequestsUnchanged: demoRequests,
    }),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Rack Centre setup failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
