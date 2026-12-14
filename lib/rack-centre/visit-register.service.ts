import { prisma } from "@/lib/db/client";
import { DATE_RANGE_ERROR } from "@/lib/rack-centre/lagos-calendar-day";
import { formatApprovedWindow } from "@/lib/rack-centre/request-window-status";
import { storedImageUrl } from "@/lib/rack-centre/visit-detail-presentation";
import { visitsToCsv, type VisitExportRow } from "@/lib/rack-centre/visit-register-csv";
import {
  classifyVisit,
  compareAllVisits,
  compareRegisterVisits,
  visitOverlapsRange,
  visitStatusLabel,
  VISIT_CATEGORIES,
  type VisitCategory,
  type VisitCategoryInput,
} from "@/lib/rack-centre/visit-register";
import { formatProfileStamp } from "@/lib/rack-centre/visitor-profile";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";
import { buildPaginatedResult } from "@/lib/api/pagination";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { ServiceError } from "@/lib/services/errors";
import type { Prisma, VisitStatus } from "@prisma/client";
import type { z } from "zod";

import type { visitRegisterQuerySchema } from "@/lib/validations/api";
import { visitorPhotoUrlsById } from "@/lib/rack-centre/visitor-photo-hydrate";

export type VisitRegisterQuery = z.infer<typeof visitRegisterQuerySchema>;

/** Soft ceiling for register scans without a date window. */
export const VISIT_REGISTER_SCAN_CAP = 5_000;

const visitSelect = {
  id: true,
  status: true,
  scheduledAt: true,
  windowStart: true,
  windowEnd: true,
  checkedInAt: true,
  checkedOutAt: true,
  visitor: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
    },
  },
  branch: { select: { name: true } },
  odooAccessRequest: { select: { reference: true, odooId: true, locationCode: true } },
} satisfies Prisma.VisitSelect;

/** Push date overlap into SQL so Neon does not ship the full visit history. */
function visitDateRangeWhere(from: Date | null, to: Date | null): Prisma.VisitWhereInput {
  if (!from && !to) {
    return {};
  }
  const clauses: Prisma.VisitWhereInput[] = [];
  if (from) {
    clauses.push({
      OR: [
        { windowEnd: { gte: from } },
        {
          AND: [
            { windowEnd: null },
            {
              OR: [
                { windowStart: { gte: from } },
                { AND: [{ windowStart: null }, { scheduledAt: { gte: from } }] },
              ],
            },
          ],
        },
      ],
    });
  }
  if (to) {
    clauses.push({
      OR: [
        { windowStart: { lte: to } },
        { AND: [{ windowStart: null }, { scheduledAt: { lte: to } }] },
      ],
    });
  }
  return clauses.length === 1 ? (clauses[0] ?? {}) : { AND: clauses };
}

type RegisterVisitRow = Prisma.VisitGetPayload<{ select: typeof visitSelect }>;

function categoryInput(row: RegisterVisitRow): VisitCategoryInput {
  return {
    status: row.status,
    checkedInAt: row.checkedInAt,
    checkedOutAt: row.checkedOutAt,
    windowStart: row.windowStart,
    windowEnd: row.windowEnd,
    scheduledAt: row.scheduledAt,
  };
}

function locationLabel(branch: string | null, code: string | null) {
  const place = branch?.trim();
  const site = code?.trim();
  if (place && site) {
    return `${place} — ${site}`;
  }
  return place || site || "Location not specified";
}

function present(
  row: RegisterVisitRow,
  photoUrl: string | null = null,
): VisitExportRow & {
  id: string;
  visitorId: string;
  photoUrl: string | null;
  firstName: string;
  lastName: string;
} {
  const request = row.odooAccessRequest;
  return {
    id: row.id,
    visitorId: row.visitor.id,
    firstName: row.visitor.firstName,
    lastName: row.visitor.lastName,
    photoUrl: storedImageUrl(photoUrl),
    visitor: `${row.visitor.firstName} ${row.visitor.lastName}`.trim(),
    reference: request?.reference?.trim() || request?.odooId || "Request not specified",
    company: row.visitor.company?.trim() || "Company not specified",
    window: formatApprovedWindow(
      (row.windowStart ?? row.scheduledAt)?.toISOString() ?? null,
      row.windowEnd?.toISOString() ?? null,
    ),
    location: locationLabel(row.branch.name, request?.locationCode ?? null),
    status: visitStatusLabel(row.status),
    checkedIn: row.checkedInAt ? formatProfileStamp(row.checkedInAt) : "Pending",
    checkedOut: row.checkedOutAt ? formatProfileStamp(row.checkedOutAt) : "Pending",
  };
}

