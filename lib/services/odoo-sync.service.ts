import { prisma } from "@/lib/db/client";
import {
  ODOO_INBOUND_OVERLAP_MS,
  ODOO_MIN_POLL_INTERVAL_MS,
} from "@/lib/integrations/odoo/odoo-config";
import type { OdooImportIssue } from "@/lib/integrations/odoo/odoo-dto";
import {
  getOdooClient,
  type OdooClient,
} from "@/lib/integrations/odoo/odoo-client";
import { OdooApiError } from "@/lib/integrations/odoo/odoo-errors";
import { mapOdooAccessRequest } from "@/lib/integrations/odoo/odoo-mapper";
import type { OdooImportResult } from "@/lib/integrations/odoo/odoo-persist";
import {
  odooImportNeedsAttention,
  resolveOdooSyncRunStatus,
} from "@/lib/integrations/odoo/odoo-sync-status";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { requirePermission } from "@/lib/tenant/tenant-context";
import type { TenantContext } from "@/lib/tenant/tenant-context";

import { abandonStaleSyncRuns, recordSyncProgress } from "@/lib/integrations/odoo/sync-lifecycle";
import { backfillRackCentreVisits } from "@/lib/rack-centre/visit-projection.service";
import { assertRackCentreEnabled } from "./access-request.service";
import { ServiceError } from "./errors";
import {
  importOdooAccessRequest,
  importOdooPayload,
} from "./odoo-import.service";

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

export type OdooManualSyncResult = {
  processedCount: number;
  successCount: number;
  failureCount: number;
  warnings: string[];
  status: string;
  syncRunId: string;
};

function issueMessages(results: readonly OdooImportResult[]): string[] {
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    const label = result.reference ?? result.odooId ?? "request";
    for (const issue of result.issues) {
      if (
        issue.severity !== "warning" &&
        issue.severity !== "error" &&
        !ATTENTION.has(issue.code)
      ) {
        continue;
      }
      const message = `${label}: ${issue.message}`;
      if (seen.has(message)) {
        continue;
      }
      seen.add(message);
      warnings.push(message);
    }
  }
  return warnings;
}

export function summarizeOdooSyncResults(
  run: OdooImportRunResult,
): OdooManualSyncResult {
  const failureCount = run.results.filter((result) => result.outcome === "rejected").length;
  return {
    processedCount: run.requestsSeen,
    successCount: run.results.length - failureCount,
    failureCount,
    warnings: issueMessages(run.results),
    status: run.status,
    syncRunId: run.id,
  };
}

function odooFailure(error: unknown): ServiceError {
  if (error instanceof OdooApiError) {
    return new ServiceError(
      error.code === "NOT_CONFIGURED" ? "ODOO_NOT_CONFIGURED" : "ODOO_SYNC_FAILED",
      error.message,
    );
  }
  if (error instanceof ServiceError) {
    return error;
  }
  const message = error instanceof Error ? error.message : "Odoo synchronization failed";
  return new ServiceError("ODOO_SYNC_FAILED", message);
}

async function recordFailedFetch(ctx: TenantContext, message: string) {
  await prisma.odooSyncRun.create({
    data: {
      organizationId: ctx.organizationId,
      trigger: "MANUAL",
      status: "FAILED",
      finishedAt: new Date(),
      errorSummary: message.slice(0, 4000),
    },
  });
}

