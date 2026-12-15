import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import {
  HSE_AUDIT,
  HSE_CHECK_IN_MESSAGE,
  HSE_COURSE_VERSION,
  HSE_REQUIREMENT_CODE,
  HSE_REQUIREMENT_TITLE,
  HSE_VALIDITY_DAYS,
  addValidityDays,
  hseAllowsCheckIn,
  hseCompletionNotice,
  hseDisplayStatus,
  type HseDisplayStatus,
  type HseStoredStatus,
} from "@/lib/rack-centre/hse";
import { sendHseManagerCompletionEmails } from "@/lib/rack-centre/hse-manager-email";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { recordVisitEvent } from "@/lib/services/internal/visit-events";
import { PolicyError } from "@/lib/server/errors/policy.errors";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

function parseFilterDate(value: string | undefined, endOfDay: boolean) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  if (endOfDay && value.length <= 10) {
    date.setUTCHours(23, 59, 59, 999);
  }
  return date;
}

const completionInclude = {
  validity: true,
  requirement: { select: { title: true, courseVersion: true, validityDays: true } },
  visitor: { select: { firstName: true, lastName: true, company: true, email: true } },
  completedBy: { select: { name: true } },
  visit: { select: { odooAccessRequest: { select: { reference: true } } } },
} as const;

export interface HseRecordView {
  id: string;
  visitorId: string;
  visitorName: string;
  company: string | null;
  visitId: string | null;
  requestReference: string | null;
  status: HseDisplayStatus;
  courseVersion: string;
  title: string;
  completedAt: string | null;
  validUntil: string | null;
  completedBy: string | null;
  source: string;
}

export interface HseListResult {
  requirement: {
    title: string;
    courseVersion: string;
    validityDays: number;
  };
  counts: {
    pending: number;
    completed: number;
    expired: number;
    expiringSoon: number;
    active: number;
  };
  items: HseRecordView[];
}

export async function ensureSiteInduction(organizationId: string) {
  return prisma.hseRequirement.upsert({
    where: {
      organizationId_code: { organizationId, code: HSE_REQUIREMENT_CODE },
    },
    update: {},
    create: {
      organizationId,
      code: HSE_REQUIREMENT_CODE,
      title: HSE_REQUIREMENT_TITLE,
      courseVersion: HSE_COURSE_VERSION,
      validityDays: HSE_VALIDITY_DAYS,
    },
  });
}

async function latestCompletion(organizationId: string, visitorId: string, requirementId: string) {
  return prisma.hseCompletion.findFirst({
    where: { organizationId, visitorId, requirementId },
    orderBy: { createdAt: "desc" },
    include: completionInclude,
  });
}

function personName(visitor: { firstName: string; lastName: string }) {
  return `${visitor.firstName} ${visitor.lastName}`.trim();
}

function sourceLabel(source: string) {
  switch (source) {
    case "PRE_CHECK_IN":
      return "Pre-check-in";
    case "STAFF":
      return "Staff";
    case "OVERRIDE":
      return "Override";
    default:
      return "System";
  }
}

function toView(
  row: NonNullable<Awaited<ReturnType<typeof latestCompletion>>>,
  now: Date,
): HseRecordView {
  return {
    id: row.id,
    visitorId: row.visitorId,
    visitorName: personName(row.visitor),
    company: row.visitor.company,
    visitId: row.visitId,
    requestReference: row.visit?.odooAccessRequest?.reference ?? null,
    status: hseDisplayStatus({
      status: row.status,
      validUntil: row.validity?.validUntil ?? null,
      now,
    }),
    courseVersion: row.courseVersion,
    title: row.requirement.title,
    completedAt: row.completedAt?.toISOString() ?? null,
    validUntil: row.validity?.validUntil.toISOString() ?? null,
    completedBy: row.completedBy?.name ?? (row.source === "PRE_CHECK_IN" ? "Visitor" : null),
    source: sourceLabel(row.source),
  };
}

type CompletionFacts = {
  visitorName: string;
  company: string | null;
  requestReference: string | null;
  completedAt: string | null;
  expiresAt: string | null;
};

