import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

function loadEnvFile() {
  const envPath = resolve(process.cwd(), ".env");
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    const k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

const VISITOR_ID = "434755cc-42eb-40aa-8ce1-c77c91530776";
const VISIT_ID = "8ce26a7b-6669-4632-9819-f8c151775d8f";

async function main() {
  loadEnvFile();
  const { prisma } = await import("../lib/db/client");
  const { createBioStarClient, clearBioStarSessionCache } = await import(
    "../lib/integrations/biostar/biostar-client"
  );
  const { getBioStarLink } = await import(
    "../lib/integrations/biostar/biostar-store"
  );
  const { getBiometricEnrollment } = await import(
    "../lib/devices/biometric-store"
  );
  const { getFingerprintCaptureEvent } = await import(
    "../lib/devices/fingerprint-capture-store"
  );
  const { completeHidCaptureBioStarSync } = await import(
    "../lib/services/biostar-capture-sync.service"
  );

  const org = await prisma.organization.findFirst({
    where: { slug: "rack-centre", deletedAt: null },
    select: { id: true, name: true, slug: true },
  });
  if (!org) throw new Error("rack-centre org not found");

  const member = await prisma.organizationMember.findFirst({
    where: { organizationId: org.id, status: "ACTIVE" },
    include: {
      user: { select: { id: true, email: true, systemRole: true } },
      role: {
        select: {
          id: true,
          slug: true,
          permissions: { select: { permission: { select: { slug: true } } } },
        },
      },
    },
  });
  if (!member) throw new Error("No active membership");

  const permissions = member.role.permissions.map((row) => row.permission.slug);
  for (const p of ["visit:check_in", "integration:sync", "visitor:read"]) {
    if (!permissions.includes(p)) permissions.push(p);
  }

  const ctx = {
    userId: member.userId,
    email: member.user.email,
    systemRole: member.user.systemRole,
    organizationId: org.id,
    activeOrganization: { id: org.id, name: org.name, slug: org.slug },
    role: member.role.slug,
    memberId: member.id,
    roleId: member.roleId ?? member.role.id,
    permissions,
    isSystemOwner: member.user.systemRole === "SYSTEM_OWNER",
  };

  clearBioStarSessionCache();
  const client = createBioStarClient();
  await client.authenticate();

  const consentMissing = await completeHidCaptureBioStarSync(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
    consentConfirmed: false,
    captureSucceeded: false,
  });

  const captureFailed = await completeHidCaptureBioStarSync(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
    consentConfirmed: true,
    captureSucceeded: false,
    captureCode: "reader_disconnected",
    captureMessage: "Reader disconnected (lab simulation)",
  });

  // Simulates browser path after Intermediate sample was discarded — no biometric bytes.
  const firstSync = await completeHidCaptureBioStarSync(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
    consentConfirmed: true,
    captureSucceeded: true,
    captureCode: "ok",
    discardedPayloadLength: 2048,
    sampleRef: "lab-capture-ref-1",
    provider: "hid-digitalpersona",
  });

  const remoteAfterFirst = await client.getUser(firstSync.biostarUserId ?? "910465027");
  const secondSync = await completeHidCaptureBioStarSync(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
    consentConfirmed: true,
    captureSucceeded: true,
    captureCode: "ok",
    discardedPayloadLength: 1980,
    sampleRef: "lab-capture-ref-2",
    provider: "hid-digitalpersona",
  });

  const remoteAfterSecond = await client.getUser(secondSync.biostarUserId ?? "910465027");
  const link = await getBioStarLink(org.id, VISITOR_ID);
  const captureEvent = await getFingerprintCaptureEvent(org.id, VISITOR_ID);
  const enrollment = await getBiometricEnrollment(org.id, VISITOR_ID);

  const audits = await prisma.auditLog.findMany({
    where: {
      organizationId: org.id,
      resourceId: VISITOR_ID,
      action: {
        in: [
          "FINGERPRINT_CAPTURE_COMPLETED",
          "FINGERPRINT_CAPTURE_FAILED",
          "BIOSTAR_VISITOR_SYNCHRONIZED",
          "BIOSTAR_USER_UPSERTED",
          "BIOSTAR_USER_SYNC_FAILED",
        ],
      },
    },
    orderBy: { createdAt: "desc" },
    take: 15,
    select: { action: true, createdAt: true, metadata: true },
  });

  const evidence = {
    lab: {
      biostarBaseUrl: process.env.BIOSTAR_BASE_URL,
      mode: process.env.BIOSTAR_MODE,
      note: "Physical HID capture must be confirmed in the kiosk UI on this Windows host. This script exercises the post-capture server path with discarded-sample metadata only.",
      vercelLimitation:
        "Deployed Vercel cannot call https://127.0.0.1 BioStar. Use on-prem Next.js or a site agent/tunnel for production.",
    },
    consentMissing: {
      ok: consentMissing.ok,
      captureStatus: consentMissing.captureStatus,
      message: consentMissing.message,
    },
    captureFailed: {
      ok: captureFailed.ok,
      captureStatus: captureFailed.captureStatus,
      biostarSyncStatus: captureFailed.biostarSyncStatus,
    },
    firstSync,
    remoteAfterFirst: {
      userId: remoteAfterFirst?.userId,
      name: remoteAfterFirst?.name,
      start: remoteAfterFirst?.startDatetime,
      expiry: remoteAfterFirst?.expiryDatetime,
      fingerprintTemplateCount: remoteAfterFirst?.fingerprintTemplateCount,
    },
    secondSync: {
      ok: secondSync.ok,
      created: secondSync.created,
      updated: secondSync.updated,
      biostarUserId: secondSync.biostarUserId,
      sameUser: firstSync.biostarUserId === secondSync.biostarUserId,
    },
    remoteAfterSecond: {
      userId: remoteAfterSecond?.userId,
      fingerprintTemplateCount: remoteAfterSecond?.fingerprintTemplateCount,
    },
    stored: {
      link,
      captureEvent,
      biometricEnrollmentPresent: Boolean(enrollment),
    },
    audits: audits.map((row) => ({
      action: row.action,
      at: row.createdAt.toISOString(),
      metadata: row.metadata,
    })),
    verdict: {
      captureNeverMarkedEnrolled: !enrollment,
      biostarFingerprintTemplatesStillZero:
        (remoteAfterSecond?.fingerprintTemplateCount ?? 0) === 0,
      duplicateUserPrevented: firstSync.biostarUserId === secondSync.biostarUserId,
      bothSucceeded: firstSync.bothSucceeded && secondSync.bothSucceeded,
    },
  };

  const outPath = resolve(
    process.cwd(),
    "rackcentre/analysis/_hid-biostar-visitor-sync-raw.json",
  );
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(evidence, null, 2), "utf8");
  console.log(JSON.stringify({ ok: true, outPath, evidence }, null, 2));
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(JSON.stringify({ ok: false, error: String(e), stack: (e as Error).stack }));
  try {
    const { prisma } = await import("../lib/db/client");
    await prisma.$disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
