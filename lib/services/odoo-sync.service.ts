import { prisma } from "@/lib/db/client";
import type { OdooImportIssue } from "@/lib/integrations/odoo/odoo-dto";
import type { OdooImportResult } from "@/lib/integrations/odoo/odoo-persist";
import {
  odooImportNeedsAttention,
  resolveOdooSyncRunStatus,
} from "@/lib/integrations/odoo/odoo-sync-status";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission } from "@/lib/tenant/tenant-context";
import type { TenantContext } from "@/lib/tenant/tenant-context";

import { assertRackCentreEnabled } from "./access-request.service";
import { ServiceError } from "./errors";
import { importOdooPayload } from "./odoo-import.service";

export type OdooSyncRunSummary = {
  id: string;
  trigger: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  requestsSeen: number;
  requestsCreated: number;
  requestsUpdated: number;
  requestsUnchanged: number;
  errorSummary: string | null;
};

export type OdooImportRunResult = OdooSyncRunSummary & {
  results: OdooImportResult[];
};

const ATTENTION = new Set<OdooImportIssue["code"]>([
  "visitor_ambiguous",
  "visitor_absent",
  "card_absent",
  "duplicate_reference",
]);

/**
 * Polls Odoo for approved access requests.
 * Fetching on a schedule is intentionally not implemented. Persist an already
 * fetched page with `recordOdooImportRun`.
 */
export async function syncOdooAccessRequests(
  ctx: TenantContext,
): Promise<never> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);

  throw new ServiceError(
    "NOT_IMPLEMENTED",
    "Odoo synchronization is not implemented yet",
  );
}

function rejectedImport(message: string): OdooImportResult {
  return {
    outcome: "rejected",
    accessRequestId: null,
    odooId: null,
    reference: null,
    visitorsCreated: 0,
    visitorsMatched: 0,
    visitorsUpdated: 0,
    visitorsSkipped: 0,
    cardsCreated: 0,
    cardsUpdated: 0,
    cardsUnchanged: 0,
    issues: [
      {
        severity: "error",
        code: "unexpected",
        path: "request",
        message,
      },
    ],
  };
}

/**
 * Writes an already fetched set of approved requests and records one manual sync run.
 * Does not call Odoo and does not schedule another run.
 */
export async function recordOdooImportRun(
  ctx: TenantContext,
  payloads: readonly unknown[],
): Promise<OdooImportRunResult> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);

  const run = await prisma.odooSyncRun.create({
    data: {
      organizationId: ctx.organizationId,
      trigger: "MANUAL",
      status: "RUNNING",
    },
  });

  const results: OdooImportResult[] = [];
  const totals = {
    seen: 0,
    created: 0,
    updated: 0,
    unchanged: 0,
    visitorsCreated: 0,
    visitorsMatched: 0,
    visitorsUpdated: 0,
    cardsCreated: 0,
    cardsUpdated: 0,
    rejected: 0,
    needsAttention: 0,
  };
  const notes: string[] = [];

  try {
    for (const payload of payloads) {
      totals.seen += 1;
      let result: OdooImportResult;
      try {
        result = await importOdooPayload(ctx, payload, { syncRunId: run.id });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Import failed";
        result = rejectedImport(message);
      }
      results.push(result);
      if (result.outcome === "rejected") {
        totals.rejected += 1;
      } else if (result.outcome === "created") {
        totals.created += 1;
      } else if (result.outcome === "updated") {
        totals.updated += 1;
      } else {
        totals.unchanged += 1;
      }
      totals.visitorsCreated += result.visitorsCreated;
      totals.visitorsMatched += result.visitorsMatched;
      totals.visitorsUpdated += result.visitorsUpdated;
      totals.cardsCreated += result.cardsCreated;
      totals.cardsUpdated += result.cardsUpdated;
      if (odooImportNeedsAttention(result)) {
        totals.needsAttention += 1;
      }
      const label = result.reference ?? result.odooId ?? "request";
      for (const issue of result.issues) {
        if (issue.severity === "error" || ATTENTION.has(issue.code)) {
          notes.push(`${label}: ${issue.message}`);
        }
      }
    }
  } finally {
    const status = resolveOdooSyncRunStatus(totals);
    await prisma.odooSyncRun.update({
      where: { id: run.id },
      data: {
        status,
        finishedAt: new Date(),
        requestsSeen: totals.seen,
        requestsCreated: totals.created,
        requestsUpdated: totals.updated,
        requestsUnchanged: totals.unchanged,
        visitorsCreated: totals.visitorsCreated,
        visitorsMatched: totals.visitorsMatched,
        visitorsUpdated: totals.visitorsUpdated,
        cardsCreated: totals.cardsCreated,
        cardsUpdated: totals.cardsUpdated,
        errorSummary: notes.length > 0 ? notes.join("\n").slice(0, 4000) : null,
      },
    });
  }

  const finished = await prisma.odooSyncRun.findFirstOrThrow({
    where: { id: run.id, organizationId: ctx.organizationId },
  });

  return {
    id: finished.id,
    trigger: finished.trigger,
    status: finished.status,
    startedAt: finished.startedAt.toISOString(),
    finishedAt: finished.finishedAt ? finished.finishedAt.toISOString() : null,
    requestsSeen: finished.requestsSeen,
    requestsCreated: finished.requestsCreated,
    requestsUpdated: finished.requestsUpdated,
    requestsUnchanged: finished.requestsUnchanged,
    errorSummary: finished.errorSummary,
    results,
  };
}

export async function listOdooSyncRuns(
  ctx: TenantContext,
): Promise<{ items: OdooSyncRunSummary[] }> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertRackCentreEnabled(ctx);

  const rows = await prisma.odooSyncRun.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: [{ startedAt: "desc" }],
    take: 50,
  });

  return {
    items: rows.map((row) => ({
      id: row.id,
      trigger: row.trigger,
      status: row.status,
      startedAt: row.startedAt.toISOString(),
      finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
      requestsSeen: row.requestsSeen,
      requestsCreated: row.requestsCreated,
      requestsUpdated: row.requestsUpdated,
      requestsUnchanged: row.requestsUnchanged,
      errorSummary: row.errorSummary,
    })),
  };
}