async function auditHse(input: {
  organizationId: string;
  actorId?: string | null;
  action: string;
  completionId: string;
  visitorId: string;
  visitId: string | null;
  courseVersion: string;
  reason?: string | null;
  eventType: string;
  facts?: CompletionFacts;
}) {
  const facts = input.facts ?? null;
  await writeAuditLog({
    organizationId: input.organizationId,
    actorId: input.actorId ?? null,
    action: input.action,
    resourceType: "hse_completion",
    resourceId: input.completionId,
    metadata: {
      visitorId: input.visitorId,
      visitId: input.visitId,
      courseVersion: input.courseVersion,
      reason: input.reason ?? null,
      visitorName: facts?.visitorName ?? null,
      company: facts?.company ?? null,
      requestReference: facts?.requestReference ?? null,
      completedAt: facts?.completedAt ?? null,
      expiresAt: facts?.expiresAt ?? null,
    },
  });
  if (input.visitId) {
    await recordVisitEvent(
      input.organizationId,
      input.visitId,
      input.eventType,
      {
        completionId: input.completionId,
        courseVersion: input.courseVersion,
        reason: input.reason ?? null,
        visitorName: facts?.visitorName ?? null,
        company: facts?.company ?? null,
        requestReference: facts?.requestReference ?? null,
        completedAt: facts?.completedAt ?? null,
        expiresAt: facts?.expiresAt ?? null,
      },
      input.actorId ?? undefined,
    );
  }
}

function completionFacts(
  row: NonNullable<Awaited<ReturnType<typeof latestCompletion>>>,
): CompletionFacts {
  return {
    visitorName: personName(row.visitor),
    company: row.visitor.company,
    requestReference: row.visit?.odooAccessRequest?.reference ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    expiresAt: row.validity?.validUntil.toISOString() ?? null,
  };
}

async function notifyHseManagers(
  organizationId: string,
  completionId: string,
  facts: CompletionFacts,
  visitId: string | null,
) {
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
    select: { userId: true, role: { select: { name: true, slug: true } } },
  });
  const namedHse = members.filter(
    (member) => /hse/i.test(member.role.name) || /hse/i.test(member.role.slug),
  );
  const recipients = namedHse.length > 0 ? namedHse : members;
  const userIds = [...new Set(recipients.map((member) => member.userId))];
  if (userIds.length > 0) {
    const notice = hseCompletionNotice(facts);
    await prisma.appNotification.createMany({
      data: userIds.map((userId) => ({
        organizationId,
        userId,
        type: "HSE_COMPLETED",
        category: "system",
        title: notice.title,
        body: notice.body,
        resourceType: "hse_completion",
        resourceId: completionId,
        deliveryKey: `hse-completed:${completionId}:${userId}`,
      })),
      skipDuplicates: true,
    });
  }
  await sendHseManagerCompletionEmails({
    organizationId,
    completionId,
    visitId,
    facts,
  });
  return userIds;
}

export async function expireDueHse(organizationId: string, now = new Date()) {
  const due = await prisma.hseCompletion.findMany({
    where: {
      organizationId,
      status: "COMPLETED",
      validity: { validUntil: { lt: now } },
    },
    select: { id: true, visitorId: true, visitId: true, courseVersion: true },
    take: 100,
  });
  for (const row of due) {
    await prisma.hseCompletion.update({
      where: { id: row.id },
      data: { status: "EXPIRED" },
    });
    await auditHse({
      organizationId,
      action: HSE_AUDIT.expired,
      completionId: row.id,
      visitorId: row.visitorId,
      visitId: row.visitId,
      courseVersion: row.courseVersion,
      eventType: "hse.expired",
    });
  }
}

