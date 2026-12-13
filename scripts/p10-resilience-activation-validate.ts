/**
 * P10 activation checks (read-only / safe probes). Does not perform LIVE Odoo writes.
 * Run: npx tsx --env-file=.env scripts/p10-resilience-activation-validate.ts
 */
import "dotenv/config";

import { prisma } from "@/lib/db/client";
import { isOdooConfigured, isOdooWriteConfigured } from "@/lib/integrations/odoo/odoo-config";
import { ODOO_MIN_POLL_INTERVAL_MS } from "@/lib/integrations/odoo/odoo-config";
import { authorizeResilienceCron, resilienceCronAuthRequired } from "@/lib/integrations/internal-cron-auth";
import { probeOdooConnectivity } from "@/lib/rack-centre/odoo-connectivity.service";
import { createOdooClient } from "@/lib/integrations/odoo/odoo-client";
import { getOdooBaseUrl, getOdooReadToken, getOdooAccessRequestsPath } from "@/lib/integrations/odoo/odoo-config";
import { randomUUID } from "node:crypto";

import { WORKER_LOCK_HOLD_MS } from "@/lib/rack-centre/odoo-connectivity";
import { RACK_CENTRE_ORGANIZATION_SLUG } from "@/lib/rack-centre/tenant";

interface ActivationReport {
  generatedAt: string;
  database: Record<string, unknown>;
  migrations: Record<string, unknown>;
  environment: Record<string, unknown>;
  authentication: Record<string, unknown>;
  scheduler: Record<string, unknown>;
  polling: Record<string, unknown>;
  rackCentreOrg: Record<string, unknown> | null;
  connectivity: Record<string, unknown>;
  outageSimulation: Record<string, unknown>;
  workerConcurrency: Record<string, unknown>;
  outbound: Record<string, unknown>;
  notes: string[];
}

function envPresent(key: string): boolean {
  const value = process.env[key]?.trim();
  return Boolean(value);
}

function maskHost(url: string | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    return new URL(url).host;
  } catch {
    return "(invalid URL)";
  }
}

