import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/db/client";
import { getOdooSyncOrganizationId } from "@/lib/integrations/odoo/odoo-config";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import {
  WORKER_LOCK_HOLD_MS,
  workerBackoffMs,
} from "@/lib/rack-centre/odoo-connectivity";
import {
  markOdooUnavailable,
  probeOdooConnectivity,
} from "@/lib/rack-centre/odoo-connectivity.service";
import {
  processDueOutboundEvents,
  readOutboundSummary,
} from "@/lib/rack-centre/odoo-outbound.service";
import { syncOdooAccessRequests } from "@/lib/services/odoo-sync.service";
import { ServiceError } from "@/lib/services/errors";
import type { TenantContext } from "@/lib/tenant/tenant-context";

export type ResilienceWorkerResult = {
  organizationId: string;
  skipped: boolean;
  skipReason: string | null;
  reachable: boolean | null;
  outboundAttempted: number;
  outboundSucceeded: number;
  outboundFailed: number;
  inboundStatus: string | null;
  recoveryStatus: "SUCCEEDED" | "PARTIAL" | "FAILED" | "SKIPPED" | "DEFERRED";
  message: string;
};

function buildWorkerContext(organizationId: string, organizationName: string): TenantContext {
  return {
    userId: "odoo-resilience-worker",
    email: "odoo-worker@entriss.local",
    systemRole: "SYSTEM_OWNER",
    organizationId,
    activeOrganization: {
      id: organizationId,
      name: organizationName,
      slug: "rack-centre",
    },
    role: null,
    memberId: null,
    roleId: null,
    permissions: [],
    isSystemOwner: true,
  };
}

async function acquireWorkerLock(
  organizationId: string,
  token: string,
  now: Date,
): Promise<boolean> {
  await prisma.organizationSettings.upsert({
    where: { organizationId },
    update: {},
    create: { organizationId },
  });

  const result = await prisma.organizationSettings.updateMany({
    where: {
      organizationId,
      OR: [{ odooWorkerLockUntil: null }, { odooWorkerLockUntil: { lte: now } }],
    },
    data: {
      odooWorkerLockUntil: new Date(now.getTime() + WORKER_LOCK_HOLD_MS),
      odooWorkerLockToken: token,
    },
  });
  return result.count === 1;
}

async function releaseWorkerLock(organizationId: string, token: string) {
  await prisma.organizationSettings.updateMany({
    where: { organizationId, odooWorkerLockToken: token },
    data: {
      odooWorkerLockUntil: null,
      odooWorkerLockToken: null,
    },
  });
}

async function recordRecovery(
  organizationId: string,
  status: ResilienceWorkerResult["recoveryStatus"],
  at: Date,
) {
  await prisma.organizationSettings.update({
    where: { organizationId },
    data: {
      odooLastRecoveryAt: at,
      odooLastRecoveryStatus: status,
    },
  });
}

async function applyProbeBackoff(organizationId: string, now: Date) {
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId },
    select: { odooWorkerFailureStreak: true },
  });
  const streak = settings?.odooWorkerFailureStreak ?? 1;
  const delay = workerBackoffMs(Math.max(0, streak - 1));
  await prisma.organizationSettings.update({
    where: { organizationId },
    data: {
      odooWorkerBackoffUntil: new Date(now.getTime() + delay),
    },
  });
}

/**
 * Controlled background recovery for Rack Centre.
 * Detects Odoo reachability, drains pending outbound events, and resumes inbound sync.
 * Single-flight via DB lock. Does not replay historical simulated successes.
 */