export async function syncPreCheckInHse(input: {
  organizationId: string;
  visitorId: string;
  visitId: string | null;
  entered: boolean;
  acknowledged: boolean;
}) {
  if (!input.entered && !input.acknowledged) {
    return null;
  }
  const requirement = await ensureSiteInduction(input.organizationId);
  const now = new Date();
  let current = await latestCompletion(input.organizationId, input.visitorId, requirement.id);
  const stillValid =
    current &&
    hseDisplayStatus({
      status: current.status,
      validUntil: current.validity?.validUntil ?? null,
      now,
    }) === "Valid";
  if (stillValid) {
    return current;
  }

  if (!current || current.status === "COMPLETED" || current.status === "EXPIRED") {
    current = await prisma.hseCompletion.create({
      data: {
        organizationId: input.organizationId,
        requirementId: requirement.id,
        visitorId: input.visitorId,
        visitId: input.visitId,
        status: "IN_PROGRESS",
        courseVersion: requirement.courseVersion,
        startedAt: now,
        source: "PRE_CHECK_IN",
      },
      include: completionInclude,
    });
    await auditHse({
      organizationId: input.organizationId,
      action: HSE_AUDIT.started,
      completionId: current.id,
      visitorId: input.visitorId,
      visitId: input.visitId,
      courseVersion: requirement.courseVersion,
      eventType: "hse.started",
    });
  } else if (current.status === "NOT_STARTED") {
    current = await prisma.hseCompletion.update({
      where: { id: current.id },
      data: { status: "IN_PROGRESS", startedAt: now, visitId: input.visitId ?? current.visitId },
      include: completionInclude,
    });
    await auditHse({
      organizationId: input.organizationId,
      action: HSE_AUDIT.started,
      completionId: current.id,
      visitorId: input.visitorId,
      visitId: input.visitId,
      courseVersion: current.courseVersion,
      eventType: "hse.started",
    });
  }

  if (!input.acknowledged || !current) {
    return current;
  }

  const validUntil = addValidityDays(now, requirement.validityDays);
  const completed = await prisma.hseCompletion.update({
    where: { id: current.id },
    data: {
      status: "COMPLETED",
      completedAt: now,
      visitId: input.visitId ?? current.visitId,
      validity: {
        create: {
          organizationId: input.organizationId,
          validFrom: now,
          validUntil,
        },
      },
    },
    include: completionInclude,
  });
  const facts = completionFacts(completed);
  await auditHse({
    organizationId: input.organizationId,
    action: HSE_AUDIT.completed,
    completionId: completed.id,
    visitorId: input.visitorId,
    visitId: completed.visitId,
    courseVersion: completed.courseVersion,
    eventType: "hse.completed",
    facts,
  });
  await notifyHseManagers(input.organizationId, completed.id, facts, completed.visitId);
  return completed;
}

export async function visitorHseSnapshot(organizationId: string, visitorId: string, now = new Date()) {
  const requirement = await ensureSiteInduction(organizationId);
  const current = await latestCompletion(organizationId, visitorId, requirement.id);
  if (!current) {
    return {
      status: "Not started" as HseDisplayStatus,
      title: requirement.title,
      courseVersion: requirement.courseVersion,
      validityDays: requirement.validityDays,
      completedAt: null,
      validUntil: null,
    };
  }
  const view = toView(current, now);
  return {
    status: view.status,
    title: view.title,
    courseVersion: view.courseVersion,
    validityDays: requirement.validityDays,
    completedAt: view.completedAt,
    validUntil: view.validUntil,
  };
}

async function hseRequired(organizationId: string) {
  const enabled = await isRackCentrePocEnabled(organizationId);
  if (!enabled) {
    return false;
  }
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId },
    select: { hseRequired: true },
  });
  return settings?.hseRequired ?? false;
}

export async function assertHseForCheckIn(
  ctx: TenantContext,
  target: { visitId: string; visitorId: string },
  now = new Date(),
) {
  const required = await hseRequired(ctx.organizationId);
  if (!required) {
    return;
  }
  await expireDueHse(ctx.organizationId, now);
  const requirement = await ensureSiteInduction(ctx.organizationId);
  const current = await latestCompletion(ctx.organizationId, target.visitorId, requirement.id);
  const allowed = hseAllowsCheckIn({
    required: true,
    status: (current?.status as HseStoredStatus | undefined) ?? null,
    validUntil: current?.validity?.validUntil ?? null,
    now,
  });
  if (!allowed) {
    throw new PolicyError("HSE_REQUIRED", HSE_CHECK_IN_MESSAGE);
  }
}

export async function noteHseOverride(
  ctx: TenantContext,
  target: { visitId: string; visitorId: string; reason: string },
  now = new Date(),
) {
  const required = await hseRequired(ctx.organizationId);
  if (!required) {
    return;
  }
  const requirement = await ensureSiteInduction(ctx.organizationId);
  const current = await latestCompletion(ctx.organizationId, target.visitorId, requirement.id);
  const allowed = hseAllowsCheckIn({
    required: true,
    status: (current?.status as HseStoredStatus | undefined) ?? null,
    validUntil: current?.validity?.validUntil ?? null,
    now,
  });
  if (allowed) {
    return;
  }
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: HSE_AUDIT.override,
    resourceType: "Visit",
    resourceId: target.visitId,
    metadata: {
      visitorId: target.visitorId,
      reason: target.reason,
      completionId: current?.id ?? null,
    },
  });
  await recordVisitEvent(
    ctx.organizationId,
    target.visitId,
    "hse.override",
    { reason: target.reason, completionId: current?.id ?? null },
    ctx.userId,
  );
}

