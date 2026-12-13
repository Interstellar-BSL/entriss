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
  const org = await prisma.organization.findFirst({
    where: { slug: "rack-centre", deletedAt: null },
    select: { id: true, settings: true },
  });
  if (!org) throw new Error("no org");
  const branches = await prisma.branch.findMany({
    where: { organizationId: org.id, deletedAt: null },
    select: { id: true, name: true, slug: true },
  });
  const settings = await prisma.branchSettings.findMany({
    where: { branchId: { in: branches.map((b) => b.id) } },
    select: { branchId: true, operationalSettings: true },
  });
  const rows = await prisma.preCheckIn.findMany({
    where: { organizationId: org.id, status: "COMPLETED" },
    orderBy: { updatedAt: "desc" },
    take: 8,
    select: {
      id: true,
      draftData: true,
      visitor: {
        select: { firstName: true, lastName: true, photoUrl: true },
      },
    },
  });
  const draftSummaries = rows.map((r) => {
    const d =
      r.draftData && typeof r.draftData === "object"
        ? (r.draftData as Record<string, unknown>)
        : {};
    const photo = d.photoDataUrl ?? d.photoUrl ?? null;
    return {
      id: r.id,
      name: `${r.visitor.firstName} ${r.visitor.lastName}`,
      visitorPhotoLen: r.visitor.photoUrl?.length ?? 0,
      draftKeys: Object.keys(d),
      photoType: typeof photo,
      photoLen: typeof photo === "string" ? photo.length : 0,
      photoPrefix: typeof photo === "string" ? photo.slice(0, 40) : null,
      photoName: typeof d.photoName === "string" ? d.photoName : null,
      docs: Array.isArray(d.documents) ? d.documents.length : 0,
      submitted: d.submitted,
    };
  });
  console.log(
    JSON.stringify(
      {
        orgSettings: org.settings,
        branches,
        branchSettings: settings,
        draftSummaries,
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
