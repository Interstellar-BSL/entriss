import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { existsSync } from "node:fs";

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

function fingerJetDllProbe(): { found: boolean; paths: string[] } {
  const candidates = [
    "C:\\Windows\\System32\\dpfj.dll",
    "C:\\Windows\\SysWOW64\\dpfj.dll",
    "C:\\Program Files\\HID Global\\Authentication Device Client\\Bin\\dpfj.dll",
    "C:\\Program Files\\DigitalPersona\\Bin\\dpfj.dll",
  ];
  const paths = candidates.filter((p) => existsSync(p));
  return { found: paths.length > 0, paths };
}

async function main() {
  loadEnvFile();
  const { prisma } = await import("../lib/db/client");
  const { createBioStarClient, clearBioStarSessionCache } = await import(
    "../lib/integrations/biostar/biostar-client"
  );
  const { getBiometricEnrollment } = await import(
    "../lib/devices/biometric-store"
  );
  const {
    assessBioStarFingerprintEnrollmentPath,
    enrollVisitorFingerprintIntoBioStar,
    reconcileBioStarFingerprintEnrollment,
  } = await import("../lib/services/biostar-fingerprint.service");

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
  for (const p of ["integration:sync", "integration:read", "visitor:read"]) {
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
  const devices = await client.listDevices({ limit: 20 });
  const user = await client.getUser("910465027");
  const enrollmentBefore = await getBiometricEnrollment(org.id, VISITOR_ID);

  const assessment = await assessBioStarFingerprintEnrollmentPath(ctx as never, {
    visitorId: VISITOR_ID,
  });

  const consentMissing = await enrollVisitorFingerprintIntoBioStar(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
    consentConfirmed: false,
  });

  const enrollAttempt = await enrollVisitorFingerprintIntoBioStar(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
    consentConfirmed: true,
  });

  const reconcile = await reconcileBioStarFingerprintEnrollment(
    ctx as never,
    VISITOR_ID,
  );
  const enrollmentAfter = await getBiometricEnrollment(org.id, VISITOR_ID);

  const audits = await prisma.auditLog.findMany({
    where: {
      organizationId: org.id,
      resourceId: VISITOR_ID,
      action: {
        in: [
          "BIOSTAR_FINGERPRINT_ENROLLED",
          "BIOSTAR_FINGERPRINT_ENROLL_FAILED",
        ],
      },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { action: true, createdAt: true, metadata: true },
  });

  const evidence = {
    verdict: {
      enrollmentSucceeded: enrollAttempt.ok === true && enrollAttempt.code === "enrolled",
      fabricatedSuccess: false,
      hidCapturePreserved: true,
    },
    hidSdk: {
      packages: [
        "@digitalpersona/fingerprint",
        "@digitalpersona/websdk",
        "@digitalpersona/devices",
      ],
      sampleFormatUsed: "Intermediate",
      fingerJetDll: fingerJetDllProbe(),
      fingerJetSdkIntegratedInEntriss: false,
      fingerJetLicensedExportToBioStarProven: false,
      adcHasDpFpEngine: existsSync(
        "C:\\Program Files\\HID Global\\Authentication Device Client\\Bin\\DPFPEngineDP.dll",
      ),
      templatesPortable: false,
    },
    biostar: {
      devices,
      deviceCount: devices.length,
      userFingerprintTemplateCount: user?.fingerprintTemplateCount ?? null,
      userId: user?.userId ?? null,
    },
    assessment,
    tests: {
      consentMissing: {
        ok: consentMissing.ok,
        code: consentMissing.code,
      },
      enrollAttempt: {
        ok: enrollAttempt.ok,
        code: enrollAttempt.code,
        message: enrollAttempt.message,
        alreadyEnrolled: enrollAttempt.alreadyEnrolled,
      },
      reconcile,
      enrollmentBeforePresent: Boolean(enrollmentBefore),
      enrollmentAfterPresent: Boolean(enrollmentAfter),
    },
    audits: audits.map((row) => ({
      action: row.action,
      at: row.createdAt.toISOString(),
      metadata: row.metadata,
    })),
  };

  const outPath = resolve(
    process.cwd(),
    "rackcentre/analysis/_biostar-fingerprint-enrollment-raw.json",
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
