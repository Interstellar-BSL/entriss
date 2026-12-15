/**
 * P5 — Manual visitor override validation (Entriss path + optional authorized LIVE Odoo).
 *
 * Default: preflight + unit-path checks only (no mutations).
 * Live mutations require:
 *   ODOO_AUTHORIZED_LIVE_OPS=1
 *   P5_RUN_LIVE=1
 *   P5_TEST_EMAIL=<authorized mailbox>
 *
 * Does NOT flip organization outbound mode to LIVE.
 * Does NOT claim physical kiosk acceptance.
 *
 * Run:
 *   npx tsx --env-file=.env scripts/p5-manual-override-validate.ts
 *   npx tsx --env-file=.env scripts/p5-manual-override-validate.ts  # with P5_RUN_LIVE=1 in env
 */
import "dotenv/config";

import { createHash, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { prisma } from "@/lib/db/client";
import {
  getOdooAccessRequestBasePath,
  getOdooBaseUrl,
  getOdooWriteToken,
  isAuthorizedLiveOutboundEnabled,
  isOdooConfigured,
  isOdooWriteConfigured,
} from "@/lib/integrations/odoo/odoo-config";
import { getOdooClient } from "@/lib/integrations/odoo/odoo-client";
import type { OdooAccessRequestDto } from "@/lib/integrations/odoo/odoo-dto";
import {
  createOdooWriteClient,
  readReturnedOdooVisitorId,
} from "@/lib/integrations/odoo/odoo-write-client";
import { Prisma } from "@prisma/client";
import { isApprovedAccessRequest } from "@/lib/rack-centre/batch-registration";
import { addVisitorToAccessRequest } from "@/lib/rack-centre/batch-registration.service";
import { parseOutboundMode } from "@/lib/rack-centre/odoo-outbound";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import type { TenantContext } from "@/lib/tenant/tenant-context";

const DAY = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const RAW_OUT = join(process.cwd(), "rackcentre", "analysis", "_p5-manual-override-raw.json");
const RUN_LIVE = ["1", "true", "yes"].includes((process.env.P5_RUN_LIVE ?? "").trim().toLowerCase());
const TEST_EMAIL = (process.env.P5_TEST_EMAIL ?? process.env.HSE_NOTIFICATION_TEST_TO ?? "")
  .trim()
  .toLowerCase();

function maskHost(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return "(invalid)";
  }
}