function toUpdatedSinceParam(watermark: Date): string {
  return watermark.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * Pulls approved access requests from Odoo once and persists them.
 * Uses updated_since + stored watermark when available (API v2.0).
 * Respects the one-per-minute polling limit. Does not schedule itself.
 */
export async function syncOdooAccessRequests(
  ctx: TenantContext,
  options?: { client?: OdooClient; full?: boolean; trigger?: "MANUAL" | "POLL" },
): Promise<OdooManualSyncResult> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);
  await abandonStaleSyncRuns(ctx.organizationId);
  const syncTrigger = options?.trigger ?? "MANUAL";

  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId: ctx.organizationId },
    select: { odooInboundWatermark: true, odooLastInboundSyncAt: true },
  });
  const now = new Date();
  if (
    settings?.odooLastInboundSyncAt &&
    now.getTime() - settings.odooLastInboundSyncAt.getTime() < ODOO_MIN_POLL_INTERVAL_MS
  ) {
    throw new ServiceError(
      "ODOO_SYNC_RATE_LIMITED",
      "Odoo approved requests may be polled at most once per minute.",
    );
  }

  await prisma.organizationSettings.upsert({
    where: { organizationId: ctx.organizationId },
    update: { odooLastInboundSyncAt: now },
    create: { organizationId: ctx.organizationId, odooLastInboundSyncAt: now },
  });

  let client: OdooClient;
  try {
    client = options?.client ?? getOdooClient();
  } catch (error) {
    const failure = odooFailure(error);
    await recordFailedFetch(ctx, failure.message);
    throw failure;
  }

  const syncStartedAt = now;
  const query: Parameters<OdooClient["collectApprovedAccessRequests"]>[0] = {};
  if (!options?.full && settings?.odooInboundWatermark) {
    const since = new Date(settings.odooInboundWatermark.getTime() - ODOO_INBOUND_OVERLAP_MS);
    query.updatedSince = toUpdatedSinceParam(since);
  }

  let collected: Awaited<ReturnType<OdooClient["collectApprovedAccessRequests"]>>;
  try {
    collected = await client.collectApprovedAccessRequests(query);
  } catch (error) {
    const failure = odooFailure(error);
    await recordFailedFetch(ctx, failure.message);
    throw failure;
  }

  const run = await withManualSyncRun(
    ctx,
    async (syncRunId) => {
      const results: OdooImportResult[] = [];
      let processed = 0;
      const noteProgress = async () => {
        processed += 1;
        if (processed === 1 || processed % 10 === 0) {
          await recordSyncProgress(syncRunId, processed);
        }
      };
      for (const issues of collected.rejected) {
        results.push(
          rejectedImport(
            issues[0]?.message ?? "Odoo rejected this access request",
            issues,
          ),
        );
        await noteProgress();
      }
      for (const dto of collected.requests) {
        const issues: OdooImportIssue[] = [];
        const draft = mapOdooAccessRequest(dto, issues);
        try {
          const saved = await importOdooAccessRequest(ctx, draft, { syncRunId });
          results.push({ ...saved, issues: [...draft.issues, ...saved.issues] });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Import failed";
          results.push(rejectedImport(message));
        }
        await noteProgress();
      }
      return results;
    },
    syncTrigger,
  );

  const summary = summarizeOdooSyncResults(run);
  const incomplete =
    summary.status === "FAILED" ||
    summary.status === "ABANDONED" ||
    summary.failureCount > 0 ||
    collected.rejected.length > 0;

  if (!incomplete && (summary.status === "SUCCEEDED" || summary.status === "PARTIAL")) {
    // Only advance the watermark after a complete successful import cycle.
    // Absence from an incremental page is never treated as cancellation.
    await prisma.organizationSettings.upsert({
      where: { organizationId: ctx.organizationId },
      update: { odooInboundWatermark: syncStartedAt },
      create: {
        organizationId: ctx.organizationId,
        odooInboundWatermark: syncStartedAt,
      },
    });
  }

  try {
    const projection = await backfillRackCentreVisits(ctx.organizationId);
    if (projection.blocked > 0) {
      summary.warnings.push(
        `${projection.blocked} imported visitors could not be projected onto a visit.`,
      );
    }
  } catch (error) {
    console.error("[visit-projection] sync backfill failed", error);
    summary.warnings.push("Imported visitors were saved, but visit projection did not finish.");
  }
  return summary;
}

function rejectedImport(
  message: string,
  issues?: OdooImportIssue[],
): OdooImportResult {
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
    issues:
      issues && issues.length > 0
        ? issues
        : [
            {
              severity: "error",
              code: "unexpected",
              path: "request",
              message,
            },
          ],
  };
}

async function withManualSyncRun(
  ctx: TenantContext,
  loadResults: (syncRunId: string) => Promise<OdooImportResult[]>,
  trigger: "MANUAL" | "POLL" = "MANUAL",
): Promise<OdooImportRunResult> {
  const run = await prisma.odooSyncRun.create({
    data: {
      organizationId: ctx.organizationId,
      trigger,
      status: "RUNNING",
      lastProgressAt: new Date(),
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

  try {
    const loaded = await loadResults(run.id);
    for (const result of loaded) {
      results.push(result);
      totals.seen += 1;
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
      if (totals.seen === 1 || totals.seen % 10 === 0) {
        await recordSyncProgress(run.id, totals.seen);
      }
    }
  } finally {
    const notes = issueMessages(results);
    const status = resolveOdooSyncRunStatus(totals);
    await prisma.odooSyncRun.update({
      where: { id: run.id },
      data: {
        status,
        finishedAt: new Date(),
        requestsSeen: totals.seen,
        lastProgressAt: new Date(),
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

  return withManualSyncRun(ctx, async (syncRunId) => {
    const results: OdooImportResult[] = [];
    for (const payload of payloads) {
      try {
        results.push(await importOdooPayload(ctx, payload, { syncRunId }));
      } catch (error) {
        const message = error instanceof Error ? error.message : "Import failed";
        results.push(rejectedImport(message));
      }
    }
    return results;
  });
}

export async function listOdooSyncRuns(
  ctx: TenantContext,
): Promise<{ items: OdooSyncRunSummary[] }> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertRackCentreEnabled(ctx);
  await abandonStaleSyncRuns(ctx.organizationId);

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
