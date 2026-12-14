/**
 * Controlled Odoo API v2.0 LIVE staging validation.
 * Uses Entriss Odoo clients only. Does not replay historical outbound events.
 * No cards. No Prembly. Staging host required.
 *
 * Run: npx tsx --env-file=.env scripts/odoo-v2-live-staging-validate.ts
 */
import "dotenv/config";

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  getOdooAccessRequestBasePath,
  getOdooBaseUrl,
  getOdooWriteToken,
  isOdooConfigured,
  isOdooWriteConfigured,
} from "@/lib/integrations/odoo/odoo-config";
import { getOdooClient } from "@/lib/integrations/odoo/odoo-client";
import type { OdooAccessRequestDto } from "@/lib/integrations/odoo/odoo-dto";
import { OdooApiError } from "@/lib/integrations/odoo/odoo-errors";
import {
  createOdooWriteClient,
  readReturnedExternalRef,
  readReturnedOdooVisitorId,
} from "@/lib/integrations/odoo/odoo-write-client";

const EXTERNAL_REF = `entriss-live-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;
const RAW_OUT = join(
  process.cwd(),
  "rackcentre",
  "analysis",
  "_odoo-v2-live-staging-raw.json",
);

function maskHost(url: string | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    return new URL(url).host;
  } catch {
    return "(invalid)";
  }
}

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const date = new Date(hasZone ? trimmed : `${trimmed}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function windowOf(request: OdooAccessRequestDto) {
  const start = asDate(request.startDate ?? (request as { start_date?: string }).start_date);
  const end = asDate(request.endDate ?? (request as { end_date?: string }).end_date);
  return { start, end };
}

function pickActiveRequest(requests: OdooAccessRequestDto[], now: Date) {
  const active: OdooAccessRequestDto[] = [];
  const notEnded: OdooAccessRequestDto[] = [];
  for (const request of requests) {
    const { start, end } = windowOf(request);
    if (!request.reference || !start || !end) {
      continue;
    }
    if (end.getTime() >= now.getTime()) {
      notEnded.push(request);
      if (start.getTime() <= now.getTime()) {
        active.push(request);
      }
    }
  }
  active.sort((a, b) => {
    const aEnd = windowOf(a).end?.getTime() ?? 0;
    const bEnd = windowOf(b).end?.getTime() ?? 0;
    return aEnd - bEnd;
  });
  notEnded.sort((a, b) => {
    const aStart = windowOf(a).start?.getTime() ?? 0;
    const bStart = windowOf(b).start?.getTime() ?? 0;
    return aStart - bStart;
  });
  return { active, notEnded };
}

