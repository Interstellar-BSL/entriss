import { prisma } from "@/lib/db/client";
import { asBlob, resolveFingerprintDeviceConfig } from "@/lib/devices/config";
import { getBioStarConfigSummary } from "@/lib/integrations/biostar/biostar-config";
import { getBioStarConnection } from "@/lib/integrations/biostar/biostar-connection";
import { isOdooConfigured, isOdooWriteConfigured } from "@/lib/integrations/odoo/odoo-config";
import { getGraphSenderEmail, isGraphConfigured } from "@/lib/integrations/microsoft/graph-config";
import { isSmtpConfigured } from "@/lib/notifications/channels/smtp.transport";
import {
  getOdooConnectivityView,
  type OdooConnectivityView,
} from "@/lib/rack-centre/odoo-connectivity.service";
import {
  EMPTY_OUTBOUND_SUMMARY,
  readOutboundSummary,
  type OutboundSyncSummary,
} from "@/lib/rack-centre/odoo-outbound.service";
import {
  isPremblyServerConfigured,
  premblyEndpointHost,
} from "@/lib/rack-centre/prembly-nin-basic";
import {
  listOdooSyncRuns,
  type OdooSyncRunSummary,
} from "@/lib/services/odoo-sync.service";
import type { TenantContext } from "@/lib/tenant/tenant-context";

import { loadKantechBoardFacts } from "@/lib/rack-centre/kantech-simulation.service";

import {
  assembleIntegrationsBoard,
  type BioStarBoardFacts,
  type EmailBoardFacts,
  type HidBoardFacts,
  type IntegrationsBoardModel,
  type KantechBoardFacts,
  type OdooBoardFacts,
  type PremblyBoardFacts,
} from "./integrations-board-model";

export type IntegrationsPageData = {
  model: IntegrationsBoardModel;
  odoo: {
    runs: OdooSyncRunSummary[];
    outbound: OutboundSyncSummary;
    connectivity: OdooConnectivityView | null;
  };
};

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function countStatus(
  groups: Array<{ status: string; _count: { _all: number } }>,
  status: string,
) {
  return groups.find((group) => group.status === status)?._count._all ?? 0;
}

