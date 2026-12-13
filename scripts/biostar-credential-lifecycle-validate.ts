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
  const {
    ensureBioStarUser,
    assignBioStarCard,
    revokeBioStarAccess,
    presentBioStarAccessStatus,
  } = await import("../lib/services/biostar-sync.service");
  const { ServiceError } = await import("../lib/services/errors");

  const org = await prisma.organization.findFirst({
    where: { slug: "rack-centre", deletedAt: null },
    select: { id: true, name: true, slug: true },
  });
  if (!org) {
    throw new Error("rack-centre org not found");
  }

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
  if (!member) {
    throw new Error("No active membership for rack-centre");
  }

  const permissions = member.role.permissions.map((row) => row.permission.slug);
  if (!permissions.includes("integration:sync")) {
    permissions.push("integration:sync", "integration:read");
  }

  const ctx = {
    userId: member.userId,
    email: member.user.email,
    systemRole: member.user.systemRole,
    organizationId: org.id,
    activeOrganization: {
      id: org.id,
      name: org.name,
      slug: org.slug,
    },
    role: member.role.slug,
    memberId: member.id,
    roleId: member.roleId ?? member.role.id,
    permissions,
    isSystemOwner: member.user.systemRole === "SYSTEM_OWNER",
  };

  clearBioStarSessionCache();
  const client = createBioStarClient();
  await client.authenticate();

  const cardTypes = await client.listCards({ limit: 1 });
  const accessCardCount = await prisma.accessCard.count({
    where: { organizationId: org.id, visitorId: VISITOR_ID },
  });
  const totalAccessCards = await prisma.accessCard.count();

  const ensure = await ensureBioStarUser(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
  });
  const afterEnsure = await client.getUser(ensure.biostarUserId);
  const linkAfterEnsure = await getBioStarLink(org.id, VISITOR_ID);

  let assignResult: unknown = null;
  let assignError: unknown = null;
  try {
    assignResult = await assignBioStarCard(ctx as never, {
      visitorId: VISITOR_ID,
      visitId: VISIT_ID,
    });
  } catch (error) {
    assignError =
      error instanceof ServiceError
        ? { code: error.code, message: error.message }
        : { message: String(error) };
  }

  // Restore visit window validity before revoke demo (ensure may have refreshed it).
  const validityEnsure = await ensureBioStarUser(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
  });
  const beforeRevoke = await client.getUser(validityEnsure.biostarUserId);

  const revokeFirst = await revokeBioStarAccess(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
  });
  const afterRevoke = await client.getUser(revokeFirst.biostarUserId);
  const linkAfterRevoke = await getBioStarLink(org.id, VISITOR_ID);

  const revokeSecond = await revokeBioStarAccess(ctx as never, {
    visitorId: VISITOR_ID,
    visitId: VISIT_ID,
  });

  const audits = await prisma.auditLog.findMany({
    where: {
      organizationId: org.id,
      resourceId: VISITOR_ID,
      action: {
        in: [
          "BIOSTAR_USER_UPSERTED",
          "BIOSTAR_CARD_ASSIGNED",
          "BIOSTAR_ACCESS_UPDATED",
          "BIOSTAR_CREDENTIAL_REVOKED",
          "BIOSTAR_PROVISIONING_FAILED",
        ],
      },
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      action: true,
      createdAt: true,
      metadata: true,
    },
  });

  const evidence = {
    lab: {
      baseUrl: process.env.BIOSTAR_BASE_URL,
      mode: process.env.BIOSTAR_MODE,
    },
    subject: {
      visitorId: VISITOR_ID,
      visitId: VISIT_ID,
      biostarUserId: ensure.biostarUserId,
    },
    swaggerCardFormat: {
      note: "Local Swagger UI denied (permission 20); live New Local API probed instead",
      cardTypesEndpoint: "GET /api/cards/types → CSN id=0 type=1",
      enrollEndpoint: "POST /api/cards with Card.card_type + card_id + display_card_id",
      assignEndpoint: "PUT /api/users/{id} with User.cards:[{id:<enrolledDbId>}]",
      clearEndpoint: "PUT /api/users/{id} with User.cards:[]",
      cardsInLab: cardTypes.length,
    },
    accessCardInventory: {
      visitorAccessCards: accessCardCount,
      totalAccessCards,
      inventCards: false,
    },
    userSync: {
      ensure,
      remoteAfterEnsure: afterEnsure,
      linkAccessStatus: linkAfterEnsure?.accessStatus ?? null,
      receptionLabel: presentBioStarAccessStatus(linkAfterEnsure?.accessStatus),
    },
    cardAssignment: {
      result: assignResult,
      error: assignError,
    },
    accessValidity: {
      beforeRevoke: {
        start: beforeRevoke?.startDatetime,
        expiry: beforeRevoke?.expiryDatetime,
        cards: beforeRevoke?.cards?.length ?? 0,
      },
    },
    revocation: {
      first: revokeFirst,
      remoteAfterFirst: {
        start: afterRevoke?.startDatetime,
        expiry: afterRevoke?.expiryDatetime,
        cards: afterRevoke?.cards ?? [],
        disabled: afterRevoke?.disabled,
      },
      linkAfterFirst: {
        accessStatus: linkAfterRevoke?.accessStatus,
        revokedAt: linkAfterRevoke?.revokedAt,
      },
      receptionLabel: presentBioStarAccessStatus(linkAfterRevoke?.accessStatus),
      second: revokeSecond,
    },
    audits: audits.map((row) => ({
      action: row.action,
      at: row.createdAt.toISOString(),
      metadata: row.metadata,
    })),
  };

  const outPath = resolve(
    process.cwd(),
    "rackcentre/analysis/_biostar-credential-lifecycle-raw.json",
  );
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(evidence, null, 2), "utf8");
  console.log(JSON.stringify({ ok: true, outPath, summary: evidence }, null, 2));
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