async function tryDbOutboundSnapshot(): Promise<Record<string, unknown>> {
  try {
    const { prisma } = await import("@/lib/db/client");
    const org = await prisma.organization.findFirst({
      where: { slug: "rack-centre", isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!org) {
      await prisma.$disconnect();
      return { available: false, reason: "rack-centre organization not found" };
    }
    const [pending, simulatedSucceeded, settings] = await Promise.all([
      prisma.odooOutboundEvent.findMany({
        where: { organizationId: org.id, status: "PENDING", retryable: true },
        select: {
          eventType: true,
          mode: true,
          attemptCount: true,
          idempotencyKey: true,
        },
        orderBy: { createdAt: "asc" },
        take: 20,
      }),
      prisma.odooOutboundEvent.count({
        where: { organizationId: org.id, status: "SUCCEEDED", mode: "SIMULATED" },
      }),
      prisma.organizationSettings.findUnique({
        where: { organizationId: org.id },
        select: { odooOutboundMode: true },
      }),
    ]);
    await prisma.$disconnect();
    return {
      available: true,
      organizationId: org.id,
      outboundMode: settings?.odooOutboundMode ?? null,
      pendingRetryable: pending.length,
      pendingSample: pending.slice(0, 5),
      simulatedSucceeded,
      note: "Historical pending/simulated events were not drained or replayed.",
    };
  } catch (error) {
    return {
      available: false,
      reason: error instanceof Error ? error.message : "database unavailable",
    };
  }
}

async function trySetLiveMode(organizationId: string): Promise<Record<string, unknown>> {
  try {
    const { prisma } = await import("@/lib/db/client");
    const before = await prisma.organizationSettings.findUnique({
      where: { organizationId },
      select: { odooOutboundMode: true },
    });
    const previousMode = before?.odooOutboundMode ?? "SIMULATED";
    await prisma.organizationSettings.upsert({
      where: { organizationId },
      update: { odooOutboundMode: "LIVE" },
      create: { organizationId, odooOutboundMode: "LIVE" },
    });
    await prisma.$disconnect();
    return { ok: true, previousMode, testMode: "LIVE" };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "database unavailable",
      note: "Write validation still runs through Entriss Odoo write client.",
    };
  }
}

async function main() {
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    externalRef: EXTERNAL_REF,
  };

  const baseUrl = getOdooBaseUrl();
  const host = maskHost(baseUrl);
  const staging =
    Boolean(host) && (host!.includes("staging") || host!.includes("dev.odoo.com"));
  report.host = {
    host,
    staging,
    configured: isOdooConfigured(),
    writeTokenPresent: Boolean(getOdooWriteToken()?.trim()),
    writeConfigured: isOdooWriteConfigured(),
    writeTokenLength: getOdooWriteToken()?.trim().length ?? 0,
    accessRequestBasePath: getOdooAccessRequestBasePath(),
  };

  if (!staging) {
    throw new Error(`Refusing to run: Odoo host is not staging (${host ?? "missing"}).`);
  }
  if (!isOdooWriteConfigured()) {
    throw new Error("ODOO_WRITE_TOKEN is not configured.");
  }

  const client = getOdooClient();
  const readProbe = await client.listApprovedAccessRequests({ limit: 1, offset: 0 });
  report.readProbe = {
    ok: true,
    count: readProbe.count,
    total: readProbe.total,
  };

  const now = new Date();
  const collected = await client.collectApprovedAccessRequests({
    dateFrom: "2026-11-01",
    dateTo: "2027-01-31",
  });
  const { active, notEnded } = pickActiveRequest(collected.requests, now);
  const chosen = active[0] ?? notEnded[0] ?? null;
  report.requestSearch = {
    collected: collected.requests.length,
    activeCount: active.length,
    notEndedCount: notEnded.length,
    selection: chosen
      ? active[0]
        ? "currently_active_window"
        : "approved_not_ended_upcoming"
      : "none",
  };

  if (!chosen?.reference) {
    writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
    throw new Error("No approved staging request with a usable (not-ended) access window.");
  }

  const { start, end } = windowOf(chosen);
  report.request = {
    reference: chosen.reference,
    organization: chosen.organization ?? null,
    startDate: start?.toISOString() ?? null,
    endDate: end?.toISOString() ?? null,
    visitorCountBefore: chosen.visitors?.length ?? 0,
    currentlyActive: Boolean(
      start && end && start.getTime() <= now.getTime() && now.getTime() <= end.getTime(),
    ),
  };

  const dbSnapshot = await tryDbOutboundSnapshot();
  report.outboundBefore = dbSnapshot;
  if (dbSnapshot.available && typeof dbSnapshot.organizationId === "string") {
    report.modeSwitch = await trySetLiveMode(dbSnapshot.organizationId);
  } else {
    report.modeSwitch = {
      ok: false,
      note: "Database unavailable for mode switch; LIVE write path exercised via write client.",
    };
  }

  const write = createOdooWriteClient({
    baseUrl: baseUrl as string,
    writeToken: getOdooWriteToken() as string,
    accessRequestBasePath: getOdooAccessRequestBasePath(),
  });

  let addOnce;
  try {
    addOnce = await write.addVisitor(chosen.reference, {
      name: "Entriss Live Staging Visitor",
      company: "Entriss POC",
      designation: "Staging validation",
      email: "staging.validation@entriss.example",
      external_ref: EXTERNAL_REF,
    });
  } catch (error) {
    if (error instanceof OdooApiError) {
      report.addVisitor = {
        failed: true,
        status: error.status,
        code: error.code,
        retryable: error.retryable,
        message: error.message,
      };
      report.remainingIssues = [
        "Staging Odoo rejected the write. Entriss did not fabricate success.",
        "Confirm Rack Centre has enabled API writes on this staging host for the write token.",
        "ODOO_WRITE_TOKEN must be the dedicated write credential, not only the read token.",
      ];
      writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
      console.log(JSON.stringify(report, null, 2));
      throw error;
    }
    throw error;
  }
  const odooVisitorId = readReturnedOdooVisitorId(addOnce.visitor);
  report.addVisitor = {
    statusCode: addOnce.statusCode,
    changed: addOnce.changed,
    odooVisitorId,
    externalRef: readReturnedExternalRef(addOnce.visitor),
    checkInStatus:
      addOnce.visitor?.check_in_status ?? addOnce.visitor?.checkInStatus ?? null,
    acknowledgment: {
      changed: addOnce.body.changed === true,
      hasVisitor: Boolean(addOnce.visitor),
      keys: Object.keys(addOnce.body),
    },
  };
  if (!odooVisitorId) {
    throw new Error("Odoo did not return a visitor id.");
  }

  const addAgain = await write.addVisitor(chosen.reference, {
    name: "Entriss Live Staging Visitor",
    company: "Entriss POC",
    designation: "Staging validation",
    email: "staging.validation@entriss.example",
    external_ref: EXTERNAL_REF,
  });
  const againId = readReturnedOdooVisitorId(addAgain.visitor);
  report.addVisitorIdempotent = {
    statusCode: addAgain.statusCode,
    changed: addAgain.changed,
    odooVisitorId: againId,
    sameVisitor: againId === odooVisitorId,
  };

  const refreshed = await client.getAccessRequestByReference(chosen.reference);
  const matched = (refreshed?.visitors ?? []).find((visitor) => {
    const id = visitor.id != null ? String(visitor.id) : null;
    const ext =
      visitor.externalRef ??
      (visitor as { external_ref?: string | null }).external_ref ??
      null;
    return id === odooVisitorId || ext === EXTERNAL_REF;
  });
  const duplicates = (refreshed?.visitors ?? []).filter((visitor) => {
    const ext =
      visitor.externalRef ??
      (visitor as { external_ref?: string | null }).external_ref ??
      null;
    return ext === EXTERNAL_REF;
  });
  report.reconcileRead = {
    found: Boolean(matched),
    odooVisitorId: matched?.id != null ? String(matched.id) : null,
    externalRef:
      matched?.externalRef ??
      (matched as { external_ref?: string | null } | undefined)?.external_ref ??
      null,
    checkInStatus:
      matched?.checkInStatus ??
      (matched as { check_in_status?: string | null } | undefined)?.check_in_status ??
      null,
    duplicateExternalRefCount: duplicates.length,
  };

  const checkIn = await write.checkIn(odooVisitorId, {});
  report.checkIn = {
    statusCode: checkIn.statusCode,
    changed: checkIn.changed,
    checkInStatus:
      checkIn.visitor?.check_in_status ?? checkIn.visitor?.checkInStatus ?? null,
    acknowledgmentKeys: Object.keys(checkIn.body),
  };

  const checkInAgain = await write.checkIn(odooVisitorId, {});
  report.checkInIdempotent = {
    statusCode: checkInAgain.statusCode,
    changed: checkInAgain.changed,
    checkInStatus:
      checkInAgain.visitor?.check_in_status ?? checkInAgain.visitor?.checkInStatus ?? null,
  };

  const afterIn = await client.getAccessRequestByReference(chosen.reference);
  const visitorAfterIn = (afterIn?.visitors ?? []).find(
    (visitor) => String(visitor.id) === odooVisitorId,
  );
  report.checkInConfirm = {
    checkInStatus:
      visitorAfterIn?.checkInStatus ??
      (visitorAfterIn as { check_in_status?: string | null } | undefined)?.check_in_status ??
      null,
  };

  const checkOut = await write.checkOut(odooVisitorId, {});
  report.checkOut = {
    statusCode: checkOut.statusCode,
    changed: checkOut.changed,
    checkInStatus:
      checkOut.visitor?.check_in_status ?? checkOut.visitor?.checkInStatus ?? null,
    acknowledgmentKeys: Object.keys(checkOut.body),
  };

  const checkOutAgain = await write.checkOut(odooVisitorId, {});
  report.checkOutIdempotent = {
    statusCode: checkOutAgain.statusCode,
    changed: checkOutAgain.changed,
    checkInStatus:
      checkOutAgain.visitor?.check_in_status ??
      checkOutAgain.visitor?.checkInStatus ??
      null,
  };

  const afterOut = await client.getAccessRequestByReference(chosen.reference);
  const visitorAfterOut = (afterOut?.visitors ?? []).find(
    (visitor) => String(visitor.id) === odooVisitorId,
  );
  const stillOnlyOne = (afterOut?.visitors ?? []).filter((visitor) => {
    const ext =
      visitor.externalRef ??
      (visitor as { external_ref?: string | null }).external_ref ??
      null;
    return ext === EXTERNAL_REF;
  });
  report.checkOutConfirm = {
    checkInStatus:
      visitorAfterOut?.checkInStatus ??
      (visitorAfterOut as { check_in_status?: string | null } | undefined)?.check_in_status ??
      null,
    duplicateExternalRefCount: stillOnlyOne.length,
  };

  report.agreement = {
    odooVisitorId,
    externalRef: EXTERNAL_REF,
    finalStatus:
      visitorAfterOut?.checkInStatus ??
      (visitorAfterOut as { check_in_status?: string | null } | undefined)?.check_in_status ??
      null,
    noDuplicateVisitor: stillOnlyOne.length === 1,
    cardsTouched: false,
    historicalOutboundReplayed: false,
    writePath: "Entriss odoo-write-client (LIVE token)",
  };

  writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