async function loadOdoo(ctx: TenantContext, includeRuns = false): Promise<{
  facts: OdooBoardFacts;
  runs: OdooSyncRunSummary[];
  outbound: OutboundSyncSummary;
  connectivity: OdooConnectivityView | null;
}> {
  const emptyFacts: OdooBoardFacts = {
    inboundConfigured: isOdooConfigured(),
    writeConfigured: isOdooWriteConfigured(),
    mode: "SIMULATED",
    connectivity: "UNKNOWN",
    connectivityLabel: "Could not be loaded",
    inboundSucceeded: 0,
    inboundFailed: 0,
    inboundAbandoned: 0,
    inboundPartial: 0,
    inboundRunning: 0,
    outboundSucceeded: 0,
    outboundFailed: 0,
    outboundPending: 0,
    outboundLiveSucceeded: 0,
    outboundSimulatedSucceeded: 0,
    lastInboundAt: null,
    lastOutboundAt: null,
    lastProbeAt: null,
  };

  const [runsResult, outboundResult, connectivityResult, inboundGroups, latestInbound, latestOutbound, settings] =
    await Promise.allSettled([
      includeRuns ? listOdooSyncRuns(ctx) : Promise.resolve({ items: [] as OdooSyncRunSummary[] }),
      readOutboundSummary(ctx.organizationId),
      getOdooConnectivityView(ctx.organizationId),
      prisma.odooSyncRun.groupBy({
        by: ["status"],
        where: { organizationId: ctx.organizationId },
        _count: { _all: true },
      }),
      prisma.odooSyncRun.findFirst({
        where: { organizationId: ctx.organizationId },
        orderBy: { startedAt: "desc" },
        select: { startedAt: true, finishedAt: true },
      }),
      prisma.odooOutboundEvent.findFirst({
        where: { organizationId: ctx.organizationId },
        orderBy: { updatedAt: "desc" },
        select: { updatedAt: true, lastAttemptAt: true },
      }),
      prisma.organizationSettings.findUnique({
        where: { organizationId: ctx.organizationId },
        select: { odooOutboundMode: true, odooLastProbeAt: true },
      }),
    ]);

  const outbound = outboundResult.status === "fulfilled" ? outboundResult.value : EMPTY_OUTBOUND_SUMMARY;
  const connectivity = connectivityResult.status === "fulfilled" ? connectivityResult.value : null;
  const runs = runsResult.status === "fulfilled" ? runsResult.value.items : [];
  const groups = inboundGroups.status === "fulfilled" ? inboundGroups.value : [];
  const inboundRow = latestInbound.status === "fulfilled" ? latestInbound.value : null;
  const outboundRow = latestOutbound.status === "fulfilled" ? latestOutbound.value : null;
  const settingsRow = settings.status === "fulfilled" ? settings.value : null;
  const failed = [runsResult, outboundResult, connectivityResult, inboundGroups].some(
    (result) => result.status === "rejected",
  );

  return {
    runs,
    outbound,
    connectivity,
    facts: {
      ...emptyFacts,
      mode: settingsRow?.odooOutboundMode === "LIVE" ? "LIVE" : outbound.mode,
      connectivity: connectivity?.state ?? "UNKNOWN",
      connectivityLabel: failed && !connectivity ? "Could not be loaded" : connectivity?.label ?? "Unknown",
      inboundSucceeded: countStatus(groups, "SUCCEEDED"),
      inboundFailed: countStatus(groups, "FAILED"),
      inboundAbandoned: countStatus(groups, "ABANDONED"),
      inboundPartial: countStatus(groups, "PARTIAL"),
      inboundRunning: countStatus(groups, "RUNNING"),
      outboundSucceeded: outbound.succeeded,
      outboundFailed: outbound.failed,
      outboundPending: outbound.pending,
      outboundLiveSucceeded: outbound.liveSucceeded,
      outboundSimulatedSucceeded: outbound.simulatedSucceeded,
      lastInboundAt: iso(inboundRow?.finishedAt ?? inboundRow?.startedAt ?? null),
      lastOutboundAt: iso(outboundRow?.lastAttemptAt ?? outboundRow?.updatedAt ?? null),
      lastProbeAt: iso(settingsRow?.odooLastProbeAt ?? null),
    },
  };
}

async function loadPrembly(organizationId: string): Promise<PremblyBoardFacts> {
  const base: PremblyBoardFacts = {
    configured: isPremblyServerConfigured(),
    host: premblyEndpointHost(),
    verified: 0,
    failed: 0,
    pending: 0,
    manualReview: 0,
    notStarted: 0,
    lastCheckedAt: null,
    loadError: null,
  };
  try {
    const [groups, latest] = await Promise.all([
      prisma.identityVerification.groupBy({
        by: ["status"],
        where: { organizationId },
        _count: { _all: true },
      }),
      prisma.identityVerification.findFirst({
        where: { organizationId, checkedAt: { not: null } },
        orderBy: { checkedAt: "desc" },
        select: { checkedAt: true },
      }),
    ]);
    return {
      ...base,
      verified: countStatus(groups, "VERIFIED"),
      failed: countStatus(groups, "FAILED"),
      pending: countStatus(groups, "PENDING"),
      manualReview: countStatus(groups, "MANUAL_REVIEW"),
      notStarted: countStatus(groups, "NOT_STARTED"),
      lastCheckedAt: iso(latest?.checkedAt ?? null),
    };
  } catch (error) {
    return {
      ...base,
      loadError: error instanceof Error ? error.message : "Prembly activity could not be loaded.",
    };
  }
}

function summarizeVisitorSync(settings: unknown): Pick<
  BioStarBoardFacts,
  "successfulSyncs" | "failedSyncs" | "pendingSyncs" | "revokedSyncs" | "lastSyncAt"