export async function runOdooResilienceWorker(options?: {
  organizationId?: string;
}): Promise<ResilienceWorkerResult> {
  const organizationId = options?.organizationId ?? getOdooSyncOrganizationId();
  if (!organizationId) {
    return {
      organizationId: "",
      skipped: true,
      skipReason: "ODOO_SYNC_ORGANIZATION_ID is not configured",
      reachable: null,
      outboundAttempted: 0,
      outboundSucceeded: 0,
      outboundFailed: 0,
      inboundStatus: null,
      recoveryStatus: "SKIPPED",
      message: "No Rack Centre sync organization configured.",
    };
  }

  if (!(await isRackCentrePocEnabled(organizationId))) {
    return {
      organizationId,
      skipped: true,
      skipReason: "Rack Centre POC is not enabled",
      reachable: null,
      outboundAttempted: 0,
      outboundSucceeded: 0,
      outboundFailed: 0,
      inboundStatus: null,
      recoveryStatus: "SKIPPED",
      message: "Organization is not the Rack Centre tenant.",
    };
  }

  const organization = await prisma.organization.findFirst({
    where: { id: organizationId, isActive: true, deletedAt: null },
    select: { name: true },
  });
  if (!organization) {
    return {
      organizationId,
      skipped: true,
      skipReason: "Organization not found",
      reachable: null,
      outboundAttempted: 0,
      outboundSucceeded: 0,
      outboundFailed: 0,
      inboundStatus: null,
      recoveryStatus: "SKIPPED",
      message: "Organization not found.",
    };
  }

  const now = new Date();
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId },
    select: { odooWorkerBackoffUntil: true },
  });
  if (settings?.odooWorkerBackoffUntil && settings.odooWorkerBackoffUntil.getTime() > now.getTime()) {
    return {
      organizationId,
      skipped: true,
      skipReason: "backoff",
      reachable: null,
      outboundAttempted: 0,
      outboundSucceeded: 0,
      outboundFailed: 0,
      inboundStatus: null,
      recoveryStatus: "DEFERRED",
      message: `Worker deferred until ${settings.odooWorkerBackoffUntil.toISOString()}.`,
    };
  }

  const lockToken = randomUUID();
  const locked = await acquireWorkerLock(organizationId, lockToken, now);
  if (!locked) {
    return {
      organizationId,
      skipped: true,
      skipReason: "lock_held",
      reachable: null,
      outboundAttempted: 0,
      outboundSucceeded: 0,
      outboundFailed: 0,
      inboundStatus: null,
      recoveryStatus: "SKIPPED",
      message: "Another resilience worker is already running.",
    };
  }

  const ctx = buildWorkerContext(organizationId, organization.name);

  try {
    const probe = await probeOdooConnectivity(organizationId);
    if (!probe.reachable) {
      await applyProbeBackoff(organizationId, now);
      await recordRecovery(organizationId, "DEFERRED", now);
      const outbound = await readOutboundSummary(organizationId);
      return {
        organizationId,
        skipped: false,
        skipReason: null,
        reachable: false,
        outboundAttempted: 0,
        outboundSucceeded: 0,
        outboundFailed: 0,
        inboundStatus: null,
        recoveryStatus: "DEFERRED",
        message:
          probe.error ??
          `Odoo unreachable. ${outbound.pending} pending outbound event(s) retained.`,
      };
    }

    const outboundResult = await processDueOutboundEvents(ctx, { limit: 20 });

    let inboundStatus: string | null = null;
    let inboundFailed = false;
    try {
      const inbound = await syncOdooAccessRequests(ctx, { trigger: "POLL" });
      inboundStatus = inbound.status;
    } catch (error) {
      inboundFailed = true;
      if (error instanceof ServiceError && error.code === "ODOO_SYNC_RATE_LIMITED") {
        inboundStatus = "RATE_LIMITED";
        inboundFailed = false;
      } else {
        const message =
          error instanceof Error ? error.message : "Inbound recovery failed";
        await markOdooUnavailable(organizationId, message, new Date());
        inboundStatus = "FAILED";
      }
    }

    const finishedAt = new Date();
    const recoveryStatus: ResilienceWorkerResult["recoveryStatus"] =
      outboundResult.failed > 0 || inboundFailed
        ? inboundFailed && outboundResult.succeeded === 0
          ? "FAILED"
          : "PARTIAL"
        : "SUCCEEDED";

    await prisma.organizationSettings.update({
      where: { organizationId },
      data: {
        odooLastRecoveryAt: finishedAt,
        odooLastRecoveryStatus: recoveryStatus,
        odooWorkerFailureStreak: 0,
        odooWorkerBackoffUntil: null,
        odooConnectivityState: inboundFailed ? "UNAVAILABLE" : "ONLINE",
      },
    });

    return {
      organizationId,
      skipped: false,
      skipReason: null,
      reachable: !inboundFailed,
      outboundAttempted: outboundResult.attempted,
      outboundSucceeded: outboundResult.succeeded,
      outboundFailed: outboundResult.failed,
      inboundStatus,
      recoveryStatus,
      message:
        recoveryStatus === "SUCCEEDED"
          ? "Odoo reachable. Outbound queue and inbound recovery completed."
          : recoveryStatus === "PARTIAL"
            ? "Odoo reachable with partial recovery. Review Integrations."
            : "Recovery failed after Odoo became reachable.",
    };
  } finally {
    await releaseWorkerLock(organizationId, lockToken);
  }
}
