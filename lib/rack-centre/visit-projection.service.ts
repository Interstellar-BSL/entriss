import { randomUUID } from "node:crypto";

import { Prisma, VisitStatus } from "@prisma/client";

import { invalidateAnalyticsOnVisitChange } from "@/lib/analytics/cache/cache-invalidation";
import { triggerSnapshotRebuild } from "@/lib/analytics/snapshots/snapshot-rebuild";
import { prisma } from "@/lib/db/client";
import {
  decideVisitProjection,
  projectionPurpose,
  type BranchCandidate,
  type HostCandidate,
} from "@/lib/rack-centre/visit-projection";

const OPEN_STATUSES: VisitStatus[] = [VisitStatus.PENDING, VisitStatus.APPROVED];
const PAGE_SIZE = 100;

export interface VisitProjectionSummary {
  created: number;
  updated: number;
  unchanged: number;
  blocked: number;
  reasons: string[];
}

interface ProjectionContext {
  branches: BranchCandidate[];
  hosts: HostCandidate[];
  fallbackBranchId: string | null;
  fallbackHostMemberId: string | null;
}

async function loadProjectionContext(organizationId: string): Promise<ProjectionContext> {
  const [branches, members, settings] = await Promise.all([
    prisma.branch.findMany({
      where: { organizationId, isActive: true, deletedAt: null },
      select: { id: true, code: true, slug: true, name: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.organizationMember.findMany({
      where: {
        organizationId,
        isActive: true,
        deactivatedAt: null,
        status: "ACTIVE",
      },
      select: { id: true, user: { select: { name: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.organizationSettings.findUnique({
      where: { organizationId },
      select: {
        rackCentreFallbackBranchId: true,
        rackCentreFallbackHostMemberId: true,
      },
    }),
  ]);

  return {
    branches,
    hosts: members.map((member) => ({ id: member.id, name: member.user.name })),
    fallbackBranchId: settings?.rackCentreFallbackBranchId ?? null,
    fallbackHostMemberId: settings?.rackCentreFallbackHostMemberId ?? null,
  };
}

function remember(reasons: string[], reason: string) {
  if (!reasons.includes(reason) && reasons.length < 8) {
    reasons.push(reason);
  }
}

export async function projectRequestVisitor(
  organizationId: string,
  requestVisitorId: string,
): Promise<{ visitId: string | null; reason: string | null }> {
  const summary = await backfillRackCentreVisits(organizationId, requestVisitorId);
  if (summary.created + summary.updated + summary.unchanged > 0) {
    const link = await prisma.odooRequestVisitor.findFirst({
      where: { id: requestVisitorId, organizationId },
      select: { visitId: true },
    });
    return { visitId: link?.visitId ?? null, reason: null };
  }
  return { visitId: null, reason: summary.reasons[0] ?? "This visitor could not be projected onto a visit." };
}

export async function backfillRackCentreVisits(
  organizationId: string,
  requestVisitorId?: string,
): Promise<VisitProjectionSummary> {
  const context = await loadProjectionContext(organizationId);
  const summary: VisitProjectionSummary = {
    created: 0,
    updated: 0,
    unchanged: 0,
    blocked: 0,
    reasons: [],
  };

  if (!requestVisitorId) {
    await prisma.visit.deleteMany({
      where: {
        organizationId,
        odooAccessRequestId: { not: null },
        status: VisitStatus.APPROVED,
        checkedInAt: null,
        odooRequestVisitor: null,
      },
    });
  }

  const pending: Array<{ linkId: string; data: Prisma.VisitCreateManyInput }> = [];
  const flush = async () => {
    if (pending.length === 0) {
      return;
    }
    const batch = pending.splice(0, pending.length);
    await prisma.$transaction(async (tx) => {
      await tx.visit.createMany({ data: batch.map((row) => row.data) });
      const values = batch.map((row) => Prisma.sql`(${row.linkId}, ${row.data.id})`);
      await tx.$executeRaw`
        UPDATE "odoo_request_visitors" AS link
        SET "visitId" = data.visit_id, "updatedAt" = NOW()
        FROM (VALUES ${Prisma.join(values)}) AS data(link_id, visit_id)
        WHERE link.id = data.link_id
      `;
    });
    summary.created += batch.length;
  };

  let cursor: string | undefined;
  for (;;) {
    const links = await prisma.odooRequestVisitor.findMany({
      where: {
        organizationId,
        ...(requestVisitorId ? { id: requestVisitorId } : {}),
      },
      orderBy: { id: "asc" },
      take: PAGE_SIZE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      select: {
        id: true,
        visitorId: true,
        visitId: true,
        windowStart: true,
        windowEnd: true,
        visitor: { select: { deletedAt: true, isActive: true } },
        visit: { select: { id: true, status: true, windowStart: true, windowEnd: true, scheduledAt: true } },
        accessRequest: {
          select: {
            id: true,
            reference: true,
            odooId: true,
            companyName: true,
            hostLabel: true,
            hostMemberId: true,
            locationCode: true,
            branchId: true,
            windowStart: true,
            windowEnd: true,
            createdAt: true,
          },
        },
      },
    });
    if (links.length === 0) {
      break;
    }
    cursor = links[links.length - 1]?.id;

    for (const link of links) {
      const request = link.accessRequest;
      const windowStart = link.windowStart ?? request.windowStart;
      const windowEnd = link.windowEnd ?? request.windowEnd;
      const decision = decideVisitProjection({
        branchId: request.branchId,
        locationCode: request.locationCode,
        hostMemberId: request.hostMemberId,
        hostLabel: request.hostLabel,
        windowStart,
        createdAt: request.createdAt,
        branches: context.branches,
        hosts: context.hosts,
        fallbackBranchId: context.fallbackBranchId,
        fallbackHostMemberId: context.fallbackHostMemberId,
      });

      if (!link.visitor.isActive || link.visitor.deletedAt) {
        summary.blocked += 1;
        remember(summary.reasons, "A visitor on an imported request is inactive.");
        continue;
      }
      if (!decision.ok) {
        summary.blocked += 1;
        remember(summary.reasons, decision.reason);
        continue;
      }

      if (!link.visitId || !link.visit) {
        pending.push({
          linkId: link.id,
          data: {
            id: randomUUID(),
            organizationId,
            branchId: decision.branchId,
            visitorId: link.visitorId,
            hostMemberId: decision.hostMemberId,
            status: VisitStatus.APPROVED,
            purpose: projectionPurpose(request.reference ?? request.odooId, request.companyName),
            scheduledAt: decision.scheduledAt,
            windowStart,
            windowEnd,
            odooAccessRequestId: request.id,
          },
        });
        if (pending.length >= PAGE_SIZE) {
          await flush();
        }
        continue;
      }

      const sameWindow =
        link.visit.windowStart?.getTime() === windowStart?.getTime() &&
        link.visit.windowEnd?.getTime() === windowEnd?.getTime() &&
        link.visit.scheduledAt?.getTime() === decision.scheduledAt.getTime();
      if (sameWindow || !OPEN_STATUSES.includes(link.visit.status)) {
        summary.unchanged += 1;
        continue;
      }

      await prisma.visit.update({
        where: { id: link.visit.id },
        data: {
          windowStart,
          windowEnd,
          scheduledAt: decision.scheduledAt,
          branchId: decision.branchId,
          hostMemberId: decision.hostMemberId,
        },
      });
      summary.updated += 1;
    }

    if (requestVisitorId || links.length < PAGE_SIZE) {
      break;
    }
  }

  await flush();

  if (!requestVisitorId && (summary.created > 0 || summary.updated > 0)) {
    invalidateAnalyticsOnVisitChange(organizationId);
    triggerSnapshotRebuild(organizationId);
  }

  return summary;
}

export async function countProjectedVisitsByWeekday(organizationId: string, now = new Date()) {
  const start = lagosWeekStart(now);
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
  const visits = await prisma.visit.findMany({
    where: {
      organizationId,
      odooAccessRequestId: { not: null },
      scheduledAt: { gte: start, lt: end },
    },
    select: { scheduledAt: true },
  });
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const visit of visits) {
    if (!visit.scheduledAt) {
      continue;
    }
    const index = lagosWeekdayIndex(visit.scheduledAt);
    if (index >= 0) {
      counts[index] += 1;
    }
  }
  return counts;
}

function lagosWeekdayIndex(value: Date) {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Lagos",
    weekday: "short",
  }).format(value);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekday);
}

function lagosWeekStart(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  const weekday = parts.find((part) => part.type === "weekday")?.value ?? "Mon";
  const index = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekday);
  const midnight = new Date(`${year}-${month}-${day}T00:00:00+01:00`);
  return new Date(midnight.getTime() - Math.max(0, index) * 24 * 60 * 60 * 1000);
}
