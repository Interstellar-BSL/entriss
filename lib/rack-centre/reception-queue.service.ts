import type { Prisma } from "@prisma/client";
import type { z } from "zod";

import { buildPaginatedResult } from "@/lib/api/pagination";
import { listBiometricEnrollmentStatuses } from "@/lib/devices/biometric-store";
import { enrollmentLabel } from "@/lib/devices/enrollment-label";
import { resolveFingerprintDeviceConfig } from "@/lib/devices/config";
import { signalsFromProbe } from "@/lib/devices/fingerprint-signals";
import { createFingerprintAdapter, isFingerprintProviderSupported } from "@/lib/devices/fingerprint/registry";
import { probeWindowsDevices } from "@/lib/devices/windows-probe";
import { prisma } from "@/lib/db/client";
import { evaluateAccessWindow } from "@/lib/rack-centre/access-window";
import { hseAllowsCheckIn, type HseStoredStatus } from "@/lib/rack-centre/hse";
import { visitorPhotoUrlsById } from "@/lib/rack-centre/visitor-photo-hydrate";
import { identityStatusLabel } from "@/lib/rack-centre/identity";
import { parseCalendarDay } from "@/lib/rack-centre/lagos-calendar-day";
import {
  arrivalDuring,
  arrivalStatusLabel,
  arrivedShare,
  attentionRank,
  cardMatches,
  compareReceptionCards,
  confirmProcessingDecision,
  confirmProcessingNotice,
  countsAsExpected,
  formatReceptionWindow,
  inReceptionView,
  isAwaitingProcessing,
  isExpectedQueue,
  isOnsite,
  lagosDayRange,
  onsiteDetail,
  presentIntegration,
  receptionSystemsHeadline,
  RECEPTION_SYSTEMS,
  syncLabel,
  type LagosRange,
  type ReceptionFacts,
  type ReceptionFingerprint,
  type ReceptionHse,
  type ReceptionIdentity,
  type ReceptionQueueCard,
  type ReceptionQueueFilters,
} from "@/lib/rack-centre/reception-queue";
import { hseBadge, hseCompliance, identityCompliance } from "@/lib/rack-centre/visitor-compliance";
import type { FingerprintCaptureEventRecord } from "@/lib/devices/fingerprint-capture-store";
import type { BioStarAccessStatus, BioStarLinkRecord } from "@/lib/integrations/biostar/biostar-dto";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { presentBioStarAccessStatus } from "@/lib/services/biostar-sync.service";
import { ServiceError } from "@/lib/services/errors";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";
import type { receptionQueueQuerySchema } from "@/lib/validations/api";

function readBioStarLinks(settings: unknown): Record<string, BioStarLinkRecord> {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    return {};
  }
  const links = (settings as { biostarLinks?: unknown }).biostarLinks;
  if (!links || typeof links !== "object" || Array.isArray(links)) {
    return {};
  }
  return links as Record<string, BioStarLinkRecord>;
}

function readCaptureEvents(
  settings: unknown,
): Record<string, FingerprintCaptureEventRecord> {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    return {};
  }
  const rows = (settings as { fingerprintCaptureEvents?: unknown }).fingerprintCaptureEvents;
  if (!rows || typeof rows !== "object" || Array.isArray(rows)) {
    return {};
  }
  return rows as Record<string, FingerprintCaptureEventRecord>;
}

function presentCaptureLabel(event: FingerprintCaptureEventRecord | undefined): {
  label: string | null;
  tone: string;
} {
  if (!event) {
    return { label: null, tone: "" };
  }
  if (event.outcome === "captured") {
    return { label: "Captured", tone: "success" };
  }
  return { label: "Capture failed", tone: "danger" };
}

function presentSyncLabel(input: {
  event?: FingerprintCaptureEventRecord;
  link?: BioStarLinkRecord | null;
}): { label: string | null; tone: string; biostarUserId: string | null } {
  const biostarUserId = input.link?.biostarUserId ?? input.event?.biostarUserId ?? null;
  if (input.event?.biostarSyncStatus === "synchronized" || biostarUserId) {
    return { label: "Synchronized", tone: "success", biostarUserId };
  }
  if (input.event?.biostarSyncStatus === "failed") {
    return { label: "Sync failed", tone: "danger", biostarUserId };
  }
  if (input.event?.biostarSyncStatus === "not_connected") {
    return { label: "Not connected", tone: "warning", biostarUserId };
  }
  if (input.event) {
    return { label: "Pending", tone: "warning", biostarUserId };
  }
  return { label: null, tone: "", biostarUserId: null };
}

export type ReceptionQueueQuery = z.infer<typeof receptionQueueQuerySchema>;