export async function listHseRecords(
  ctx: TenantContext,
  query: {
    visitor?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
    visitorId?: string;
  },
): Promise<HseListResult> {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);
  const now = new Date();
  await expireDueHse(ctx.organizationId, now);
  const requirement = await ensureSiteInduction(ctx.organizationId);
  const from = parseFilterDate(query.dateFrom, false);
  const to = parseFilterDate(query.dateTo, true);
  const visitor = query.visitor?.trim();

  const rows = await prisma.hseCompletion.findMany({
    where: {
      organizationId: ctx.organizationId,
      requirementId: requirement.id,
      ...(query.visitorId ? { visitorId: query.visitorId } : {}),
      ...(visitor
        ? {
            AND: visitor
              .split(/\s+/)
              .filter(Boolean)
              .map((token) => ({
                visitor: {
                  OR: [
                    { firstName: { contains: token, mode: "insensitive" as const } },
                    { lastName: { contains: token, mode: "insensitive" as const } },
                    { company: { contains: token, mode: "insensitive" as const } },
                  ],
                },
              })),
          }
        : {}),
      ...(from || to
        ? {
            OR: [
              { completedAt: { gte: from ?? undefined, lte: to ?? undefined } },
              {
                AND: [
                  { completedAt: null },
                  { createdAt: { gte: from ?? undefined, lte: to ?? undefined } },
                ],
              },
            ],
          }
        : {}),
    },
    include: completionInclude,
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const items = rows
    .map((row) => toView(row, now))
    .filter((item) => !query.status || item.status === query.status);
  const metrics = await countHseMetrics(ctx.organizationId, now);
  const counts = {
    pending: metrics.pending,
    completed: metrics.active,
    expired: metrics.expired,
    expiringSoon: metrics.expiringSoon,
    active: metrics.active,
  };

  return {
    requirement: {
      title: requirement.title,
      courseVersion: requirement.courseVersion,
      validityDays: requirement.validityDays,
    },
    counts,
    items,
  };
}

export function hseRecordsToCsv(items: HseRecordView[]) {
  const header = [
    "Visitor",
    "Company",
    "Request",
    "Status",
    "Completed",
    "Valid until",
    "Version",
    "Source",
  ];
  const lines = [header.join(",")];
  for (const row of items) {
    lines.push(
      [
        row.visitorName,
        row.company ?? "",
        row.requestReference ?? "",
        row.status,
        row.completedAt ?? "",
        row.validUntil ?? "",
        row.courseVersion,
        row.source,
      ]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(","),
    );
  }
  return lines.join("\n");
}

export async function countHseMetrics(organizationId: string, now = new Date()) {
  await expireDueHse(organizationId, now);
  const requirement = await ensureSiteInduction(organizationId);
  const horizon = new Date(now.getTime());
  horizon.setUTCDate(horizon.getUTCDate() + 30);
  const [pending, active, expired, expiringSoon] = await Promise.all([
    prisma.hseCompletion.count({
      where: {
        organizationId,
        requirementId: requirement.id,
        status: { in: ["NOT_STARTED", "IN_PROGRESS"] },
      },
    }),
    prisma.hseCompletion.count({
      where: {
        organizationId,
        requirementId: requirement.id,
        status: "COMPLETED",
        validity: { validUntil: { gte: now } },
      },
    }),
    prisma.hseCompletion.count({
      where: {
        organizationId,
        requirementId: requirement.id,
        OR: [
          { status: "EXPIRED" },
          { status: "COMPLETED", validity: { validUntil: { lt: now } } },
        ],
      },
    }),
    prisma.hseCompletion.count({
      where: {
        organizationId,
        requirementId: requirement.id,
        status: "COMPLETED",
        validity: { validUntil: { gte: now, lte: horizon } },
      },
    }),
  ]);
  return { pending, active, expired, expiringSoon };
}
