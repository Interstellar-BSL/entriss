import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import {
  EARLY_ARRIVAL_AUDIT,
  EXPIRED_ACCESS_AUDIT,
  evaluateAccessWindow,
  lagosDayStart,
  type AccessWindowResult,
} from "@/lib/rack-centre/access-window";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import { PolicyError } from "@/lib/server/errors/policy.errors";
import type { TenantContext } from "@/lib/tenant/tenant-context";

export interface ArrivalWindowTarget {
  visitId: string;
  visitorId: string;
  odooAccessRequestId: string | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  timeZone?: string | null;
}

async function graceMinutes(organizationId: string) {
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId },
    select: {
      earlyArrivalGraceMinutes: true,
      lateArrivalGraceMinutes: true,
    },
  });
  return {
    earlyGraceMinutes: settings?.earlyArrivalGraceMinutes ?? 0,
    lateGraceMinutes: settings?.lateArrivalGraceMinutes ?? 0,
  };
}

async function resolveWindow(target: ArrivalWindowTarget) {
  const linkSelect = {
    windowStart: true,
    windowEnd: true,
    accessRequest: {
      select: { windowStart: true, windowEnd: true },
    },
  } as const;
  const byVisit = await prisma.odooRequestVisitor.findFirst({
    where: { visitId: target.visitId },
    select: linkSelect,
  });
  const link = byVisit ?? (target.odooAccessRequestId
    ? await prisma.odooRequestVisitor.findFirst({
        where: {
          accessRequestId: target.odooAccessRequestId,
          visitorId: target.visitorId,
        },
        select: linkSelect,
      })
    : null);

  const requestWindow = target.odooAccessRequestId
    ? link?.accessRequest ?? await prisma.odooAccessRequest.findUnique({
        where: { id: target.odooAccessRequestId },
        select: { windowStart: true, windowEnd: true },
      })
    : link?.accessRequest;

  const start = link?.windowStart ?? target.windowStart ?? requestWindow?.windowStart ?? null;
  const end = link?.windowEnd ?? target.windowEnd ?? requestWindow?.windowEnd ?? null;
  if (!start || !end) {
    return null;
  }
  return { windowStart: start, windowEnd: end, rackLinked: Boolean(link || target.odooAccessRequestId) };
}

export async function evaluateVisitArrival(
  organizationId: string,
  target: ArrivalWindowTarget,
  now = new Date(),
): Promise<AccessWindowResult | null> {
  const enabled = await isRackCentrePocEnabled(organizationId);
  if (!enabled) {
    return null;
  }

  const window = await resolveWindow(target);
  if (!window || !window.rackLinked) {
    return null;
  }

  const grace = await graceMinutes(organizationId);
  return evaluateAccessWindow({
    now,
    windowStart: window.windowStart,
    windowEnd: window.windowEnd,
    ...grace,
    timeZone: target.timeZone || undefined,
  });
}

export async function assertVisitArrivalAllowed(
  ctx: TenantContext,
  target: ArrivalWindowTarget,
  meta?: { ipAddress?: string | null; userAgent?: string | null },
  now = new Date(),
) {
  const decision = await evaluateVisitArrival(ctx.organizationId, target, now);
  if (!decision || decision.allowed) {
    return;
  }

  try {
    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: decision.auditAction,
      resourceType: "Visit",
      resourceId: target.visitId,
      metadata: {
        visitorId: target.visitorId,
        attemptedAt: now.toISOString(),
        effectiveStart: decision.effectiveStart.toISOString(),
        effectiveEnd: decision.effectiveEnd.toISOString(),
      },
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    });
  } catch (error) {
    console.error("[access-window] audit write failed", error);
  }

  throw new PolicyError(decision.code, decision.message);
}

export async function countAccessWindowAttempts(organizationId: string, now = new Date()) {
  const grouped = await prisma.auditLog.groupBy({
    by: ["action"],
    where: {
      organizationId,
      createdAt: { gte: lagosDayStart(now) },
      action: { in: [EARLY_ARRIVAL_AUDIT, EXPIRED_ACCESS_AUDIT] },
    },
    _count: { _all: true },
  });

  const countFor = (action: string) =>
    grouped.find((row) => row.action === action)?._count._all ?? 0;

  return {
    early: countFor(EARLY_ARRIVAL_AUDIT),
    expired: countFor(EXPIRED_ACCESS_AUDIT),
  };
}
