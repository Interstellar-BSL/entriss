import { prisma } from "@/lib/db/client";
import {
  AUDIT_EVENTS,
  AUDIT_LOG_LIMIT,
  AUDIT_PAGE_SIZE,
  OPERATIONAL_AUDIT_ACTIONS,
  asMetadata,
  auditCategoryLabel,
  auditEntryMatches,
  lagosDayBounds,
  presentAuditEntry,
  type AuditCategory,
  type AuditLogEntry,
  type AuditLookups,
} from "@/lib/rack-centre/audit-log";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

export interface AuditLogFilters {
  dateFrom?: string | null;
  dateTo?: string | null;
  event?: string | null;
  visitor?: string | null;
  request?: string | null;
  actor?: string | null;
  status?: string | null;
  q?: string | null;
  page?: number;
  pageSize?: number;
}

export interface AuditLogPage {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  truncated: boolean;
  summary: {
    audit: number;
    visitor: number;
    hse: number;
    identity: number;
  };
  events: Array<{ code: string; label: string }>;
  statuses: string[];
}

interface StoredRow {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: unknown;
  createdAt: Date;
  actor: { name: string | null; email: string } | null;
}

function clean(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseDate(value: string | null | undefined, end: boolean): Date | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}${end ? "T23:59:59.999" : "T00:00:00"}`);
  }
  return date;
}

function filtersOf(input: AuditLogFilters) {
  return {
    event: clean(input.event),
    visitor: clean(input.visitor),
    request: clean(input.request),
    actor: clean(input.actor),
    status: clean(input.status),
    q: clean(input.q),
  };
}

async function loadRows(
  organizationId: string,
  range?: { start?: Date; end?: Date },
): Promise<{ rows: StoredRow[]; truncated: boolean }> {
  const createdAt =
    range?.start || range?.end
      ? {
          ...(range.start ? { gte: range.start } : {}),
          ...(range.end ? { lte: range.end } : {}),
        }
      : undefined;
  const rows = await prisma.auditLog.findMany({
    where: {
      organizationId,
      action: { in: OPERATIONAL_AUDIT_ACTIONS },
      ...(createdAt ? { createdAt } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: AUDIT_LOG_LIMIT + 1,
    select: {
      id: true,
      action: true,
      resourceType: true,
      resourceId: true,
      metadata: true,
      createdAt: true,
      actor: { select: { name: true, email: true } },
    },
  });
  return {
    rows: rows.slice(0, AUDIT_LOG_LIMIT),
    truncated: rows.length > AUDIT_LOG_LIMIT,
  };
}

async function presentRows(organizationId: string, rows: StoredRow[]): Promise<AuditLogEntry[]> {
  const lookups = await buildLookups(organizationId, rows);
  return rows.flatMap((row) => {
    const entry = presentAuditEntry({
      id: row.id,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      metadata: asMetadata(row.metadata),
      createdAt: row.createdAt,
      actorName: row.actor ? row.actor.name?.trim() || "Staff" : null,
      lookups,
    });
    return entry ? [entry] : [];
  });
}

async function buildLookups(organizationId: string, rows: StoredRow[]): Promise<AuditLookups> {
  const visitIds = new Set<string>();
  const preCheckInIds = new Set<string>();
  const identityIds = new Set<string>();
  const completionIds = new Set<string>();
  const outboundIds = new Set<string>();
  const requestIds = new Set<string>();
  const visitorIds = new Set<string>();
  const references = new Set<string>();
  const requestVisitorIds = new Set<string>();

  for (const row of rows) {
    const meta = asMetadata(row.metadata);
    collect(visitorIds, meta.visitorId);
    collect(visitIds, meta.visitId);
    collect(preCheckInIds, meta.preCheckInId);
    collect(completionIds, meta.completionId);
    collect(requestIds, meta.accessRequestId);
    collect(references, meta.reference);
    collect(references, meta.requestReference);
    collect(requestVisitorIds, meta.requestVisitorId);
    if (row.resourceType === "Visit") collect(visitIds, row.resourceId);
    if (row.resourceType === "pre_check_in") collect(preCheckInIds, row.resourceId);
    if (row.resourceType === "identity_verification") collect(identityIds, row.resourceId);
    if (row.resourceType === "hse_completion") collect(completionIds, row.resourceId);
    if (row.resourceType === "odoo_outbound_event") collect(outboundIds, row.resourceId);
    if (row.resourceType === "access_request") collect(requestIds, row.resourceId);
  }

  const [visits, preCheckIns, identities, completions, outbound] = await Promise.all([
    visitIds.size
      ? prisma.visit.findMany({
          where: { organizationId, id: { in: [...visitIds] } },
          select: {
            id: true,
            visitorId: true,
            odooAccessRequestId: true,
            visitor: { select: { firstName: true, lastName: true } },
            odooAccessRequest: { select: { reference: true } },
          },
        })
      : [],
    preCheckInIds.size
      ? prisma.preCheckIn.findMany({
          where: { organizationId, id: { in: [...preCheckInIds] } },
          select: {
            id: true,
            visitorId: true,
            accessRequestId: true,
            visitor: { select: { firstName: true, lastName: true } },
            accessRequest: { select: { reference: true } },
            requestVisitor: { select: { visitId: true } },
          },
        })
      : [],
    identityIds.size
      ? prisma.identityVerification.findMany({
          where: { organizationId, id: { in: [...identityIds] } },
          select: {
            id: true,
            visitorId: true,
            visitor: { select: { firstName: true, lastName: true } },
          },
        })
      : [],
    completionIds.size
      ? prisma.hseCompletion.findMany({
          where: { organizationId, id: { in: [...completionIds] } },
          select: {
            id: true,
            visitorId: true,
            visitId: true,
            visitor: { select: { firstName: true, lastName: true } },
            visit: {
              select: {
                odooAccessRequestId: true,
                odooAccessRequest: { select: { reference: true } },
              },
            },
          },
        })
      : [],
    outboundIds.size
      ? prisma.odooOutboundEvent.findMany({
          where: { organizationId, id: { in: [...outboundIds] } },
          select: {
            id: true,
            reference: true,
            visitId: true,
            visitorId: true,
            accessRequestId: true,
          },
        })
      : [],
  ]);

  const visitMap: AuditLookups["visits"] = new Map();
  for (const visit of visits) {
    visitMap.set(visit.id, {
      visitorId: visit.visitorId,
      visitorName: personName(visit.visitor),
      requestReference: visit.odooAccessRequest?.reference ?? null,
      accessRequestId: visit.odooAccessRequestId,
    });
    visitorIds.add(visit.visitorId);
    if (visit.odooAccessRequestId) requestIds.add(visit.odooAccessRequestId);
  }

  const preMap: AuditLookups["preCheckIns"] = new Map();
  for (const row of preCheckIns) {
    preMap.set(row.id, {
      visitorId: row.visitorId,
      visitorName: personName(row.visitor),
      reference: row.accessRequest.reference,
      visitId: row.requestVisitor.visitId,
      accessRequestId: row.accessRequestId,
    });
    visitorIds.add(row.visitorId);
    requestIds.add(row.accessRequestId);
    if (row.requestVisitor.visitId) visitIds.add(row.requestVisitor.visitId);
  }

  const identityMap: AuditLookups["identities"] = new Map();
  for (const row of identities) {
    identityMap.set(row.id, {
      visitorId: row.visitorId,
      visitorName: personName(row.visitor),
    });
    visitorIds.add(row.visitorId);
  }

  const completionMap: AuditLookups["completions"] = new Map();
  for (const row of completions) {
    completionMap.set(row.id, {
      visitorId: row.visitorId,
      visitorName: personName(row.visitor),
      visitId: row.visitId,
      requestReference: row.visit?.odooAccessRequest?.reference ?? null,
      accessRequestId: row.visit?.odooAccessRequestId ?? null,
    });
    visitorIds.add(row.visitorId);
    if (row.visit?.odooAccessRequestId) requestIds.add(row.visit.odooAccessRequestId);
  }

  const outboundMap: AuditLookups["outbound"] = new Map();
  for (const row of outbound) {
    outboundMap.set(row.id, {
      reference: row.reference,
      visitId: row.visitId,
      visitorId: row.visitorId,
      accessRequestId: row.accessRequestId,
    });
    if (row.visitorId) visitorIds.add(row.visitorId);
    if (row.accessRequestId) requestIds.add(row.accessRequestId);
  }

  const knownVisitors = new Set<string>([
    ...[...visitMap.values()].map((visit) => visit.visitorId),
    ...[...preMap.values()].map((row) => row.visitorId),
    ...[...identityMap.values()].map((row) => row.visitorId),
    ...[...completionMap.values()].map((row) => row.visitorId),
  ]);
  const missingVisitors = [...visitorIds].filter((id) => !knownVisitors.has(id));
  const visitors = missingVisitors.length
    ? await prisma.visitor.findMany({
        where: { organizationId, id: { in: missingVisitors } },
        select: { id: true, firstName: true, lastName: true },
      })
    : [];
  const visitorMap = new Map<string, string>();
  for (const visit of visitMap.values()) visitorMap.set(visit.visitorId, visit.visitorName);
  for (const row of preMap.values()) visitorMap.set(row.visitorId, row.visitorName);
  for (const row of identityMap.values()) visitorMap.set(row.visitorId, row.visitorName);
  for (const row of completionMap.values()) visitorMap.set(row.visitorId, row.visitorName);
  for (const visitor of visitors) visitorMap.set(visitor.id, personName(visitor));

  const requests = requestIds.size
    ? await prisma.odooAccessRequest.findMany({
        where: { organizationId, id: { in: [...requestIds] } },
        select: { id: true, reference: true },
      })
    : [];
  const byReference = references.size
    ? await prisma.odooAccessRequest.findMany({
        where: { organizationId, reference: { in: [...references] } },
        select: {
          id: true,
          reference: true,
          requestVisitors: {
            select: {
              visitorId: true,
              visitId: true,
              visitor: { select: { firstName: true, lastName: true } },
            },
          },
        },
      })
    : [];
  const requestMap = new Map(requests.map((request) => [request.id, request.reference]));
  const requestsByReference: AuditLookups["requestsByReference"] = new Map();
  for (const request of byReference) {
    if (!request.reference) {
      continue;
    }
    requestsByReference.set(request.reference, {
      id: request.id,
      visitors: request.requestVisitors.map((link) => ({
        visitorId: link.visitorId,
        visitorName: personName(link.visitor),
        visitId: link.visitId,
      })),
    });
    if (request.reference) {
      requestMap.set(request.id, request.reference);
    }
  }

  const requestVisitorRows = requestVisitorIds.size
    ? await prisma.odooRequestVisitor.findMany({
        where: { organizationId, id: { in: [...requestVisitorIds] } },
        select: {
          id: true,
          visitorId: true,
          visitId: true,
          accessRequestId: true,
          visitor: { select: { firstName: true, lastName: true } },
          accessRequest: { select: { reference: true } },
        },
      })
    : [];
  const requestVisitors: AuditLookups["requestVisitors"] = new Map(
    requestVisitorRows.map((link) => [
      link.id,
      {
        visitorId: link.visitorId,
        visitorName: personName(link.visitor),
        visitId: link.visitId,
        accessRequestId: link.accessRequestId,
        reference: link.accessRequest.reference,
      },
    ]),
  );

  return {
    visitors: visitorMap,
    visits: visitMap,
    preCheckIns: preMap,
    identities: identityMap,
    completions: completionMap,
    outbound: outboundMap,
    requests: requestMap,
    requestsByReference,
    requestVisitors,
  };
}

function collect(target: Set<string>, value: unknown) {
  if (typeof value === "string" && value && value !== "unknown") {
    target.add(value);
  }
}

function personName(visitor: { firstName: string; lastName: string }) {
  return `${visitor.firstName} ${visitor.lastName}`.trim();
}

function countSummary(entries: AuditLogEntry[]) {
  return {
    audit: entries.length,
    visitor: entries.filter((entry) => entry.category === "visitor").length,
    hse: entries.filter((entry) => entry.category === "hse").length,
    identity: entries.filter((entry) => entry.category === "identity").length,
  };
}

export async function listOperationalAudit(
  ctx: TenantContext,
  input: AuditLogFilters,
): Promise<AuditLogPage> {
  requirePermission(ctx, PERMISSIONS.AUDIT_READ);
  const pageSize = Math.min(Math.max(input.pageSize ?? AUDIT_PAGE_SIZE, 1), 100);
  const page = Math.max(input.page ?? 1, 1);
  const textFilters = filtersOf(input);
  const today = lagosDayBounds();
  const [register, todayRows] = await Promise.all([
    loadRows(ctx.organizationId, {
      start: parseDate(input.dateFrom, false),
      end: parseDate(input.dateTo, true),
    }),
    loadRows(ctx.organizationId, { start: today.start, end: today.end }),
  ]);
  const [entries, todayEntries] = await Promise.all([
    presentRows(ctx.organizationId, register.rows),
    presentRows(ctx.organizationId, todayRows.rows),
  ]);
  const filtered = entries.filter((entry) => auditEntryMatches(entry, textFilters));
  const summaryEntries = todayEntries.filter((entry) => auditEntryMatches(entry, textFilters));
  const start = (page - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    total: filtered.length,
    page,
    pageSize,
    truncated: register.truncated,
    summary: countSummary(summaryEntries),
    events: Object.entries(AUDIT_EVENTS).map(([code, definition]) => ({
      code,
      label: definition.label,
    })),
    statuses: [...new Set(Object.values(AUDIT_EVENTS).map((definition) => definition.status))],
  };
}

export async function exportOperationalAudit(
  ctx: TenantContext,
  input: AuditLogFilters,
): Promise<AuditLogEntry[]> {
  requirePermission(ctx, PERMISSIONS.AUDIT_READ);
  const register = await loadRows(ctx.organizationId, {
    start: parseDate(input.dateFrom, false),
    end: parseDate(input.dateTo, true),
  });
  const entries = await presentRows(ctx.organizationId, register.rows);
  return entries.filter((entry) => auditEntryMatches(entry, filtersOf(input)));
}

export async function auditActivityReport(
  ctx: TenantContext,
  input: { dateFrom?: string | null; dateTo?: string | null },
) {
  requirePermission(ctx, PERMISSIONS.AUDIT_READ);
  const end = parseDate(input.dateTo, true) ?? new Date();
  const start =
    parseDate(input.dateFrom, false) ?? new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
  const loaded = await loadRows(ctx.organizationId, { start, end });
  const entries = await presentRows(ctx.organizationId, loaded.rows);
  const byEvent = new Map<string, number>();
  const byCategory = new Map<AuditCategory, number>();
  const byDay = new Map<string, number>();
  for (const entry of entries) {
    byEvent.set(entry.event, (byEvent.get(entry.event) ?? 0) + 1);
    byCategory.set(entry.category, (byCategory.get(entry.category) ?? 0) + 1);
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Lagos",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(entry.occurredAt));
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
  }

  return {
    from: start.toISOString(),
    to: end.toISOString(),
    total: entries.length,
    events: [...byEvent.entries()]
      .map(([event, count]) => ({
        event,
        label: AUDIT_EVENTS[event]?.label ?? event,
        count,
      }))
      .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label)),
    categories: [...byCategory.entries()]
      .map(([category, count]) => ({
        category,
        label: auditCategoryLabel(category),
        count,
      }))
      .sort((left, right) => right.count - left.count),
    trend: [...byDay.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((left, right) => left.date.localeCompare(right.date)),
  };
}
