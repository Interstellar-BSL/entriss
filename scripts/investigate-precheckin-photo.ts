import { readFileSync } from "node:fs";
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

async function main() {
  loadEnvFile();
  const { prisma } = await import("../lib/db/client");
  const { storedImageUrl } = await import("../lib/rack-centre/stored-image");
  const { extractCheckInMediaFromVisit } = await import(
    "../lib/visits/check-in-media"
  );

  const org = await prisma.organization.findFirst({
    where: { slug: "rack-centre", deletedAt: null },
    select: { id: true },
  });
  if (!org) throw new Error("no org");

  const branch = await prisma.branch.findFirst({
    where: { organizationId: org.id, deletedAt: null },
    select: { id: true, name: true },
  });

  const completed = await prisma.preCheckIn.findMany({
    where: {
      organizationId: org.id,
      status: "COMPLETED",
    },
    orderBy: { updatedAt: "desc" },
    take: 10,
    select: {
      id: true,
      status: true,
      visitorId: true,
      draftData: true,
      completedAt: true,
      requestVisitor: { select: { visitId: true } },
      visitor: {
        select: { id: true, firstName: true, lastName: true, photoUrl: true },
      },
    },
  });

  const visitIds = completed
    .map((r) => r.requestVisitor.visitId)
    .filter((id): id is string => Boolean(id));

  const visits = await prisma.visit.findMany({
    where: { id: { in: visitIds } },
    select: {
      id: true,
      status: true,
      visitorId: true,
      events: {
        where: { type: { in: ["check_in.capture"] } },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: { id: true, type: true, payload: true, createdAt: true },
      },
    },
  });
  const visitById = new Map(visits.map((v) => [v.id, v]));

  let operational: unknown = null;
  if (branch) {
    const settings = await prisma.branchSettings.findUnique({
      where: { branchId: branch.id },
      select: { operationalSettings: true },
    });
    operational = settings?.operationalSettings ?? null;
  }

  const rows = completed.map((row) => {
    const draft = (row.draftData ?? {}) as Record<string, unknown>;
    const draftPhoto = draft.photoDataUrl ?? draft.photoUrl ?? null;
    const visitorPhoto = row.visitor.photoUrl;
    const visit = row.requestVisitor.visitId
      ? visitById.get(row.requestVisitor.visitId)
      : null;
    const media = extractCheckInMediaFromVisit({
      visitor: { photoUrl: visitorPhoto },
      events: (visit?.events ?? []).map((event) => ({
        ...event,
        actor: null,
      })),
    });
    return {
      preCheckInId: row.id,
      name: `${row.visitor.firstName} ${row.visitor.lastName}`,
      visitId: row.requestVisitor.visitId,
      visitStatus: visit?.status ?? null,
      visitorPhotoAccepted: Boolean(storedImageUrl(visitorPhoto)),
      visitorPhotoPrefix: visitorPhoto ? String(visitorPhoto).slice(0, 48) : null,
      draftPhotoAccepted: Boolean(storedImageUrl(draftPhoto)),
      draftPhotoPrefix:
        typeof draftPhoto === "string" ? draftPhoto.slice(0, 48) : null,
      captureEventCount: visit?.events.length ?? 0,
      extractHasPhoto: Boolean(media.photoUrl),
      extractDocCount: media.documents.length,
      wouldBlockPhoto: !media.photoUrl,
    };
  });

  // Also: visitors with photoUrl that is a bare filename
  const badFilenames = await prisma.visitor.findMany({
    where: {
      organizationId: org.id,
      deletedAt: null,
      photoUrl: { not: null },
    },
    take: 30,
    select: { id: true, firstName: true, lastName: true, photoUrl: true },
  });
  const filenameOnly = badFilenames.filter((v) => !storedImageUrl(v.photoUrl));

  console.log(
    JSON.stringify(
      {
        operational,
        sampleCount: rows.length,
        blockedCount: rows.filter((r) => r.wouldBlockPhoto).length,
        rows,
        visitorsWithFilenameOnlyPhoto: filenameOnly.slice(0, 10).map((v) => ({
          id: v.id,
          name: `${v.firstName} ${v.lastName}`,
          photoUrl: v.photoUrl,
        })),
      },
      null,
      2,
    ),
  );
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(String(e));
  process.exit(1);
});