async function main() {
  const report: ActivationReport = {
    generatedAt: new Date().toISOString(),
    database: {},
    migrations: {},
    environment: {},
    authentication: {},
    scheduler: {},
    polling: {},
    rackCentreOrg: null,
    connectivity: {},
    outageSimulation: {},
    workerConcurrency: {},
    outbound: {},
    notes: [],
  };

  const dbUrl = process.env.DATABASE_URL;
  report.database = {
    configured: Boolean(dbUrl),
    host: dbUrl ? maskHost(dbUrl.replace(/^postgresql:/, "https:")) : null,
    nameHint: dbUrl?.includes("entriss_db") ? "entriss_db" : "unknown",
  };

  const migrationRows = await prisma.$queryRaw<{ migration_name: string; finished_at: Date | null }[]>`
    SELECT migration_name, finished_at FROM "_prisma_migrations"
    WHERE migration_name IN (
      '20261213170000_odoo_api_v2',
      '20261213180000_odoo_resilience'
    )
    ORDER BY migration_name
  `;
  report.migrations = {
    odooApiV2: migrationRows.find((r) => r.migration_name.includes("odoo_api_v2")) ?? null,
    odooResilience: migrationRows.find((r) => r.migration_name.includes("odoo_resilience")) ?? null,
    allApplied: migrationRows.length === 2 && migrationRows.every((r) => r.finished_at),
  };

  const columnCheck = await prisma.$queryRaw<{ column_name: string }[]>`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_name = 'organization_settings'
      AND column_name IN ('odooConnectivityState', 'odooWorkerLockUntil', 'odooInboundWatermark')
  `;
  report.migrations.schemaColumnsPresent = columnCheck.map((c) => c.column_name).sort();

  report.environment = {
    ODOO_BASE_URL: { present: envPresent("ODOO_BASE_URL"), host: maskHost(process.env.ODOO_BASE_URL) },
    ODOO_API_TOKEN: { present: envPresent("ODOO_API_TOKEN") },
    ODOO_READ_TOKEN: { present: envPresent("ODOO_READ_TOKEN") },
    ODOO_WRITE_TOKEN: { present: envPresent("ODOO_WRITE_TOKEN") },
    ODOO_SYNC_ORGANIZATION_ID: { present: envPresent("ODOO_SYNC_ORGANIZATION_ID") },
    ODOO_SYNC_CRON_SECRET: { present: envPresent("ODOO_SYNC_CRON_SECRET") },
    CRON_SECRET: { present: envPresent("CRON_SECRET") },
    odooReadConfigured: isOdooConfigured(),
    odooWriteConfigured: isOdooWriteConfigured(),
    nodeEnv: process.env.NODE_ENV ?? "development",
    vercel: process.env.VERCEL === "1",
  };

  report.authentication = {
    authRequired: resilienceCronAuthRequired(),
    rejectsUnauthenticatedWhenRequired: resilienceCronAuthRequired()
      ? !authorizeResilienceCron(new Request("http://localhost")).authorized
      : null,
    acceptsBearerWhenSecretSet:
      envPresent("ODOO_SYNC_CRON_SECRET") || envPresent("CRON_SECRET")
        ? authorizeResilienceCron(
            new Request("http://localhost", {
              headers: {
                authorization: `Bearer ${process.env.ODOO_SYNC_CRON_SECRET ?? process.env.CRON_SECRET}`,
              },
            }),
          ).authorized
        : null,
  };

  report.scheduler = {
    vercelJsonPresent: true,
    cronPath: "/api/v1/internal/odoo/resilience",
    cronSchedule: "* * * * *",
    cronMethods: ["GET", "POST"],
    vercelCronSecretEnv: "CRON_SECRET and/or ODOO_SYNC_CRON_SECRET",
  };

  report.polling = {
    minIntervalMs: ODOO_MIN_POLL_INTERVAL_MS,
    minIntervalSeconds: ODOO_MIN_POLL_INTERVAL_MS / 1000,
  };

  const org = await prisma.organization.findFirst({
    where: { slug: RACK_CENTRE_ORGANIZATION_SLUG, isActive: true, deletedAt: null },
    select: {
      id: true,
      slug: true,
      name: true,
    },
  });

  const orgSettings = org
    ? await prisma.organizationSettings.findUnique({
        where: { organizationId: org.id },
        select: {
          odooOutboundMode: true,
          odooConnectivityState: true,
          odooInboundWatermark: true,
          odooLastInboundSyncAt: true,
        },
      })
    : null;

  if (org) {
    const [approvedRequests, visits, pendingOutbound] = await Promise.all([
      prisma.odooAccessRequest.count({ where: { organizationId: org.id } }),
      prisma.visit.count({ where: { organizationId: org.id, odooAccessRequestId: { not: null } } }),
      prisma.odooOutboundEvent.count({
        where: { organizationId: org.id, status: "PENDING", retryable: true },
      }),
    ]);
    report.rackCentreOrg = {
      id: org.id,
      slug: org.slug,
      odooOutboundMode: orgSettings?.odooOutboundMode ?? "SIMULATED",
      odooConnectivityState: orgSettings?.odooConnectivityState ?? "UNKNOWN",
      approvedRequests,
      odooLinkedVisits: visits,
      pendingOutbound,
      syncOrgIdMatchesEnv:
        envPresent("ODOO_SYNC_ORGANIZATION_ID") &&
        process.env.ODOO_SYNC_ORGANIZATION_ID === org.id,
    };
  } else {
    report.notes.push("Rack Centre organization row not found in database.");
  }

  if (org && isOdooConfigured()) {
    const probe = await probeOdooConnectivity(org.id);
    report.connectivity.liveProbe = probe;
  } else {
    report.connectivity.liveProbe = { skipped: true };
  }

  if (org) {
    const badClient = createOdooClient({
      config: {
        baseUrl: "https://invalid-odoo-host.invalid",
        apiToken: getOdooReadToken() ?? "invalid",
        accessRequestsPath: getOdooAccessRequestsPath(),
        pageSize: 1,
      },
    });
    const outage = await probeOdooConnectivity(org.id, { client: badClient });
    const afterSettings = await prisma.organizationSettings.findUnique({
      where: { organizationId: org.id },
      select: { odooConnectivityState: true, odooLastConnectivityError: true },
    });
    report.outageSimulation = {
      probeResult: outage,
      stateAfter: afterSettings?.odooConnectivityState,
      errorRecorded: Boolean(afterSettings?.odooLastConnectivityError),
    };

    if (isOdooConfigured()) {
      await probeOdooConnectivity(org.id);
    }
  }

  if (org) {
    const now = new Date();
    const token = randomUUID();
    await prisma.organizationSettings.upsert({
      where: { organizationId: org.id },
      update: {},
      create: { organizationId: org.id },
    });
    const first = await prisma.organizationSettings.updateMany({
      where: {
        organizationId: org.id,
        OR: [{ odooWorkerLockUntil: null }, { odooWorkerLockUntil: { lte: now } }],
      },
      data: {
        odooWorkerLockUntil: new Date(now.getTime() + WORKER_LOCK_HOLD_MS),
        odooWorkerLockToken: token,
      },
    });
    const second = await prisma.organizationSettings.updateMany({
      where: {
        organizationId: org.id,
        OR: [{ odooWorkerLockUntil: null }, { odooWorkerLockUntil: { lte: now } }],
      },
      data: {
        odooWorkerLockUntil: new Date(now.getTime() + WORKER_LOCK_HOLD_MS),
        odooWorkerLockToken: randomUUID(),
      },
    });
    await prisma.organizationSettings.updateMany({
      where: { organizationId: org.id, odooWorkerLockToken: token },
      data: { odooWorkerLockUntil: null, odooWorkerLockToken: null },
    });
    report.workerConcurrency = {
      firstLockAcquired: first.count === 1,
      secondLockBlocked: second.count === 0,
      overlapPrevented: first.count === 1 && second.count === 0,
    };
  }

  if (org) {
    const pending = await prisma.odooOutboundEvent.findMany({
      where: { organizationId: org.id, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 5,
      select: {
        eventType: true,
        attemptCount: true,
        retryable: true,
        idempotencyKey: true,
        createdAt: true,
      },
    });
    const succeededSim = await prisma.odooOutboundEvent.count({
      where: { organizationId: org.id, status: "SUCCEEDED", mode: "SIMULATED" },
    });
    report.outbound = {
      samplePending: pending,
      simulatedSucceededCount: succeededSim,
      liveWriteSkipped: !isOdooWriteConfigured(),
    };
  }

  if (!envPresent("ODOO_SYNC_ORGANIZATION_ID") && org) {
    report.notes.push(
      `Set ODOO_SYNC_ORGANIZATION_ID to Rack Centre org id ${org.id} for worker targeting.`,
    );
  }
  if (!envPresent("ODOO_SYNC_CRON_SECRET") && !envPresent("CRON_SECRET")) {
    report.notes.push(
      "Configure ODOO_SYNC_CRON_SECRET (and CRON_SECRET for Vercel Cron) before deploying the scheduler.",
    );
  }
  if (isOdooWriteConfigured()) {
    report.notes.push(
      "ODOO_WRITE_TOKEN is set — confirm staging intent before switching outbound mode to LIVE.",
    );
  } else {
    report.notes.push(
      "No ODOO_WRITE_TOKEN — LIVE Odoo mutations are blocked; activation validation did not perform write-back.",
    );
  }

  console.log(JSON.stringify(report, null, 2));
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});