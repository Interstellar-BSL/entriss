/**
 * Controlled Odoo API v2.0 staging WRITE TOKEN validation.
 * Visitor add + read-back + idempotency only.
 * Does not switch outbound mode to LIVE, does not replay history,
 * does not bulk sync, does not check-in/out, does not touch cards/Prembly.
 *
 * Run: npx tsx --env-file=.env scripts/odoo-v2-write-token-validate.ts
 */
import "dotenv/config";

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { prisma } from "@/lib/db/client";
import {
  getOdooAccessRequestBasePath,
  getOdooApiToken,
  getOdooBaseUrl,
  getOdooReadToken,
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

const DAY = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const EXTERNAL_REF = `entriss-write-token-${DAY}`;
const RAW_OUT = join(
  process.cwd(),
  "rackcentre",
  "analysis",
  "_odoo-v2-write-token-raw.json",
);

const STOP_CODES = new Set([
  "write_not_enabled",
  "read_only_token",
  "request_not_approved",
  "access_ended",
]);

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

function tokenFingerprint(value: string | undefined): string | null {
  if (!value?.trim()) {
    return null;
  }
  return createHash("sha256").update(value.trim()).digest("hex").slice(0, 12);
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
  for (const request of requests) {
    const { start, end } = windowOf(request);
    if (!request.reference || !start || !end) {
      continue;
    }
    if (start.getTime() <= now.getTime() && end.getTime() >= now.getTime()) {
      active.push(request);
    }
  }
  active.sort((a, b) => {
    const aEnd = windowOf(a).end?.getTime() ?? 0;
    const bEnd = windowOf(b).end?.getTime() ?? 0;
    return aEnd - bEnd;
  });
  return active;
}

async function persistExternalRefBeforeWrite(input: {
  organizationId: string;
  reference: string;
  odooId: string | null;
  companyName: string | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  externalRef: string;
}) {
  const branch = await prisma.branch.findFirst({
    where: { organizationId: input.organizationId, deletedAt: null, isActive: true },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (!branch) {
    throw new Error("Rack Centre has no active branch for persistence.");
  }

  const request = await prisma.odooAccessRequest.upsert({
    where: {
      organizationId_odooId: {
        organizationId: input.organizationId,
        odooId: input.odooId ?? input.reference,
      },
    },
    create: {
      organizationId: input.organizationId,
      odooId: input.odooId ?? input.reference,
      reference: input.reference,
      companyName: input.companyName,
      windowStart: input.windowStart,
      windowEnd: input.windowEnd,
      sourceStatus: "approved",
      branchId: branch.id,
      rawSnapshot: {},
    },
    update: {
      reference: input.reference,
      companyName: input.companyName,
      windowStart: input.windowStart,
      windowEnd: input.windowEnd,
      sourceStatus: "approved",
    },
    select: { id: true },
  });

  const partnerKey = `write-token-${input.externalRef}`;
  const email = `write.token.${DAY}@entriss.validation`;
  let visitor = await prisma.visitor.findFirst({
    where: {
      organizationId: input.organizationId,
      OR: [{ odooPartnerId: partnerKey }, { email: { equals: email, mode: "insensitive" } }],
      deletedAt: null,
    },
    select: { id: true },
  });
  if (!visitor) {
    visitor = await prisma.visitor.create({
      data: {
        organizationId: input.organizationId,
        odooPartnerId: partnerKey,
        firstName: "Entriss",
        lastName: "WriteTokenVisitor",
        email,
        company: "Entriss POC",
        isActive: true,
      },
      select: { id: true },
    });
  }

  const existingLink = await prisma.odooRequestVisitor.findFirst({
    where: {
      organizationId: input.organizationId,
      accessRequestId: request.id,
      OR: [{ externalRef: input.externalRef }, { visitorId: visitor.id }],
    },
    select: { id: true, externalRef: true, odooVisitorId: true },
  });

  const link =
    existingLink ??
    (await prisma.odooRequestVisitor.create({
      data: {
        organizationId: input.organizationId,
        accessRequestId: request.id,
        visitorId: visitor.id,
        odooPartnerId: partnerKey,
        externalRef: input.externalRef,
        windowStart: input.windowStart,
        windowEnd: input.windowEnd,
        addedLocally: true,
      },
      select: { id: true, externalRef: true, odooVisitorId: true },
    }));

  if (existingLink && existingLink.externalRef !== input.externalRef) {
    await prisma.odooRequestVisitor.update({
      where: { id: existingLink.id },
      data: { externalRef: input.externalRef },
    });
  }

  return {
    accessRequestId: request.id,
    visitorId: visitor.id,
    linkId: link.id,
    externalRef: input.externalRef,
    odooVisitorIdBefore: link.odooVisitorId,
  };
}

async function persistOdooVisitorId(linkId: string, odooVisitorId: string) {
  return prisma.odooRequestVisitor.update({
    where: { id: linkId },
    data: { odooVisitorId },
    select: { id: true, externalRef: true, odooVisitorId: true },
  });
}

async function main() {
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    externalRef: EXTERNAL_REF,
    scope: "write_token_visitor_add_only",
  };

  const baseUrl = getOdooBaseUrl();
  const host = maskHost(baseUrl);
  const staging =
    Boolean(host) && (host!.includes("staging") || host!.includes("dev.odoo.com"));
  const writeToken = getOdooWriteToken()?.trim();
  const readToken = getOdooReadToken()?.trim();
  const legacyToken = getOdooApiToken()?.trim();

  report.configuration = {
    host,
    staging,
    readConfigured: isOdooConfigured(),
    writeTokenPresent: Boolean(writeToken),
    writeConfigured: isOdooWriteConfigured(),
    writeTokenLength: writeToken?.length ?? 0,
    writeDistinctFromRead: Boolean(
      writeToken && readToken && writeToken !== readToken,
    ),
    writeDistinctFromLegacyApiToken: Boolean(
      writeToken && legacyToken && writeToken !== legacyToken,
    ),
    writeTokenFingerprint: tokenFingerprint(writeToken),
    readTokenFingerprint: tokenFingerprint(readToken),
    accessRequestBasePath: getOdooAccessRequestBasePath(),
    outboundModeSwitchedToLive: false,
    historicalReplay: false,
    checkInOutAttempted: false,
  };

  if (!staging) {
    throw new Error(`Refusing to run: Odoo host is not staging (${host ?? "missing"}).`);
  }
  if (!isOdooWriteConfigured()) {
    throw new Error("ODOO_WRITE_TOKEN is not configured.");
  }

  const org = await prisma.organization.findFirst({
    where: { slug: "rack-centre", isActive: true, deletedAt: null },
    select: { id: true },
  });
  if (!org) {
    throw new Error("rack-centre organization not found");
  }
  await prisma.$queryRaw`SELECT 1`;
  report.database = { reachable: true, organizationIdPresent: true };

  const client = getOdooClient();
  const readProbe = await client.listApprovedAccessRequests({ limit: 1, offset: 0 });
  report.readProbe = {
    ok: true,
    http: 200,
    count: readProbe.count,
    total: readProbe.total,
  };

  const now = new Date();
  const collected = await client.collectApprovedAccessRequests({
    dateFrom: "2026-11-01",
    dateTo: "2027-01-31",
  });
  const active = pickActiveRequest(collected.requests, now);
  const chosen = active[0] ?? null;
  report.requestSearch = {
    collected: collected.requests.length,
    activeCount: active.length,
    selection: chosen ? "currently_active_window" : "none",
  };

  if (!chosen?.reference) {
    writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
    throw new Error("No approved staging request with an active access window.");
  }

  const { start, end } = windowOf(chosen);
  report.request = {
    reference: chosen.reference,
    odooId: chosen.id != null ? String(chosen.id) : null,
    organization: chosen.organization ?? null,
    approvalStatus: chosen.state ?? "approved",
    startDate: start?.toISOString() ?? null,
    endDate: end?.toISOString() ?? null,
    visitorCountBefore: chosen.visitors?.length ?? 0,
    currentlyActive: true,
  };

  const persisted = await persistExternalRefBeforeWrite({
    organizationId: org.id,
    reference: chosen.reference,
    odooId: chosen.id != null ? String(chosen.id) : chosen.reference,
    companyName: chosen.organization ?? null,
    windowStart: start,
    windowEnd: end,
    externalRef: EXTERNAL_REF,
  });
  report.entrissBeforeWrite = persisted;

  const write = createOdooWriteClient({
    baseUrl: baseUrl as string,
    writeToken: writeToken as string,
    accessRequestBasePath: getOdooAccessRequestBasePath(),
  });

  let addOnce;
  try {
    addOnce = await write.addVisitor(chosen.reference, {
      name: "Entriss Write Token Visitor",
      company: "Entriss POC",
      designation: "Write token validation",
      email: `write.token.${DAY}@entriss.validation`,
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
        stopped: STOP_CODES.has(error.code),
      };
      report.remainingBlockers = [
        `Odoo rejected the write (${error.code || error.status}).`,
        "No further mutations were attempted.",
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
    name: addOnce.visitor?.name ?? null,
    externalRef: readReturnedExternalRef(addOnce.visitor),
    requestReference: chosen.reference,
  };
  if (!odooVisitorId) {
    throw new Error("Odoo did not return a visitor id.");
  }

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
  report.readBack = {
    found: Boolean(matched),
    odooVisitorId: matched?.id != null ? String(matched.id) : null,
    name: matched?.name ?? null,
    externalRef:
      matched?.externalRef ??
      (matched as { external_ref?: string | null } | undefined)?.external_ref ??
      null,
    duplicateExternalRefCount: duplicates.length,
    visitorCountAfter: refreshed?.visitors?.length ?? null,
  };

  const stored = await persistOdooVisitorId(persisted.linkId, odooVisitorId);
  report.entrissAfterReadBack = stored;

  const addAgain = await write.addVisitor(chosen.reference, {
    name: "Entriss Write Token Visitor",
    company: "Entriss POC",
    designation: "Write token validation",
    email: `write.token.${DAY}@entriss.validation`,
    external_ref: EXTERNAL_REF,
  });
  const againId = readReturnedOdooVisitorId(addAgain.visitor);
  report.idempotency = {
    statusCode: addAgain.statusCode,
    changed: addAgain.changed,
    odooVisitorId: againId,
    sameVisitorId: againId === odooVisitorId,
  };

  const afterIdempotent = await client.getAccessRequestByReference(chosen.reference);
  const stillOnlyOne = (afterIdempotent?.visitors ?? []).filter((visitor) => {
    const ext =
      visitor.externalRef ??
      (visitor as { external_ref?: string | null }).external_ref ??
      null;
    return ext === EXTERNAL_REF;
  });
  report.idempotency = {
    ...(report.idempotency as object),
    duplicateExternalRefCount: stillOnlyOne.length,
    noDuplicateVisitor: stillOnlyOne.length === 1,
  };

  report.verdict = {
    writeSucceeded: true,
    odooVisitorId,
    externalRef: EXTERNAL_REF,
    idempotent: againId === odooVisitorId && stillOnlyOne.length === 1,
    outboundModeUnchanged: true,
    checkInOutSkipped: true,
  };

  writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  try {
    await prisma.$disconnect();
  } catch {
    /* ignore */
  }
  process.exitCode = 1;
});