function tokenFingerprint(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  return createHash("sha256").update(value.trim()).digest("hex").slice(0, 12);
}

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const date = new Date(hasZone ? trimmed : `${trimmed}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isActive(request: OdooAccessRequestDto, now: Date) {
  const start = asDate(request.startDate);
  const end = asDate(request.endDate);
  return Boolean(
    request.reference &&
      start &&
      end &&
      start.getTime() <= now.getTime() &&
      end.getTime() >= now.getTime() &&
      String(request.state ?? "").toLowerCase() === "approved",
  );
}

async function collectActive(now: Date) {
  const client = getOdooClient();
  const collected = await client.collectApprovedAccessRequests({
    dateFrom: "2026-11-01",
    dateTo: "2027-01-31",
  });
  return collected.requests.filter((row) => isActive(row, now));
}

async function main() {
  const report: Record<string, unknown> = {
    at: new Date().toISOString(),
    runLive: RUN_LIVE,
    host: maskHost(getOdooBaseUrl()),
    writeTokenFingerprint: tokenFingerprint(getOdooWriteToken()),
  };

  const neon = await prisma.$queryRaw<{ ok: number }[]>`SELECT 1::int AS ok`;
  report.neon = { reachable: neon[0]?.ok === 1 };

  const orgId = process.env.ODOO_SYNC_ORGANIZATION_ID?.trim();
  const org = orgId
    ? await prisma.organization.findFirst({
        where: { id: orgId },
        select: { id: true, name: true, slug: true },
      })
    : await prisma.organization.findFirst({
        where: { slug: "rack-centre" },
        select: { id: true, name: true, slug: true },
      });
  report.organization = org;

  const settings = org
    ? await prisma.organizationSettings.findUnique({
        where: { organizationId: org.id },
        select: { odooOutboundMode: true },
      })
    : null;
  const outboundMode = parseOutboundMode(settings?.odooOutboundMode) ?? "SIMULATED";
  report.outboundMode = outboundMode;
  report.odooConfigured = isOdooConfigured();
  report.writeConfigured = isOdooWriteConfigured();
  report.authorizedLiveOps = isAuthorizedLiveOutboundEnabled();

  const pendingLiveReplay = org
    ? await prisma.odooOutboundEvent.count({
        where: {
          organizationId: org.id,
          mode: "LIVE",
          status: { in: ["PENDING"] },
          retryable: true,
        },
      })
    : 0;
  report.pendingLiveEvents = pendingLiveReplay;

  report.preflight = {
    neonOk: neon[0]?.ok === 1,
    orgFound: Boolean(org),
    stagingHost: Boolean(maskHost(getOdooBaseUrl())?.includes("staging") || maskHost(getOdooBaseUrl())?.includes("dev.odoo.com")),
    orgModeRemainsSimulated: outboundMode === "SIMULATED",
    noHistoricalLiveReplayRisk: pendingLiveReplay === 0,
    approvedHelper: isApprovedAccessRequest("approved") && !isApprovedAccessRequest("cancelled"),
  };

  if (!RUN_LIVE) {
    report.verdict = {
      mutations: "skipped",
      note: "Set P5_RUN_LIVE=1, ODOO_AUTHORIZED_LIVE_OPS=1, and P5_TEST_EMAIL to run controlled LIVE add.",
    };
    writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  if (!org) {
    throw new Error("Rack Centre organization not found.");
  }
  if (outboundMode !== "SIMULATED") {
    throw new Error(`Refusing LIVE P5 while org outbound mode is ${outboundMode}. Expected SIMULATED.`);
  }
  if (!isAuthorizedLiveOutboundEnabled()) {
    throw new Error("ODOO_AUTHORIZED_LIVE_OPS must be enabled for P5 LIVE.");
  }
  if (!isOdooWriteConfigured()) {
    throw new Error("ODOO_WRITE_TOKEN required for P5 LIVE.");
  }
  if (!TEST_EMAIL || !TEST_EMAIL.includes("@")) {
    throw new Error("P5_TEST_EMAIL (authorized mailbox) required for LIVE invitation.");
  }
  if (pendingLiveReplay > 0) {
    throw new Error(`Refusing LIVE P5: ${pendingLiveReplay} pending LIVE outbound events exist.`);
  }

  const now = new Date();
  const active = await collectActive(now);
  const chosen = active[0];
  if (!chosen?.reference) {
    throw new Error("No currently active approved Odoo request found for staging.");
  }
  report.chosenRequest = {
    reference: chosen.reference,
    odooId: chosen.id,
    organization: chosen.organization ?? null,
    start: chosen.startDate,
    end: chosen.endDate,
    visitors: chosen.visitors?.length ?? 0,
  };

  const upserted = await prisma.odooAccessRequest.upsert({
    where: {
      organizationId_odooId: {
        organizationId: org.id,
        odooId: String(chosen.id),
      },
    },
    create: {
      id: randomUUID(),
      organizationId: org.id,
      odooId: String(chosen.id),
      reference: chosen.reference,
      companyName: chosen.organization ?? null,
      sourceStatus: "approved",
      windowStart: asDate(chosen.startDate),
      windowEnd: asDate(chosen.endDate),
      rawSnapshot: chosen as unknown as Prisma.InputJsonValue,
    },
    update: {
      reference: chosen.reference,
      companyName: chosen.organization ?? null,
      sourceStatus: "approved",
      windowStart: asDate(chosen.startDate),
      windowEnd: asDate(chosen.endDate),
      rawSnapshot: chosen as unknown as Prisma.InputJsonValue,
    },
    select: { id: true, reference: true, sourceStatus: true, windowEnd: true },
  });

  const operator = await prisma.user.findFirst({
    where: { isActive: true, deletedAt: null },
    select: { id: true, email: true, name: true },
    orderBy: { createdAt: "asc" },
  });

  const ctx: TenantContext = {
    userId: operator?.id ?? "p5-validation",
    email: operator?.email ?? "p5@rackcentre.local",
    systemRole: "SYSTEM_OWNER",
    organizationId: org.id,
    activeOrganization: { id: org.id, name: org.name, slug: org.slug },
    role: "owner",
    memberId: null,
    roleId: null,
    permissions: [
      PERMISSIONS.ACCESS_REQUEST_READ,
      PERMISSIONS.VISITOR_CREATE,
      PERMISSIONS.INTEGRATION_SYNC,
    ],
    isSystemOwner: true,
  };

  const stamp = Date.now().toString(36);
  const fullName = `P5 Override ${stamp}`;
  const added = await addVisitorToAccessRequest(ctx, upserted.id, {
    fullName,
    company: chosen.organization ?? "Rack Centre Staging",
    email: TEST_EMAIL,
    phone: "+2348000000099",
    reason: `P5 controlled staging override ${DAY} — unplanned specialist support validation.`,
    operatorConfirmed: true,
    authorizeLiveOdooSync: true,
  });

  report.addVisitor = {
    fullName: added.fullName,
    visitorId: added.visitorId,
    requestVisitorId: added.requestVisitorId,
    visitId: added.visitId,
    reference: added.reference,
    odooSync: added.odooSync,
    invitation: added.invitation,
  };

  const link = await prisma.odooRequestVisitor.findFirst({
    where: { id: added.requestVisitorId, organizationId: org.id },
    select: { odooVisitorId: true, externalRef: true },
  });
  report.reconciled = link;

  // Idempotent repeat via write client with same external_ref
  if (link?.externalRef && added.odooSync.odooVisitorId) {
    const write = createOdooWriteClient({
      baseUrl: getOdooBaseUrl() as string,
      writeToken: getOdooWriteToken() as string,
      accessRequestBasePath: getOdooAccessRequestBasePath(),
    });
    const again = await write.addVisitor(chosen.reference, {
      name: fullName,
      email: TEST_EMAIL,
      external_ref: link.externalRef,
    });
    report.idempotent = {
      statusCode: again.statusCode,
      odooVisitorId: readReturnedOdooVisitorId(again.visitor),
      sameId: readReturnedOdooVisitorId(again.visitor) === added.odooSync.odooVisitorId,
    };
  }

  const audit = await prisma.auditLog.findFirst({
    where: {
      organizationId: org.id,
      action: "VISITOR_ADDED",
      resourceId: upserted.id,
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      actorId: true,
      createdAt: true,
      metadata: true,
    },
  });
  report.overrideAudit = {
    id: audit?.id ?? null,
    actorId: audit?.actorId ?? null,
    operatorEmail: operator?.email ?? null,
    createdAt: audit?.createdAt?.toISOString() ?? null,
    reason:
      audit?.metadata && typeof audit.metadata === "object" && !Array.isArray(audit.metadata)
        ? (audit.metadata as Record<string, unknown>).reason ?? null
        : null,
  };

  // API-level check-in only when Odoo visitor id exists — not a physical kiosk claim
  if (added.odooSync.odooVisitorId) {
    const write = createOdooWriteClient({
      baseUrl: getOdooBaseUrl() as string,
      writeToken: getOdooWriteToken() as string,
      accessRequestBasePath: getOdooAccessRequestBasePath(),
    });
    const at = new Date().toISOString();
    try {
      const checkIn = await write.checkIn(added.odooSync.odooVisitorId, { at });
      report.checkInApi = {
        statusCode: checkIn.statusCode,
        changed: checkIn.changed,
        visitorId: readReturnedOdooVisitorId(checkIn.visitor),
        checkInStatus:
          checkIn.visitor && typeof checkIn.visitor === "object"
            ? (checkIn.visitor as Record<string, unknown>).check_in_status ?? null
            : null,
        physicallyVerified: false,
      };
    } catch (error) {
      report.checkInApi = {
        error: error instanceof Error ? error.message : String(error),
        physicallyVerified: false,
      };
    }
  }

  report.verdict = {
    localVisitorCreated: Boolean(added.visitorId),
    odooLiveSucceeded: added.odooSync.status === "SUCCEEDED" && added.odooSync.mode === "LIVE",
    odooVisitorId: added.odooSync.odooVisitorId,
    invitationStatus: added.invitation?.emailStatus ?? null,
    invitationDeferred: added.odooSync.invitationDeferred,
    orgModeStillSimulated: outboundMode === "SIMULATED",
    physicalKiosk: "not_claimed",
  };

  writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