async function loadRegisterRows(ctx: TenantContext, query: VisitRegisterQuery) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);
  if (query.dateFrom && query.dateTo && query.dateFrom.getTime() > query.dateTo.getTime()) {
    throw new ServiceError("VALIDATION_ERROR", DATE_RANGE_ERROR);
  }
  const search = query.q?.trim();
  const dateFrom = query.dateFrom ?? null;
  const dateTo = query.dateTo ?? null;
  const where: Prisma.VisitWhereInput = {
    organizationId: ctx.organizationId,
    odooAccessRequestId: { not: null },
    ...visitDateRangeWhere(dateFrom, dateTo),
    ...(query.status ? { status: query.status as VisitStatus } : {}),
    ...(query.company
      ? { visitor: { company: { contains: query.company, mode: "insensitive" } } }
      : {}),
    ...(query.location
      ? {
          OR: [
            { branch: { name: { contains: query.location, mode: "insensitive" } } },
            { odooAccessRequest: { locationCode: { contains: query.location, mode: "insensitive" } } },
          ],
        }
      : {}),
    ...(search
      ? {
          AND: [
            {
              OR: [
                { visitor: { firstName: { contains: search, mode: "insensitive" } } },
                { visitor: { lastName: { contains: search, mode: "insensitive" } } },
                { visitor: { company: { contains: search, mode: "insensitive" } } },
                { odooAccessRequest: { reference: { contains: search, mode: "insensitive" } } },
                { odooAccessRequest: { odooId: { contains: search, mode: "insensitive" } } },
              ],
            },
          ],
        }
      : {}),
  };
  const rows = await prisma.visit.findMany({
    where,
    select: visitSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: VISIT_REGISTER_SCAN_CAP,
  });
  const now = new Date();
  const matched = rows.filter((row) =>
    visitOverlapsRange(categoryInput(row), dateFrom, dateTo),
  );
  const grouped = new Map<VisitCategory, RegisterVisitRow[]>();
  for (const category of VISIT_CATEGORIES) {
    grouped.set(category, []);
  }
  for (const row of matched) {
    const category = classifyVisit(categoryInput(row), now);
    if (category) {
      grouped.get(category)?.push(row);
    }
  }
  for (const category of VISIT_CATEGORIES) {
    grouped.get(category)?.sort((left, right) => compareRegisterVisits(category, categoryInput(left), categoryInput(right)));
  }
  const selected =
    query.category === "all"
      ? [...matched].sort((left, right) => compareAllVisits(categoryInput(left), categoryInput(right), now))
      : (grouped.get(query.category) ?? []);
  return { grouped, selected, matched: matched.length };
}

export async function listVisitRegister(ctx: TenantContext, query: VisitRegisterQuery) {
  const { grouped, selected, matched } = await loadRegisterRows(ctx, query);
  const counts = {
    all: matched,
    onsite: grouped.get("onsite")?.length ?? 0,
    expected: grouped.get("expected")?.length ?? 0,
    upcoming: grouped.get("upcoming")?.length ?? 0,
    completed: grouped.get("completed")?.length ?? 0,
    expired: grouped.get("expired")?.length ?? 0,
  };
  const pageRows = selected.slice(query.offset, query.offset + query.limit);
  const photos = await visitorPhotoUrlsById(
    ctx.organizationId,
    pageRows.map((row) => row.visitor.id),
  );
  const page = pageRows.map((row) => present(row, photos.get(row.visitor.id) ?? null));
  return { ...buildPaginatedResult(page, selected.length, query.limit, query.offset), counts };
}

export async function exportVisitRegisterCsv(ctx: TenantContext, query: VisitRegisterQuery) {
  const { selected } = await loadRegisterRows(ctx, query);
  return visitsToCsv(selected.map((row) => present(row, null)));
}
