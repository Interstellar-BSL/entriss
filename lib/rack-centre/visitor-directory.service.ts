import { buildPaginatedResult, type PaginatedResult } from "@/lib/api/pagination";
import { prisma } from "@/lib/db/client";
import { DATE_RANGE_ERROR } from "@/lib/rack-centre/lagos-calendar-day";
import { rackCentreVisitorWhere } from "@/lib/rack-centre/data-scope";
import { identityStatusLabel, type IdentityVerificationStatus } from "@/lib/rack-centre/identity";
import {
  compareDirectoryVisitors,
  directoryInstantInRange,
  directoryVisitInstant,
  formatDirectoryLastVisit,
  summarizeDirectoryVisits,
  type DirectoryHseStatus,
  type DirectoryIdentityStatus,
  type DirectoryVisitSlice,
} from "@/lib/rack-centre/visitor-directory";
import { visitorsToCsv } from "@/lib/rack-centre/visitor-directory-csv";
import { hseCompliance } from "@/lib/rack-centre/visitor-compliance";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";
import type { visitorDirectoryQuerySchema } from "@/lib/validations/api";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";

import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { ServiceError } from "@/lib/services/errors";
import { visitorPhotoUrlsById } from "@/lib/rack-centre/visitor-photo-hydrate";

export type VisitorDirectoryQuery = z.infer<typeof visitorDirectoryQuerySchema>;

/** Soft ceiling so unbounded directory scans cannot pull the full visitor table forever. */
export const DIRECTORY_VISITOR_SCAN_CAP = 5_000;

export type DirectoryVisitor = {
  id: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  photoUrl: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  identityStatus: DirectoryIdentityStatus;
  hseStatus: DirectoryHseStatus;
  lastVisit: string;
  visitCount: number;
};

const IDENTITY_STATUS: Record<
  Exclude<DirectoryIdentityStatus, "Not started">,
  IdentityVerificationStatus
> = {
  Pending: "PENDING",
  Verified: "VERIFIED",
  Failed: "FAILED",
  "Manual review": "MANUAL_REVIEW",
};

/**
 * One page of the Rack Centre visitor directory.
 * Identity, HSE, last visit, and visit count come from stored records.
 * The default visitor list is left unchanged.
 */
export async function listVisitorDirectory(
  ctx: TenantContext,
  query: VisitorDirectoryQuery,
): Promise<PaginatedResult<DirectoryVisitor>> {
  const rows = await loadDirectoryRows(ctx, query, { includePhotos: true, pageLimit: query.limit, pageOffset: query.offset });
  const page = rows.slice(query.offset, query.offset + query.limit);
  return buildPaginatedResult(page, rows.length, query.limit, query.offset);
}

/** Same filtered rows as the directory, for the CSV download. */
export async function exportVisitorDirectoryCsv(ctx: TenantContext, query: VisitorDirectoryQuery) {
  return visitorsToCsv(await loadDirectoryRows(ctx, query, { includePhotos: false }));
}