const visitSelect = {
  id: true,
  status: true,
  scheduledAt: true,
  windowStart: true,
  windowEnd: true,
  checkedInAt: true,
  checkedOutAt: true,
  updatedAt: true,
  visitor: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      company: true,
    },
  },
  branch: { select: { name: true } },
  odooAccessRequest: {
    select: {
      id: true,
      reference: true,
      odooId: true,
      locationCode: true,
    },
  },
} satisfies Prisma.VisitSelect;

type QueueVisit = Prisma.VisitGetPayload<{ select: typeof visitSelect }>;
type QueueCard = ReceptionQueueCard & { awaitingNow: boolean };

function locationLabel(branch: string | null, code: string | null) {
  const place = branch?.trim();
  const site = code?.trim();
  if (place && site) {
    return `${place} — ${site}`;
  }
  return place || site || "Location not specified";
}

function queueRange(query: ReceptionQueueQuery, today: LagosRange): LagosRange {
  if (!query.arrivalDate) {
    return today;
  }
  if (!parseCalendarDay(query.arrivalDate)) {
    throw new ServiceError("VALIDATION_ERROR", "Arrival date is not a valid date.");
  }
  const start = new Date(`${query.arrivalDate}T00:00:00+01:00`);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

function populationWhere(ranges: LagosRange[]): Prisma.VisitWhereInput {
  return {
    OR: [
      { status: "CHECKED_IN" },
      ...ranges.flatMap((range) => [
        { checkedInAt: { gte: range.start, lt: range.end } },
        {
          AND: [
            { windowEnd: { gte: range.start } },
            {
              OR: [
                { windowStart: { lt: range.end } },
                { AND: [{ windowStart: null }, { scheduledAt: { lt: range.end } }] },
              ],
            },
          ],
        },
        {
          windowStart: null,
          windowEnd: null,
          scheduledAt: { gte: range.start, lt: range.end },
        },
      ]),
    ],
  };
}

function sameRange(left: LagosRange, right: LagosRange) {
  return left.start.getTime() === right.start.getTime() && left.end.getTime() === right.end.getTime();
}

function hseLabel(
  completion: { status: HseStoredStatus; validUntil: Date | null } | null,
  now: Date,
): ReceptionHse {
  const label = hseCompliance({
    status: completion?.status ?? null,
    validUntil: completion?.validUntil ?? null,
    now,
  }).label;
  if (
    label === "Not started" ||
    label === "Pending" ||
    label === "Valid" ||
    label === "Expiring soon" ||
    label === "Expired"
  ) {
    return label;
  }
  return "Not started";
}

function presentVisit(
  visit: QueueVisit,
  input: {
    now: Date;
    today: LagosRange;
    selected: LagosRange;
    arrivalDate: boolean;
    identityRequired: boolean;
    hseRequired: boolean;
    earlyGraceMinutes: number;
    lateGraceMinutes: number;
    identity: ReceptionIdentity;
    hse: { status: HseStoredStatus; validUntil: Date | null } | null;
    fingerprint: ReceptionFingerprint;
    biostarAccessStatus?: BioStarAccessStatus | null;
    captureEvent?: FingerprintCaptureEventRecord;
    biostarLink?: BioStarLinkRecord | null;
    enrollmentLabel: string;
  },
): QueueCard {
  const biostar = presentBioStarAccessStatus(input.biostarAccessStatus);
  const capture = presentCaptureLabel(input.captureEvent);
  const sync = presentSyncLabel({
    event: input.captureEvent,
    link: input.biostarLink,
  });
  const compliance = hseLabel(input.hse, input.now);
  const windowDecision = visit.windowStart && visit.windowEnd
    ? evaluateAccessWindow({
        now: input.now,
        windowStart: visit.windowStart,
        windowEnd: visit.windowEnd,
        earlyGraceMinutes: input.earlyGraceMinutes,
        lateGraceMinutes: input.lateGraceMinutes,
      })
    : null;
  const record: ReceptionFacts = {
    status: visit.status,
    checkedInAt: visit.checkedInAt,
    checkedOutAt: visit.checkedOutAt,
    windowStart: visit.windowStart,
    windowEnd: visit.windowEnd,
    scheduledAt: visit.scheduledAt,
    identity: input.identity,
    hse: compliance,
    identityRequired: input.identityRequired,
    hseRequired: input.hseRequired,
    hseAllowsCheckIn: hseAllowsCheckIn({
      required: input.hseRequired,
      status: input.hse?.status ?? null,
      validUntil: input.hse?.validUntil ?? null,
      now: input.now,
    }),
    windowDecision: windowDecision
      ? { allowed: windowDecision.allowed, message: windowDecision.allowed ? "" : windowDecision.message }
      : null,
  };
  const request = visit.odooAccessRequest;
  const location = locationLabel(visit.branch.name, request?.locationCode ?? null);
  const arrival = arrivalStatusLabel(record, input.now);
  const decision = confirmProcessingDecision(record);
  const awaitingNow = isAwaitingProcessing(record, input.now);
  return {
    visitId: visit.id,
    visitorId: visit.visitor.id,
    requestId: request?.id ?? null,
    name: `${visit.visitor.firstName} ${visit.visitor.lastName}`.trim(),
    company: visit.visitor.company?.trim() ?? "",
    reference: request?.reference?.trim() || request?.odooId || "",
    photoUrl: null,
    location,
    // Destination uses location on list cards — rawSnapshot (large Odoo JSON) is not loaded here.
    destination: location,
    accessWindow: formatReceptionWindow(visit.windowStart ?? visit.scheduledAt, visit.windowEnd, input.now),
    arrivalLabel: arrival.label,
    arrivalTone: arrival.tone,
    identityLabel: input.identity,
    identityTone: identityCompliance(input.identity).tone,
    hseLabel: compliance,
    hseTone: hseBadge(compliance).tone,
    fingerprintLabel: input.fingerprint,
    fingerprintTone: input.fingerprint === "Enrolled" ? "success" : "",
    fingerprintCaptureLabel: capture.label,
    fingerprintCaptureTone: capture.tone,
    biostarSyncLabel: sync.label,
    biostarSyncTone: sync.tone,
    biostarUserId: sync.biostarUserId,
    fingerprintEnrollmentLabel: input.enrollmentLabel,
    fingerprintEnrollmentTone: input.enrollmentLabel === "Enrolled" ? "success" : "",
    biostarAccessLabel: biostar?.label ?? null,
    biostarAccessTone: biostar?.tone ?? "",
    confirmAllowed: decision.allowed,
    confirmReason: confirmProcessingNotice(record),
    canCheckOut: isOnsite(record),
    awaiting: input.arrivalDate ? awaitingNow && arrivalDuring(record, input.selected) : awaitingNow,
    awaitingNow,
    expected: isExpectedQueue(record, input.selected),
    onsite: isOnsite(record),
    arrivedToday: arrivalDuring(record, input.today),
    countsAsExpected: countsAsExpected(record, input.today),
    attention: attentionRank(record, input.now),
    arrivalMs: visit.checkedInAt?.getTime() ?? 0,
    windowStartMs: (visit.windowStart ?? visit.scheduledAt)?.getTime() ?? 0,
    updatedAtMs: visit.updatedAt.getTime(),
  };
}

function publishCard(card: QueueCard): ReceptionQueueCard {
  const { awaitingNow: _awaitingNow, ...published } = card;
  void _awaitingNow;
  return published;
}

export async function listReceptionQueue(ctx: TenantContext, query: ReceptionQueueQuery) {
  requirePermission(ctx, PERMISSIONS.VISITOR_READ);
  await assertRackCentreEnabled(ctx);

  const now = new Date();
  const today = lagosDayRange(now);
  const selected = queueRange(query, today);
  const ranges = sameRange(today, selected) ? [today] : [today, selected];

  const [visits, settings, connections, organization] = await Promise.all([
    prisma.visit.findMany({
      where: {
        organizationId: ctx.organizationId,
        odooAccessRequestId: { not: null },
        ...populationWhere(ranges),
      },
      select: visitSelect,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    }),
    prisma.organizationSettings.findUnique({
      where: { organizationId: ctx.organizationId },
      select: {
        identityVerificationRequired: true,
        hseRequired: true,
        earlyArrivalGraceMinutes: true,
        lateArrivalGraceMinutes: true,
      },
    }),
    prisma.integrationConnection.findMany({
      where: {
        organizationId: ctx.organizationId,
        key: { in: RECEPTION_SYSTEMS.map((system) => system.key) },
      },
      select: { key: true, status: true, lastSuccessAt: true },
    }),
    prisma.organization.findFirst({
      where: { id: ctx.organizationId, deletedAt: null },
      select: { settings: true },
    }),
  ]);

  const visitorIds = [...new Set(visits.map((visit) => visit.visitor.id))];
  const [identities, completions, enrollments, probe] = visitorIds.length === 0
    ? [[], [], new Map(), await probeWindowsDevices()]
    : await Promise.all([
        prisma.identityVerification.findMany({
          where: { organizationId: ctx.organizationId, visitorId: { in: visitorIds } },
          select: { visitorId: true, status: true },
        }),
        prisma.hseCompletion.findMany({
          where: { organizationId: ctx.organizationId, visitorId: { in: visitorIds } },
          orderBy: { createdAt: "desc" },
          select: {
            visitorId: true,
            status: true,
            validity: { select: { validUntil: true } },
          },
        }),
        listBiometricEnrollmentStatuses(ctx.organizationId, visitorIds),
        probeWindowsDevices(),
      ]);

  const identityByVisitor = new Map(identities.map((row) => [row.visitorId, identityStatusLabel(row.status)]));
  const hseByVisitor = new Map<string, { status: HseStoredStatus; validUntil: Date | null }>();
  for (const completion of completions) {
    if (!hseByVisitor.has(completion.visitorId)) {
      hseByVisitor.set(completion.visitorId, {
        status: completion.status,
        validUntil: completion.validity?.validUntil ?? null,
      });
    }
  }

  const fpConfig = resolveFingerprintDeviceConfig(organization?.settings);
  let readerReady = false;
  if (fpConfig.enabled && isFingerprintProviderSupported(fpConfig.provider)) {
    const adapter = createFingerprintAdapter(fpConfig.provider, signalsFromProbe(probe));
    const status = await adapter.getStatus();
    readerReady = status.availability === "available";
  }

  const biostarLinks = readBioStarLinks(organization?.settings);
  const captureEvents = readCaptureEvents(organization?.settings);
  const cards = visits.map((visit) => {
    const enrollment = enrollments.get(visit.visitor.id) ?? null;
    const enrollmentValue = enrollmentLabel(enrollment, readerReady);
    return presentVisit(visit, {
      now,
      today,
      selected,
      arrivalDate: Boolean(query.arrivalDate),
      identityRequired: settings?.identityVerificationRequired ?? false,
      hseRequired: settings?.hseRequired ?? false,
      earlyGraceMinutes: settings?.earlyArrivalGraceMinutes ?? 0,
      lateGraceMinutes: settings?.lateArrivalGraceMinutes ?? 0,
      identity: identityByVisitor.get(visit.visitor.id) ?? "Not started",
      hse: hseByVisitor.get(visit.visitor.id) ?? null,
      fingerprint: enrollmentValue,
      biostarAccessStatus: biostarLinks[visit.visitor.id]?.accessStatus ?? null,
      captureEvent: captureEvents[visit.visitor.id],
      biostarLink: biostarLinks[visit.visitor.id] ?? null,
      enrollmentLabel:
        enrollmentValue === "Enrolled" ? "Enrolled" : "Enrollment unavailable",
    });
  });

  const filters: ReceptionQueueFilters = {
    view: query.view,
    q: query.q,
    identity: query.identity as ReceptionIdentity | undefined,
    hse: query.hse as ReceptionHse | undefined,
    fingerprint: query.fingerprint as ReceptionFingerprint | undefined,
    arrival: query.arrival,
    location: query.location,
  };
  const matched = cards.filter((card) => cardMatches(card, filters));
  const viewRows = matched
    .filter((card) => inReceptionView(card, query.view))
    .sort((left, right) => compareReceptionCards(query.view, left, right));
  const onsiteCards = cards.filter((card) => card.onsite);
  const systems = RECEPTION_SYSTEMS.map((system) => {
    const row = connections.find((connection) => connection.key === system.key);
    const presented = presentIntegration({
      key: system.key,
      storedStatus: row?.status ?? null,
    });
    return {
      key: system.key,
      name: system.name,
      status: presented.status,
      tone: presented.tone,
      sync: syncLabel(row?.lastSuccessAt ?? null, now),
    };
  });
  const headline = receptionSystemsHeadline(systems.map((system) => system.status));
  const locations = [...new Set(cards.map((card) => card.location))].sort((left, right) => left.localeCompare(right));
  const expected = cards.filter((card) => card.countsAsExpected).length;
  const arrived = cards.filter((card) => card.arrivedToday).length;

  return {
    metrics: {
      expected,
      arrived,
      arrivedDetail: arrivedShare(arrived, expected),
      awaiting: cards.filter((card) => card.awaitingNow).length,
      onsite: onsiteCards.length,
      onsiteDetail: onsiteDetail(onsiteCards.map((card) => card.location)),
    },
    systemsOperational: headline.label === "Systems operational",
    systemsLabel: headline.label,
    systemsTone: headline.tone,
    systems,
    counts: {
      awaiting: matched.filter((card) => card.awaiting).length,
      expected: matched.filter((card) => card.expected).length,
      onsite: matched.filter((card) => card.onsite).length,
    },
    locations,
    ...buildPaginatedResult(
      await hydrateReceptionPagePhotos(
        ctx.organizationId,
        viewRows.slice(query.offset, query.offset + query.limit).map(publishCard),
      ),
      viewRows.length,
      query.limit,
      query.offset,
    ),
  };
}

async function hydrateReceptionPagePhotos(
  organizationId: string,
  cards: ReceptionQueueCard[],
): Promise<ReceptionQueueCard[]> {
  const photos = await visitorPhotoUrlsById(
    organizationId,
    cards.map((card) => card.visitorId),
  );
  return cards.map((card) => ({
    ...card,
    photoUrl: photos.get(card.visitorId) ?? null,
  }));
}
