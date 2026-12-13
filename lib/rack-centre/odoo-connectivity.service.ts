import { prisma } from "@/lib/db/client";
import { formatDisplayDateTime } from "@/lib/datetime/display";
import {
  getOdooClient,
  type OdooClient,
} from "@/lib/integrations/odoo/odoo-client";
import { isOdooConfigured } from "@/lib/integrations/odoo/odoo-config";
import { OdooApiError } from "@/lib/integrations/odoo/odoo-errors";
import { selectCommandCentreImport } from "@/lib/integrations/odoo/odoo-sync-status";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";
import {
  connectivityHeadline,
  formatConnectivityState,
  parseConnectivityState,
  type OdooConnectivityState,
} from "@/lib/rack-centre/odoo-connectivity";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { ServiceError } from "@/lib/services/errors";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

export type OdooConnectivityView = {
  state: OdooConnectivityState;
  stateLabel: string;
  indicator: string;
  label: string;
  detail: string;
  operatingOnCachedData: boolean;
  bannerMessage: string | null;
  lastReachableAt: string | null;
  lastProbeAt: string | null;
  lastSuccessfulInboundAt: string | null;
  lastRecoveryAt: string | null;
  lastRecoveryStatus: string | null;
  lastConnectivityError: string | null;
  pendingOutbound: number;
  configured: boolean;
};

async function assertEnabled(organizationId: string) {
  if (!(await isRackCentrePocEnabled(organizationId))) {
    throw new ServiceError(
      "RACK_CENTRE_DISABLED",
      "Rack Centre POC is not enabled for this organization",
    );
  }
}

export async function readConnectivityState(
  organizationId: string,
): Promise<OdooConnectivityState> {
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId },
    select: { odooConnectivityState: true },
  });
  return parseConnectivityState(settings?.odooConnectivityState);
}

export async function markOdooReachable(organizationId: string, at = new Date()) {
  await prisma.organizationSettings.upsert({
    where: { organizationId },
    update: {
      odooConnectivityState: "ONLINE",
      odooLastReachableAt: at,
      odooLastProbeAt: at,
      odooLastConnectivityError: null,
      odooWorkerFailureStreak: 0,
      odooWorkerBackoffUntil: null,
    },
    create: {
      organizationId,
      odooConnectivityState: "ONLINE",
      odooLastReachableAt: at,
      odooLastProbeAt: at,
    },
  });
}

export async function markOdooUnavailable(
  organizationId: string,
  message: string,
  at = new Date(),
) {
  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId },
    select: { odooWorkerFailureStreak: true },
  });
  const streak = (settings?.odooWorkerFailureStreak ?? 0) + 1;
  await prisma.organizationSettings.upsert({
    where: { organizationId },
    update: {
      odooConnectivityState: "UNAVAILABLE",
      odooLastProbeAt: at,
      odooLastConnectivityError: message.slice(0, 2000),
      odooWorkerFailureStreak: streak,
    },
    create: {
      organizationId,
      odooConnectivityState: "UNAVAILABLE",
      odooLastProbeAt: at,
      odooLastConnectivityError: message.slice(0, 2000),
      odooWorkerFailureStreak: streak,
    },
  });
}

/**
 * Lightweight reachability probe. Does not advance the inbound watermark.
 * Uses a single page (limit 1) so it stays within the vendor rate guidance.
 */
export async function probeOdooConnectivity(
  organizationId: string,
  options?: { client?: OdooClient },
): Promise<{ reachable: boolean; state: OdooConnectivityState; error: string | null }> {
  await assertEnabled(organizationId);
  const now = new Date();

  if (!isOdooConfigured()) {
    const message = "Odoo is not configured (base URL or read token missing).";
    await markOdooUnavailable(organizationId, message, now);
    return { reachable: false, state: "UNAVAILABLE", error: message };
  }

  try {
    const client = options?.client ?? getOdooClient();
    await client.listApprovedAccessRequests({ limit: 1, offset: 0 });
    await markOdooReachable(organizationId, now);
    return { reachable: true, state: "ONLINE", error: null };
  } catch (error) {
    const message =
      error instanceof OdooApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Odoo probe failed";
    await markOdooUnavailable(organizationId, message, now);
    return { reachable: false, state: "UNAVAILABLE", error: message };
  }
}

export async function getOdooConnectivityView(
  organizationId: string,
): Promise<OdooConnectivityView> {
  const [settings, pendingOutbound, successfulRun, importedCount, latestRequest] =
    await Promise.all([
      prisma.organizationSettings.findUnique({
        where: { organizationId },
        select: {
          odooConnectivityState: true,
          odooLastReachableAt: true,
          odooLastProbeAt: true,
          odooLastConnectivityError: true,
          odooLastRecoveryAt: true,
          odooLastRecoveryStatus: true,
          odooInboundWatermark: true,
        },
      }),
      prisma.odooOutboundEvent.count({
        where: {
          organizationId,
          status: "PENDING",
          retryable: true,
        },
      }),
      prisma.odooSyncRun.findFirst({
        where: {
          organizationId,
          status: { in: ["SUCCEEDED", "PARTIAL"] },
          finishedAt: { not: null },
        },
        orderBy: { finishedAt: "desc" },
        select: {
          finishedAt: true,
          requestsSeen: true,
          requestsCreated: true,
          requestsUpdated: true,
          requestsUnchanged: true,
        },
      }),
      prisma.odooAccessRequest.count({ where: { organizationId } }),
      prisma.odooAccessRequest.findFirst({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);

  const importSummary = selectCommandCentreImport({
    successfulRun,
    importedRequestCount: importedCount,
    latestRequestAt: latestRequest?.createdAt ?? null,
  });

  const state = parseConnectivityState(settings?.odooConnectivityState);
  const headline = connectivityHeadline({
    state,
    pendingOutbound,
    lastRecoveryStatus: settings?.odooLastRecoveryStatus ?? null,
    lastReachableAt: settings?.odooLastReachableAt ?? null,
    lastSuccessfulInboundAt: importSummary.lastSuccessfulAt
      ? new Date(importSummary.lastSuccessfulAt)
      : settings?.odooInboundWatermark ?? null,
  });

  const lastSuccessfulInboundAt = importSummary.lastSuccessfulAt
    ? formatDisplayDateTime(importSummary.lastSuccessfulAt)
    : settings?.odooInboundWatermark
      ? formatDisplayDateTime(settings.odooInboundWatermark.toISOString())
      : null;

  return {
    state,
    stateLabel: formatConnectivityState(state),
    indicator: headline.indicator,
    label: headline.label,
    detail: headline.detail,
    operatingOnCachedData: headline.operatingOnCachedData,
    bannerMessage: headline.operatingOnCachedData ? headline.detail : null,
    lastReachableAt: settings?.odooLastReachableAt
      ? formatDisplayDateTime(settings.odooLastReachableAt.toISOString())
      : null,
    lastProbeAt: settings?.odooLastProbeAt
      ? formatDisplayDateTime(settings.odooLastProbeAt.toISOString())
      : null,
    lastSuccessfulInboundAt,
    lastRecoveryAt: settings?.odooLastRecoveryAt
      ? formatDisplayDateTime(settings.odooLastRecoveryAt.toISOString())
      : null,
    lastRecoveryStatus: settings?.odooLastRecoveryStatus ?? null,
    lastConnectivityError: settings?.odooLastConnectivityError ?? null,
    pendingOutbound,
    configured: isOdooConfigured(),
  };
}

export async function getOdooConnectivity(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertEnabled(ctx.organizationId);
  return getOdooConnectivityView(ctx.organizationId);
}