> {
  const links = asBlob(settings) as {
    biostarLinks?: Record<
      string,
      {
        biostarUserId?: string;
        lastSyncedAt?: string;
        lastError?: string | null;
        accessStatus?: string;
      }
    >;
  };
  let successfulSyncs = 0;
  let failedSyncs = 0;
  let pendingSyncs = 0;
  let revokedSyncs = 0;
  let lastSyncAt: string | null = null;
  let lastSyncMs = 0;
  for (const link of Object.values(links.biostarLinks ?? {})) {
    if (link.accessStatus === "revocation_pending") {
      pendingSyncs += 1;
    } else if (link.accessStatus === "revoked") {
      revokedSyncs += 1;
    } else if (link.lastError) {
      failedSyncs += 1;
    } else if (link.biostarUserId) {
      successfulSyncs += 1;
    }
    if (!link.lastSyncedAt) {
      continue;
    }
    const time = Date.parse(link.lastSyncedAt);
    if (Number.isFinite(time) && time >= lastSyncMs) {
      lastSyncMs = time;
      lastSyncAt = new Date(time).toISOString();
    }
  }
  return { successfulSyncs, failedSyncs, pendingSyncs, revokedSyncs, lastSyncAt };
}

function summarizeHid(settings: unknown): HidBoardFacts {
  const config = resolveFingerprintDeviceConfig(settings);
  const blob = asBlob(settings);
  let captured = 0;
  let captureFailed = 0;
  let lastCaptureAt: string | null = null;
  let lastCaptureMs = 0;
  for (const event of Object.values(blob.fingerprintCaptureEvents ?? {})) {
    if (event.outcome === "captured") {
      captured += 1;
    } else if (event.outcome === "failed") {
      captureFailed += 1;
    }
    const time = Date.parse(event.capturedAt);
    if (Number.isFinite(time) && time >= lastCaptureMs) {
      lastCaptureMs = time;
      lastCaptureAt = new Date(time).toISOString();
    }
  }
  let enrolledReferences = 0;
  for (const row of Object.values(blob.biometricEnrollments ?? {})) {
    if (row.status === "enrolled") {
      enrolledReferences += 1;
    }
  }
  return {
    fingerprintEnabled: config.enabled,
    provider: config.provider,
    model: config.model,
    captured,
    captureFailed,
    enrolledReferences,
    lastCaptureAt,
    loadError: null,
  };
}

async function loadEmail(organizationId: string): Promise<EmailBoardFacts> {
  const base: EmailBoardFacts = {
    graphConfigured: isGraphConfigured(),
    smtpConfigured: isSmtpConfigured(),
    graphSender: getGraphSenderEmail() ?? null,
    smtpHost: process.env.SMTP_HOST?.trim() || null,
    sent: 0,
    failed: 0,
    pending: 0,
    other: 0,
    lastActivityAt: null,
    lastStatus: null,
    loadError: null,
  };
  try {
    const [groups, latest] = await Promise.all([
      prisma.emailDeliveryLog.groupBy({
        by: ["status"],
        where: { organizationId },
        _count: { _all: true },
      }),
      prisma.emailDeliveryLog.findFirst({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true, sentAt: true, status: true },
      }),
    ]);
    let sent = 0;
    let failed = 0;
    let pending = 0;
    let other = 0;
    for (const group of groups) {
      const status = group.status.toLowerCase();
      const count = group._count._all;
      if (status === "sent" || status === "delivered") {
        sent += count;
      } else if (status === "failed" || status === "error") {
        failed += count;
      } else if (status === "pending" || status === "queued" || status === "retrying") {
        pending += count;
      } else {
        other += count;
      }
    }
    return {
      ...base,
      sent,
      failed,
      pending,
      other,
      lastActivityAt: iso(latest?.sentAt ?? latest?.createdAt ?? null),
      lastStatus: latest?.status ?? null,
    };
  } catch (error) {
    return {
      ...base,
      loadError: error instanceof Error ? error.message : "Email activity could not be loaded.",
    };
  }
}

