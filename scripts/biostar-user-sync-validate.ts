/**
 * Controlled one-visitor BioStar sync validation for Rack Centre lab.
 * Does not assign cards, doors, fingerprints, or sync the full directory.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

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

type Report = Record<string, unknown>;

function normalizeBioStarDt(value: string | null | undefined) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toISOString().replace(/\.\d{3}Z$/, ".00Z");
}

function sanitizeMetadata(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return metadata;
  }
  const copy = { ...(metadata as Record<string, unknown>) };
  for (const key of Object.keys(copy)) {
    const lower = key.toLowerCase();
    if (
      lower.includes("password") ||
      lower.includes("session") ||
      lower.includes("token") ||
      lower.includes("secret")
    ) {
      copy[key] = "[redacted]";
    }
  }
  return copy;
}

async function main() {
  loadEnvFile();

  const { prisma } = await import("../lib/db/client");
  const { createBioStarClient, clearBioStarSessionCache } = await import(
    "../lib/integrations/biostar/biostar-client"
  );
  const {
    biostarLoginIdForVisitor,
    mapVisitorToBioStarCreate,
  } = await import("../lib/integrations/biostar/biostar-mapper");
  const { getBioStarUserGroupId } = await import(
    "../lib/integrations/biostar/biostar-config"
  );
  const { ensureBioStarUser } = await import(
    "../lib/services/biostar-sync.service"
  );
  const { getBioStarLink } = await import(
    "../lib/integrations/biostar/biostar-store"
  );
  const { PERMISSIONS } = await import("../lib/rbac/permissions");
  const { getBioStarConnection } = await import(
    "../lib/integrations/biostar/biostar-connection"
  );

  const report: Report = {
    startedAt: new Date().toISOString(),
    labBaseUrl: process.env.BIOSTAR_BASE_URL ?? null,
    mode: process.env.BIOSTAR_MODE ?? null,
  };

  try {
    const org = await prisma.organization.findFirst({
      where: { slug: "rack-centre", deletedAt: null },
      select: { id: true, name: true, slug: true },
    });
    if (!org) {
      throw new Error("rack-centre organization not found");
    }
    report.organization = org;

    const member = await prisma.organizationMember.findFirst({
      where: {
        organizationId: org.id,
        status: "ACTIVE",
        user: { deletedAt: null },
      },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        userId: true,
        roleId: true,
        role: {
          select: {
            id: true,
            slug: true,
            permissions: { select: { permission: { select: { slug: true } } } },
          },
        },
        user: { select: { id: true, email: true, systemRole: true } },
      },
    });
    if (!member) {
      throw new Error("No active organization member found for rack-centre");
    }

    const permissions = member.role.permissions.map((row) => row.permission.slug);
    if (!permissions.includes(PERMISSIONS.INTEGRATION_SYNC)) {
      permissions.push(PERMISSIONS.INTEGRATION_SYNC, PERMISSIONS.INTEGRATION_READ);
    }

    const visit = await prisma.visit.findFirst({
      where: {
        organizationId: org.id,
        visitor: { deletedAt: null },
        OR: [{ windowStart: { not: null } }, { scheduledAt: { not: null } }],
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        windowStart: true,
        windowEnd: true,
        scheduledAt: true,
        status: true,
        visitor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            company: true,
          },
        },
      },
    });
    if (!visit?.visitor) {
      throw new Error(
        "No suitable Rack Centre visit/visitor found for controlled sync",
      );
    }

    const visitor = visit.visitor;
    const expected = mapVisitorToBioStarCreate({
      visitorId: visitor.id,
      firstName: visitor.firstName,
      lastName: visitor.lastName,
      windowStart: visit.windowStart,
      windowEnd: visit.windowEnd,
      scheduledAt: visit.scheduledAt,
      userGroupId: getBioStarUserGroupId(),
    });

    report.testVisitor = {
      visitorId: visitor.id,
      visitId: visit.id,
      name: `${visitor.firstName} ${visitor.lastName}`.trim(),
      company: visitor.company,
      visitStatus: visit.status,
      windowStart: visit.windowStart?.toISOString() ?? null,
      windowEnd: visit.windowEnd?.toISOString() ?? null,
      scheduledAt: visit.scheduledAt?.toISOString() ?? null,
      expectedLoginId: expected.loginId,
      expectedUserId: expected.userId,
      expectedStart: expected.startDatetime,
      expectedExpiry: expected.expiryDatetime,
    };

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

    const beforeLoginMatch = await client.findUserByLoginId(expected.loginId);
    report.beforeSync = {
      existingByLogin: beforeLoginMatch
        ? { userId: beforeLoginMatch.userId, name: beforeLoginMatch.name }
        : null,
    };

    const first = await ensureBioStarUser(ctx, {
      visitorId: visitor.id,
      visitId: visit.id,
    });
    report.firstEnsure = first;

    const retrievedAfterCreate = await client.getUser(first.biostarUserId);
    report.retrievalAfterFirst = retrievedAfterCreate;

    const linkAfterFirst = await getBioStarLink(org.id, visitor.id);
    report.linkAfterFirst = linkAfterFirst
      ? {
          biostarUserId: linkAfterFirst.biostarUserId,
          loginId: linkAfterFirst.loginId,
          lastVisitId: linkAfterFirst.lastVisitId,
          lastSyncedAt: linkAfterFirst.lastSyncedAt,
        }
      : null;

    const second = await ensureBioStarUser(ctx, {
      visitorId: visitor.id,
      visitId: visit.id,
    });
    report.secondEnsure = second;

    const retrievedAfterSecond = await client.getUser(second.biostarUserId);
    report.retrievalAfterSecond = retrievedAfterSecond;

    const linkAfterSecond = await getBioStarLink(org.id, visitor.id);
    report.linkAfterSecond = linkAfterSecond
      ? {
          biostarUserId: linkAfterSecond.biostarUserId,
          loginId: linkAfterSecond.loginId,
          lastVisitId: linkAfterSecond.lastVisitId,
          lastSyncedAt: linkAfterSecond.lastSyncedAt,
        }
      : null;

    const byLogin = await client.findUserByLoginId(
      biostarLoginIdForVisitor(visitor.id),
    );
    report.duplicateCheck = {
      searchLoginId: biostarLoginIdForVisitor(visitor.id),
      matchedUserId: byLogin?.userId ?? null,
      matchesStoredRef: byLogin?.userId === second.biostarUserId,
      sameIdAcrossRuns: first.biostarUserId === second.biostarUserId,
      firstCreated: first.created,
      secondCreated: second.created,
      secondUpdated: second.updated,
    };

    const connection = await getBioStarConnection(org.id);
    report.integrationConnection = connection
      ? {
          status: connection.status,
          lastSuccessAt: connection.lastSuccessAt?.toISOString() ?? null,
          lastError: connection.lastError,
        }
      : null;

    const audits = await prisma.auditLog.findMany({
      where: {
        organizationId: org.id,
        action: { in: ["BIOSTAR_USER_UPSERTED", "BIOSTAR_USER_SYNC_FAILED"] },
        resourceId: visitor.id,
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        action: true,
        resourceType: true,
        resourceId: true,
        createdAt: true,
        metadata: true,
      },
    });
    report.auditEvidence = audits.map((row) => ({
      id: row.id,
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      createdAt: row.createdAt.toISOString(),
      metadata: sanitizeMetadata(row.metadata),
    }));

    report.validityCheck = {
      expectedName: expected.name,
      actualName: retrievedAfterSecond?.name ?? null,
      nameMatches: retrievedAfterSecond?.name === expected.name,
      expectedLoginId: expected.loginId,
      actualLoginId: retrievedAfterSecond?.loginId ?? null,
      loginMatches:
        (retrievedAfterSecond?.loginId ?? null) === expected.loginId ||
        linkAfterSecond?.loginId === expected.loginId,
      expectedStart: expected.startDatetime,
      actualStart: retrievedAfterSecond?.startDatetime ?? null,
      expectedExpiry: expected.expiryDatetime,
      actualExpiry: retrievedAfterSecond?.expiryDatetime ?? null,
      startMatches:
        normalizeBioStarDt(retrievedAfterSecond?.startDatetime) ===
        normalizeBioStarDt(expected.startDatetime),
      expiryMatches:
        normalizeBioStarDt(retrievedAfterSecond?.expiryDatetime) ===
        normalizeBioStarDt(expected.expiryDatetime),
    };

    report.finishedAt = new Date().toISOString();
    report.verdict = {
      createdOrLinked: Boolean(first.biostarUserId),
      idempotent:
        first.biostarUserId === second.biostarUserId && second.created === false,
      retrievalOk: Boolean(retrievedAfterSecond?.userId),
      linkPersisted: Boolean(linkAfterSecond?.biostarUserId),
    };

    const outPath = resolve(
      process.cwd(),
      "rackcentre/analysis/_biostar-sync-validation-raw.json",
    );
    writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
    console.log(
      JSON.stringify(
        { ok: true, outPath, verdict: report.verdict, first, second },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(
    JSON.stringify({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exit(1);
});
