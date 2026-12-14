/**
 * Controlled Odoo API v2.0 staging check-in / checkout write-back validation.
 * Proves LIVE write-client + outbound adapter delivery for movement events.
 * Does NOT claim a full kiosk journey (Prembly/HSE/photo gates not exercised).
 * Does NOT switch organization outbound mode to LIVE.
 * Does NOT replay historical outbound events or invent card returns.
 *
 * Run: npx tsx --env-file=.env scripts/odoo-v2-checkin-checkout-validate.ts
 */
import "dotenv/config";

import { createHash, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/db/client";
import {
  getOdooAccessRequestBasePath,
  getOdooBaseUrl,
  getOdooWriteToken,
  isOdooConfigured,
  isOdooWriteConfigured,
} from "@/lib/integrations/odoo/odoo-config";
import { getOdooClient } from "@/lib/integrations/odoo/odoo-client";
import type { OdooAccessRequestDto, OdooVisitorDto } from "@/lib/integrations/odoo/odoo-dto";
import { OdooApiError } from "@/lib/integrations/odoo/odoo-errors";
import {
  createOdooWriteClient,
  readReturnedOdooVisitorId,
} from "@/lib/integrations/odoo/odoo-write-client";
import { deliverOutbound } from "@/lib/rack-centre/odoo-outbound-adapter";

const PRIOR_REFERENCE = "REQ0000057849";
const PRIOR_VISITOR_ID = "63798";
const PRIOR_EXTERNAL_REF = "entriss-write-token-20261214";
const DAY = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const FALLBACK_EXTERNAL_REF = `entriss-checkin-${DAY}`;
const RAW_OUT = join(
  process.cwd(),
  "rackcentre",
  "analysis",
  "_odoo-v2-checkin-checkout-raw.json",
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
  return {
    start: asDate(request.startDate),
    end: asDate(request.endDate),
  };
}

function isActive(request: OdooAccessRequestDto, now: Date) {
  const { start, end } = windowOf(request);
  return Boolean(
    request.reference &&
      start &&
      end &&
      start.getTime() <= now.getTime() &&
      end.getTime() >= now.getTime(),
  );
}

function findVisitor(
  request: OdooAccessRequestDto,
  odooVisitorId: string,
  externalRef: string,
): OdooVisitorDto | null {
  return (
    (request.visitors ?? []).find((visitor) => {
      const id = visitor.id != null ? String(visitor.id) : null;
      return id === odooVisitorId || visitor.externalRef === externalRef;
    }) ?? null
  );
}

function lagosStamp(date: Date): string {
  // Staging docs use zone-aware gate timestamps, e.g. 2026-12-11T09:28:00+01:00
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}+01:00`;
}

function readCheckInStatus(visitor: OdooVisitorDto | Record<string, unknown> | null) {
  if (!visitor) {
    return null;
  }
  const record = visitor as Record<string, unknown>;
  const status =
    (typeof record.checkInStatus === "string" && record.checkInStatus) ||
    (typeof record.check_in_status === "string" && record.check_in_status) ||
    null;
  return status;
}

async function persistOutboundAcknowledgment(input: {
  organizationId: string;
  eventType: "CHECK_IN" | "CHECK_OUT";
  idempotencyKey: string;
  accessRequestId: string | null;
  visitorId: string | null;
  requestVisitorId: string | null;
  reference: string;
  odooVisitorId: string;
  occurredAt: string;
  statusCode: number;
  changed: boolean;
  acknowledgment: Record<string, unknown> | null;
}) {
  const now = new Date();
  const correlationId = randomUUID();
  const payload = {
    event: input.eventType === "CHECK_IN" ? "check_in" : "check_out",
    eventType: input.eventType,
    occurredAt: input.occurredAt,
    at: input.occurredAt,
    reference: input.reference,
    odooVisitorId: input.odooVisitorId,
    validation: "api_write_back_contract",
  };

  return prisma.odooOutboundEvent.upsert({
    where: {
      organizationId_idempotencyKey: {
        organizationId: input.organizationId,
        idempotencyKey: input.idempotencyKey,
      },
    },
    create: {
      organizationId: input.organizationId,
      eventType: input.eventType,
      status: "SUCCEEDED",
      mode: "LIVE",
      idempotencyKey: input.idempotencyKey,
      accessRequestId: input.accessRequestId,
      visitorId: input.visitorId,
      requestVisitorId: input.requestVisitorId,
      reference: input.reference,
      correlationId,
      payload,
      attemptCount: 1,
      lastAttemptAt: now,
      succeededAt: now,
      retryable: false,
      response: {
        statusCode: input.statusCode,
        changed: input.changed,
      } satisfies Prisma.InputJsonValue,
      odooAcknowledgment: (input.acknowledgment ?? {
        changed: input.changed,
      }) as Prisma.InputJsonValue,
    },
    update: {
      status: "SUCCEEDED",
      mode: "LIVE",
      attemptCount: { increment: 1 },
      lastAttemptAt: now,
      succeededAt: now,
      retryable: false,
      response: {
        statusCode: input.statusCode,
        changed: input.changed,
      } satisfies Prisma.InputJsonValue,
      odooAcknowledgment: (input.acknowledgment ?? {
        changed: input.changed,
      }) as Prisma.InputJsonValue,
      errorSummary: null,
    },
    select: {
      id: true,
      eventType: true,
      status: true,
      mode: true,
      idempotencyKey: true,
      reference: true,
      attemptCount: true,
      succeededAt: true,
      odooAcknowledgment: true,
      response: true,
    },
  });
}

async function ensureEntrissLink(input: {
  organizationId: string;
  reference: string;
  odooId: string;
  companyName: string | null;
  windowStart: Date | null;
  windowEnd: Date | null;
  externalRef: string;
  odooVisitorId: string;
}) {
  const branch = await prisma.branch.findFirst({
    where: { organizationId: input.organizationId, deletedAt: null, isActive: true },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  if (!branch) {
    throw new Error("Rack Centre has no active branch.");
  }

  const request = await prisma.odooAccessRequest.upsert({
    where: {
      organizationId_odooId: {
        organizationId: input.organizationId,
        odooId: input.odooId,
      },
    },
    create: {
      organizationId: input.organizationId,
      odooId: input.odooId,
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

  let link = await prisma.odooRequestVisitor.findFirst({
    where: {
      organizationId: input.organizationId,
      OR: [
        { odooVisitorId: input.odooVisitorId },
        { externalRef: input.externalRef, accessRequestId: request.id },
      ],
    },
    select: { id: true, visitorId: true, externalRef: true, odooVisitorId: true },
  });

  if (!link) {
    const partnerKey = `checkin-${input.externalRef}`;
    const visitor = await prisma.visitor.create({
      data: {
        organizationId: input.organizationId,
        odooPartnerId: partnerKey,
        firstName: "Entriss",
        lastName: "CheckInVisitor",
        email: `checkin.${DAY}@entriss.validation`,
        company: "Entriss POC",
        isActive: true,
      },
      select: { id: true },
    });
    link = await prisma.odooRequestVisitor.create({
      data: {
        organizationId: input.organizationId,
        accessRequestId: request.id,
        visitorId: visitor.id,
        odooPartnerId: partnerKey,
        externalRef: input.externalRef,
        odooVisitorId: input.odooVisitorId,
        windowStart: input.windowStart,
        windowEnd: input.windowEnd,
        addedLocally: true,
      },
      select: { id: true, visitorId: true, externalRef: true, odooVisitorId: true },
    });
  } else if (!link.odooVisitorId || link.externalRef !== input.externalRef) {
    link = await prisma.odooRequestVisitor.update({
      where: { id: link.id },
      data: {
        odooVisitorId: input.odooVisitorId,
        externalRef: input.externalRef,
      },
      select: { id: true, visitorId: true, externalRef: true, odooVisitorId: true },
    });
  }

  return { accessRequestId: request.id, link };
}

async function main() {
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    scope: "api_write_back_check_in_check_out",
    kioskJourneyClaimed: false,
  };

  const baseUrl = getOdooBaseUrl();
  const host = maskHost(baseUrl);
  const staging =
    Boolean(host) && (host!.includes("staging") || host!.includes("dev.odoo.com"));
  const writeToken = getOdooWriteToken()?.trim();

  report.preflight = {
    host,
    staging,
    readConfigured: isOdooConfigured(),
    writeConfigured: isOdooWriteConfigured(),
    writeTokenPresent: Boolean(writeToken),
    writeTokenFingerprint: tokenFingerprint(writeToken),
    accessRequestBasePath: getOdooAccessRequestBasePath(),
    organizationOutboundModeSwitched: false,
    historicalReplay: false,
  };

  if (!staging) {
    throw new Error(`Refusing to run: Odoo host is not staging (${host ?? "missing"}).`);
  }
  if (!isOdooWriteConfigured()) {
    throw new Error("ODOO_WRITE_TOKEN is not configured.");
  }

  await prisma.$queryRaw`SELECT 1`;
  const org = await prisma.organization.findFirst({
    where: { slug: "rack-centre", isActive: true, deletedAt: null },
    select: { id: true },
  });
  if (!org) {
    throw new Error("rack-centre organization not found");
  }

  const settings = await prisma.organizationSettings.findUnique({
    where: { organizationId: org.id },
    select: { odooOutboundMode: true },
  });
  const pending = await prisma.odooOutboundEvent.findMany({
    where: { organizationId: org.id, status: "PENDING", retryable: true },
    select: { eventType: true, mode: true, attemptCount: true, idempotencyKey: true },
    orderBy: { createdAt: "asc" },
    take: 10,
  });
  report.preflight = {
    ...(report.preflight as object),
    neonReachable: true,
    migrations: "up_to_date_confirmed_separately",
    currentOutboundMode: settings?.odooOutboundMode ?? "SIMULATED",
    pendingRetryableCount: pending.length,
    pendingSample: pending,
    note: "Pending historical events were inspected only — not drained or replayed.",
  };

  const client = getOdooClient();
  const write = createOdooWriteClient({
    baseUrl: baseUrl as string,
    writeToken: writeToken as string,
    accessRequestBasePath: getOdooAccessRequestBasePath(),
  });
  const now = new Date();

  let target = await client.getAccessRequestByReference(PRIOR_REFERENCE);
  let selection: Record<string, unknown> = {
    preferredReference: PRIOR_REFERENCE,
    preferredVisitorId: PRIOR_VISITOR_ID,
  };

  if (!target?.reference) {
    selection = { ...selection, priorFound: false, reason: "reference_not_found" };
  } else {
    const active = isActive(target, now);
    const visitor = findVisitor(target, PRIOR_VISITOR_ID, PRIOR_EXTERNAL_REF);
    selection = {
      ...selection,
      priorFound: true,
      priorActive: active,
      priorState: target.state,
      priorStart: windowOf(target).start?.toISOString() ?? null,
      priorEnd: windowOf(target).end?.toISOString() ?? null,
      priorVisitorFound: Boolean(visitor),
      priorCheckInStatus: readCheckInStatus(visitor),
      priorExternalRef: visitor?.externalRef ?? null,
    };
    if (!active) {
      selection = {
        ...selection,
        action: "prior_window_ended_selecting_new_active_request",
      };
      target = null;
    }
  }

  let odooVisitorId = PRIOR_VISITOR_ID;
  let externalRef = PRIOR_EXTERNAL_REF;
  let reference = PRIOR_REFERENCE;

  if (!target) {
    const collected = await client.collectApprovedAccessRequests({
      dateFrom: "2026-11-01",
      dateTo: "2027-01-31",
    });
    const activeRequests = collected.requests
      .filter((request) => isActive(request, now))
      .sort((a, b) => (windowOf(a).end?.getTime() ?? 0) - (windowOf(b).end?.getTime() ?? 0));
    const chosen = activeRequests[0] ?? null;
    if (!chosen?.reference) {
      writeFileSync(RAW_OUT, JSON.stringify({ ...report, selection }, null, 2));
      throw new Error("No currently active approved staging request available.");
    }
    reference = chosen.reference;
    externalRef = FALLBACK_EXTERNAL_REF;

    // Persist external_ref intent in Entriss after Odoo returns the visitor id.
    // Create on Odoo first with the stable external_ref (idempotent).
    const added = await write.addVisitor(reference, {
      name: "Entriss CheckIn Checkout Visitor",
      company: "Entriss POC",
      designation: "Check-in validation",
      email: `checkin.${DAY}@entriss.validation`,
      external_ref: externalRef,
    });
    const createdId = readReturnedOdooVisitorId(added.visitor);
    if (!createdId) {
      throw new Error("Odoo did not return a visitor id for fallback request.");
    }
    odooVisitorId = createdId;
    await ensureEntrissLink({
      organizationId: org.id,
      reference,
      odooId: String(chosen.id),
      companyName: chosen.organization ?? null,
      windowStart: windowOf(chosen).start,
      windowEnd: windowOf(chosen).end,
      externalRef,
      odooVisitorId,
    });
    target = await client.getAccessRequestByReference(reference);
    selection = {
      ...selection,
      fallbackReference: reference,
      fallbackVisitorId: odooVisitorId,
      fallbackExternalRef: externalRef,
      fallbackAddStatus: added.statusCode,
      fallbackChanged: added.changed,
    };
  } else {
    reference = target.reference as string;
    const visitor = findVisitor(target, PRIOR_VISITOR_ID, PRIOR_EXTERNAL_REF);
    if (!visitor?.id) {
      writeFileSync(RAW_OUT, JSON.stringify({ ...report, selection }, null, 2));
      throw new Error("Prior visitor 63798 was not found on the still-active request.");
    }
    odooVisitorId = String(visitor.id);
    externalRef = visitor.externalRef ?? PRIOR_EXTERNAL_REF;
  }

  if (!target || !isActive(target, now)) {
    writeFileSync(RAW_OUT, JSON.stringify({ ...report, selection }, null, 2));
    throw new Error("Selected request is not inside an active access window.");
  }

  const { start, end } = windowOf(target);
  const visitorBefore = findVisitor(target, odooVisitorId, externalRef);
  report.selection = selection;
  report.request = {
    reference,
    odooId: String(target.id),
    state: target.state,
    organization: target.organization,
    startDate: start?.toISOString() ?? null,
    endDate: end?.toISOString() ?? null,
    currentlyActive: true,
    visitorCount: target.visitors?.length ?? 0,
  };
  report.visitor = {
    odooVisitorId,
    externalRef,
    checkInStatusBefore: readCheckInStatus(visitorBefore),
    name: visitorBefore?.name ?? null,
  };

  const entriss = await ensureEntrissLink({
    organizationId: org.id,
    reference,
    odooId: String(target.id),
    companyName: target.organization ?? null,
    windowStart: start,
    windowEnd: end,
    externalRef,
    odooVisitorId,
  });
  report.entrissLink = entriss.link;

  const checkInAt = lagosStamp(new Date(now.getTime() - 60_000));
  const checkOutAt = lagosStamp(now);

  // --- Check-in (API write-back contract via Entriss outbound adapter) ---
  let checkInDelivery;
  try {
    checkInDelivery = await deliverOutbound(
      "LIVE",
      {
        event: "check_in",
        eventType: "CHECK_IN",
        occurredAt: checkInAt,
        at: checkInAt,
        reference,
        odooVisitorId,
      },
      now,
      { writeClient: write },
    );
  } catch (error) {
    if (error instanceof OdooApiError && STOP_CODES.has(error.code ?? "")) {
      report.checkIn = { failed: true, code: error.code, status: error.status, message: error.message };
      writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
      throw error;
    }
    throw error;
  }

  if (!checkInDelivery.accepted) {
    const code =
      checkInDelivery.body && typeof checkInDelivery.body === "object"
        ? String((checkInDelivery.body as { error?: string }).error ?? "")
        : "";
    report.checkIn = {
      failed: true,
      statusCode: checkInDelivery.statusCode,
      body: checkInDelivery.body,
      stopped: STOP_CODES.has(code),
    };
    writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
    throw new Error(`Check-in write-back rejected: ${code || checkInDelivery.statusCode}`);
  }

  const afterCheckIn = await client.getAccessRequestByReference(reference);
  const visitorAfterIn = findVisitor(afterCheckIn ?? target, odooVisitorId, externalRef);
  const checkInStatus = readCheckInStatus(visitorAfterIn);
  report.checkIn = {
    path: "deliverOutbound(LIVE) → POST /visitors/{id}/check_in",
    kiosk: false,
    statusCode: checkInDelivery.statusCode,
    accepted: checkInDelivery.accepted,
    body: checkInDelivery.body,
    acknowledgment: checkInDelivery.acknowledgment,
    timestampSent: checkInAt,
    readBackStatus: checkInStatus,
    readBackOk: checkInStatus === "checked_in",
  };
  if (checkInStatus !== "checked_in") {
    writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
    throw new Error(`Expected checked_in after write-back, got ${checkInStatus}`);
  }

  const checkInEvent = await persistOutboundAcknowledgment({
    organizationId: org.id,
    eventType: "CHECK_IN",
    idempotencyKey: `validation-check-in:${odooVisitorId}:${checkInAt}`,
    accessRequestId: entriss.accessRequestId,
    visitorId: entriss.link.visitorId,
    requestVisitorId: entriss.link.id,
    reference,
    odooVisitorId,
    occurredAt: checkInAt,
    statusCode: checkInDelivery.statusCode,
    changed: Boolean((checkInDelivery.body as { changed?: boolean }).changed),
    acknowledgment: (checkInDelivery.acknowledgment as Record<string, unknown> | null) ?? null,
  });
  report.checkInPersisted = checkInEvent;

  // Idempotent check-in with same timestamp
  const checkInAgain = await deliverOutbound(
    "LIVE",
    {
      event: "check_in",
      eventType: "CHECK_IN",
      occurredAt: checkInAt,
      at: checkInAt,
      reference,
      odooVisitorId,
    },
    new Date(),
    { writeClient: write },
  );
  report.checkInIdempotent = {
    statusCode: checkInAgain.statusCode,
    accepted: checkInAgain.accepted,
    changed: (checkInAgain.body as { changed?: boolean }).changed ?? null,
    body: checkInAgain.body,
  };

  // --- Checkout ---
  const checkOutDelivery = await deliverOutbound(
    "LIVE",
    {
      event: "check_out",
      eventType: "CHECK_OUT",
      occurredAt: checkOutAt,
      at: checkOutAt,
      reference,
      odooVisitorId,
    },
    new Date(),
    { writeClient: write },
  );
  if (!checkOutDelivery.accepted) {
    report.checkOut = {
      failed: true,
      statusCode: checkOutDelivery.statusCode,
      body: checkOutDelivery.body,
    };
    writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
    throw new Error(`Checkout write-back rejected: ${checkOutDelivery.statusCode}`);
  }

  const afterCheckOut = await client.getAccessRequestByReference(reference);
  const visitorAfterOut = findVisitor(afterCheckOut ?? target, odooVisitorId, externalRef);
  const checkOutStatus = readCheckInStatus(visitorAfterOut);
  report.checkOut = {
    path: "deliverOutbound(LIVE) → POST /visitors/{id}/check_out",
    kiosk: false,
    statusCode: checkOutDelivery.statusCode,
    accepted: checkOutDelivery.accepted,
    body: checkOutDelivery.body,
    acknowledgment: checkOutDelivery.acknowledgment,
    timestampSent: checkOutAt,
    readBackStatus: checkOutStatus,
    readBackOk: checkOutStatus === "checked_out",
    cardReturnInvented: false,
  };
  if (checkOutStatus !== "checked_out") {
    writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
    throw new Error(`Expected checked_out after write-back, got ${checkOutStatus}`);
  }

  const checkOutEvent = await persistOutboundAcknowledgment({
    organizationId: org.id,
    eventType: "CHECK_OUT",
    idempotencyKey: `validation-check-out:${odooVisitorId}:${checkOutAt}`,
    accessRequestId: entriss.accessRequestId,
    visitorId: entriss.link.visitorId,
    requestVisitorId: entriss.link.id,
    reference,
    odooVisitorId,
    occurredAt: checkOutAt,
    statusCode: checkOutDelivery.statusCode,
    changed: Boolean((checkOutDelivery.body as { changed?: boolean }).changed),
    acknowledgment: (checkOutDelivery.acknowledgment as Record<string, unknown> | null) ?? null,
  });
  report.checkOutPersisted = checkOutEvent;

  const checkOutAgain = await deliverOutbound(
    "LIVE",
    {
      event: "check_out",
      eventType: "CHECK_OUT",
      occurredAt: checkOutAt,
      at: checkOutAt,
      reference,
      odooVisitorId,
    },
    new Date(),
    { writeClient: write },
  );
  report.checkOutIdempotent = {
    statusCode: checkOutAgain.statusCode,
    accepted: checkOutAgain.accepted,
    changed: (checkOutAgain.body as { changed?: boolean }).changed ?? null,
    body: checkOutAgain.body,
  };

  const duplicates = (afterCheckOut?.visitors ?? []).filter(
    (visitor) => visitor.externalRef === externalRef,
  );
  const modeAfter = await prisma.organizationSettings.findUnique({
    where: { organizationId: org.id },
    select: { odooOutboundMode: true },
  });

  report.idempotency = {
    noDuplicateVisitor: duplicates.length === 1,
    duplicateExternalRefCount: duplicates.length,
    checkInChangedOnRetry: (checkInAgain.body as { changed?: boolean }).changed ?? null,
    checkOutChangedOnRetry: (checkOutAgain.body as { changed?: boolean }).changed ?? null,
  };

  report.outboundQueue = {
    organizationModeBefore: settings?.odooOutboundMode ?? "SIMULATED",
    organizationModeAfter: modeAfter?.odooOutboundMode ?? "SIMULATED",
    modeUnchanged:
      (settings?.odooOutboundMode ?? "SIMULATED") ===
      (modeAfter?.odooOutboundMode ?? "SIMULATED"),
    validationEvents: [checkInEvent, checkOutEvent].map((row) => ({
      id: row.id,
      eventType: row.eventType,
      status: row.status,
      mode: row.mode,
      reference: row.reference,
      attemptCount: row.attemptCount,
      hasAcknowledgment: Boolean(row.odooAcknowledgment),
      response: row.response,
      odooVisitorId,
      timestamps: {
        checkInAt,
        checkOutAt,
      },
    })),
    historicalPendingNotReplayed: true,
  };

  report.verdict = {
    apiWriteBackSucceeded: true,
    checkInStatus: checkInStatus,
    checkOutStatus: checkOutStatus,
    odooVisitorId,
    reference,
    externalRef,
    kioskJourneyClaimed: false,
    completeVisitorAcceptanceClaimed: false,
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