export async function loadIntegrationsBoard(
  ctx: TenantContext,
  options?: { includeOdooRuns?: boolean },
): Promise<IntegrationsPageData> {
  const nowMs = Date.now();
  const [odooResult, premblyResult, biostarResult, orgResult, emailResult, kantechResult] =
    await Promise.allSettled([
      loadOdoo(ctx, options?.includeOdooRuns === true),
      loadPrembly(ctx.organizationId),
      getBioStarConnection(ctx.organizationId),
      prisma.organization.findFirst({
        where: { id: ctx.organizationId, deletedAt: null },
        select: { settings: true },
      }),
      loadEmail(ctx.organizationId),
      loadKantechBoardFacts(ctx.organizationId),
    ]);

  const odoo = odooResult.status === "fulfilled" ? odooResult.value : null;
  const summary = getBioStarConfigSummary();
  const connection = biostarResult.status === "fulfilled" ? biostarResult.value : null;
  const settings = orgResult.status === "fulfilled" ? orgResult.value?.settings ?? {} : null;
  const sync =
    settings === null
      ? {
          successfulSyncs: 0,
          failedSyncs: 0,
          pendingSyncs: 0,
          revokedSyncs: 0,
          lastSyncAt: null,
        }
      : summarizeVisitorSync(settings);

  const biostar: BioStarBoardFacts = {
    configured: summary.configured,
    mode: summary.mode,
    storedStatus:
      connection?.status === "CONNECTED" ||
      connection?.status === "DEGRADED" ||
      connection?.status === "DISCONNECTED" ||
      connection?.status === "UNKNOWN"
        ? connection.status
        : null,
    lastSuccessAt: iso(connection?.lastSuccessAt ?? null),
    lastError: connection?.lastError ?? null,
    baseUrl: summary.configured ? summary.baseUrl : null,
    ...sync,
    syncNote:
      orgResult.status === "rejected" ? "Visitor sync totals could not be loaded." : null,
    nowMs,
    loadError: biostarResult.status === "rejected" ? "BioStar status could not be loaded." : null,
  };

  const hid: HidBoardFacts =
    orgResult.status === "rejected" || settings === null
      ? {
          fingerprintEnabled: false,
          provider: "hid-digitalpersona",
          model: null,
          captured: 0,
          captureFailed: 0,
          enrolledReferences: 0,
          lastCaptureAt: null,
          loadError: "HID activity could not be loaded.",
        }
      : summarizeHid(settings);

  const prembly =
    premblyResult.status === "fulfilled"
      ? premblyResult.value
      : {
          configured: isPremblyServerConfigured(),
          host: premblyEndpointHost(),
          verified: 0,
          failed: 0,
          pending: 0,
          manualReview: 0,
          notStarted: 0,
          lastCheckedAt: null,
          loadError: "Prembly activity could not be loaded.",
        };

  const email =
    emailResult.status === "fulfilled"
      ? emailResult.value
      : {
          graphConfigured: isGraphConfigured(),
          smtpConfigured: isSmtpConfigured(),
          graphSender: getGraphSenderEmail() ?? null,
          smtpHost: process.env.SMTP_HOST?.trim() || null,
          sent: 0,
          failed: 0,
          pending: 0,
          other: 0,
          lastActivityAt: null,
          lastStatus: null,
          loadError: "Email activity could not be loaded.",
        };

  const odooFacts: OdooBoardFacts = odoo?.facts ?? {
    inboundConfigured: isOdooConfigured(),
    writeConfigured: isOdooWriteConfigured(),
    mode: "SIMULATED",
    connectivity: "UNKNOWN",
    connectivityLabel: "Could not be loaded",
    inboundSucceeded: 0,
    inboundFailed: 0,
    inboundAbandoned: 0,
    inboundPartial: 0,
    inboundRunning: 0,
    outboundSucceeded: 0,
    outboundFailed: 0,
    outboundPending: 0,
    outboundLiveSucceeded: 0,
    outboundSimulatedSucceeded: 0,
    lastInboundAt: null,
    lastOutboundAt: null,
    lastProbeAt: null,
  };

  return {
    model: assembleIntegrationsBoard({
      odoo: odooFacts,
      prembly,
      biostar,
      hid,
      email,
      kantech:
        kantechResult.status === "fulfilled"
          ? kantechResult.value
          : ({
              provisioned: 0,
              revoked: 0,
              blocked: 0,
              lastActivityAt: null,
            } satisfies KantechBoardFacts),
    }),
    odoo: {
      runs: odoo?.runs ?? [],
      outbound: odoo?.outbound ?? EMPTY_OUTBOUND_SUMMARY,
      connectivity: odoo?.connectivity ?? null,
    },
  };
}