async function loadDirectoryRows(
  ctx: TenantContext,
  query: VisitorDirectoryQuery,
  options?: { includePhotos?: boolean; pageLimit?: number; pageOffset?: number },
) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);

  if (query.dateFrom && query.dateTo && query.dateFrom.getTime() > query.dateTo.getTime()) {
    throw new ServiceError("VALIDATION_ERROR", DATE_RANGE_ERROR);
  }

  // Omit photoUrl/notes from the scan — Base64 photos dominate Neon egress.
  const visitors = await prisma.visitor.findMany({
    where: {
      organizationId: ctx.organizationId,
      deletedAt: null,
      isActive: true,
      ...rackCentreVisitorWhere(true),
      AND: [
        query.name ? nameWhere(query.name) : {},
        query.company ? { company: { contains: query.company, mode: "insensitive" } } : {},
        query.q ? searchWhere(query.q) : {},
        identityWhere(query.identity),
      ],
    },
    select: {
      id: true,
      organizationId: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      company: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
      identityVerifications: {
        select: { status: true },
        take: 1,
      },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    take: DIRECTORY_VISITOR_SCAN_CAP,
  });

  if (visitors.length === 0) {
    return [];
  }

  const ids = visitors.map((visitor) => visitor.id);
  const now = new Date();
  const [visits, completions] = await Promise.all([
    prisma.visit.findMany({
      where: {
        organizationId: ctx.organizationId,
        visitorId: { in: ids },
        odooAccessRequestId: { not: null },
      },
      select: {
        visitorId: true,
        status: true,
        scheduledAt: true,
        windowStart: true,
        windowEnd: true,
        checkedInAt: true,
        checkedOutAt: true,
      },
    }),
    prisma.hseCompletion.findMany({
      where: {
        organizationId: ctx.organizationId,
        visitorId: { in: ids },
      },
      orderBy: { createdAt: "desc" },
      select: {
        visitorId: true,
        status: true,
        validity: { select: { validUntil: true } },
      },
    }),
  ]);

  const visitsByVisitor = new Map<string, DirectoryVisitSlice[]>();
  for (const visit of visits) {
    const current = visitsByVisitor.get(visit.visitorId) ?? [];
    current.push(visit);
    visitsByVisitor.set(visit.visitorId, current);
  }

  const hseByVisitor = new Map<string, { status: string; validUntil: Date | null }>();
  for (const completion of completions) {
    if (!hseByVisitor.has(completion.visitorId)) {
      hseByVisitor.set(completion.visitorId, {
        status: completion.status,
        validUntil: completion.validity?.validUntil ?? null,
      });
    }
  }

  const rows = visitors
    .map((visitor) => {
      const summary = summarizeDirectoryVisits(visitsByVisitor.get(visitor.id) ?? [], now);
      const identityStatus = visitor.identityVerifications[0]
        ? identityStatusLabel(visitor.identityVerifications[0].status)
        : "Not started";
      const hseStatus = hseLabel(hseByVisitor.get(visitor.id) ?? null, now);
      return {
        visitor,
        summary,
        identityStatus,
        hseStatus,
      };
    })
    .filter((row) => {
      if (query.hse && row.hseStatus !== query.hse) {
        return false;
      }
      return directoryInstantInRange(
        directoryVisitInstant(row.summary),
        query.dateFrom ?? null,
        query.dateTo ?? null,
      );
    })
    .sort((left, right) =>
      compareDirectoryVisitors(
        {
          id: left.visitor.id,
          firstName: left.visitor.firstName,
          lastName: left.visitor.lastName,
          latestActivityAt: left.summary.latestActivityAt,
          nextScheduledAt: left.summary.nextScheduledAt,
        },
        {
          id: right.visitor.id,
          firstName: right.visitor.firstName,
          lastName: right.visitor.lastName,
          latestActivityAt: right.summary.latestActivityAt,
          nextScheduledAt: right.summary.nextScheduledAt,
        },
      ),
    );

  const mapped: DirectoryVisitor[] = rows.map((row) => ({
    id: row.visitor.id,
    organizationId: row.visitor.organizationId,
    firstName: row.visitor.firstName,
    lastName: row.visitor.lastName,
    email: row.visitor.email,
    phone: row.visitor.phone,
    company: row.visitor.company,
    photoUrl: null,
    notes: null,
    isActive: row.visitor.isActive,
    createdAt: row.visitor.createdAt.toISOString(),
    updatedAt: row.visitor.updatedAt.toISOString(),
    identityStatus: row.identityStatus,
    hseStatus: row.hseStatus,
    lastVisit: formatDirectoryLastVisit(row.summary, now),
    visitCount: row.summary.count,
  }));

  if (!options?.includePhotos) {
    return mapped;
  }

  const offset = options.pageOffset ?? 0;
  const limit = options.pageLimit ?? mapped.length;
  const pageIds = mapped.slice(offset, offset + limit).map((row) => row.id);
  const photos = await visitorPhotoUrlsById(ctx.organizationId, pageIds);
  for (const row of mapped) {
    if (photos.has(row.id)) {
      row.photoUrl = photos.get(row.id) ?? null;
    }
  }
  return mapped;
}

function hseLabel(
  completion: { status: string; validUntil: Date | null } | null,
  now: Date,
): DirectoryHseStatus {
  const label = hseCompliance({
    status: completion?.status ?? null,
    validUntil: completion?.validUntil ?? null,
    now,
  }).label;
  if (
    label === "Not started" ||
    label === "Pending" ||
    label === "Valid" ||
    label === "Expiring soon" ||
    label === "Expired"
  ) {
    return label;
  }
  return "Not started";
}

function identityWhere(identity: DirectoryIdentityStatus | undefined): Prisma.VisitorWhereInput {
  if (!identity) {
    return {};
  }
  if (identity === "Not started") {
    return {
      OR: [
        { identityVerifications: { none: {} } },
        { identityVerifications: { some: { status: "NOT_STARTED" } } },
      ],
    };
  }
  return { identityVerifications: { some: { status: IDENTITY_STATUS[identity] } } };
}

function nameWhere(name: string): Prisma.VisitorWhereInput {
  return { OR: nameClauses(name) };
}

function searchWhere(query: string): Prisma.VisitorWhereInput {
  return {
    OR: [
      ...nameClauses(query),
      { email: { contains: query, mode: "insensitive" } },
      { company: { contains: query, mode: "insensitive" } },
    ],
  };
}

function nameClauses(value: string): Prisma.VisitorWhereInput[] {
  const clauses: Prisma.VisitorWhereInput[] = [
    { firstName: { contains: value, mode: "insensitive" } },
    { lastName: { contains: value, mode: "insensitive" } },
  ];
  const tokens = value.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2) {
    const first = tokens[0] ?? "";
    const last = tokens.slice(1).join(" ");
    clauses.push({
      AND: [
        { firstName: { contains: first, mode: "insensitive" } },
        { lastName: { contains: last, mode: "insensitive" } },
      ],
    });
    clauses.push({
      AND: [
        { firstName: { contains: last, mode: "insensitive" } },
        { lastName: { contains: first, mode: "insensitive" } },
      ],
    });
  }
  return clauses;
}
