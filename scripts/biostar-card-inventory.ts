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
  const total = await prisma.accessCard.count();
  const sample = await prisma.accessCard.findMany({
    take: 8,
    select: {
      id: true,
      cardNumber: true,
      organizationId: true,
      visitorId: true,
      status: true,
    },
  });
  const visit = await prisma.visit.findFirst({
    where: { id: "8ce26a7b-6669-4632-9819-f8c151775d8f" },
    select: { id: true, odooAccessRequestId: true, visitorId: true },
  });
  let snapshotCard: unknown = null;
  if (visit?.odooAccessRequestId) {
    const req = await prisma.odooAccessRequest.findFirst({
      where: { id: visit.odooAccessRequestId },
      select: { id: true, reference: true, rawSnapshot: true },
    });
    const raw = req?.rawSnapshot as Record<string, unknown> | null;
    const visitors = Array.isArray(raw?.visitors) ? raw.visitors : [];
    snapshotCard = {
      reference: req?.reference,
      topLevelCard: raw?.access_card ?? null,
      visitorCards: visitors.map((v) => {
        const row = v as Record<string, unknown>;
        return {
          name: row.name ?? null,
          access_card: row.access_card ?? null,
        };
      }),
    };
  }

  // Any request visitor with card in snapshot
  const requests = await prisma.odooAccessRequest.findMany({
    where: { organization: { slug: "rack-centre" } },
    take: 40,
    orderBy: { updatedAt: "desc" },
    select: { id: true, reference: true, rawSnapshot: true },
  });
  const withCards: Array<{ reference: string | null; card: unknown }> = [];
  for (const req of requests) {
    const raw = req.rawSnapshot as Record<string, unknown> | null;
    const visitors = Array.isArray(raw?.visitors) ? raw.visitors : [];
    for (const v of visitors) {
      const row = v as Record<string, unknown>;
      const card = row.access_card as Record<string, unknown> | null;
      if (card && typeof card.number === "string" && card.number.trim()) {
        withCards.push({ reference: req.reference, card });
      }
    }
    if (withCards.length >= 5) break;
  }

  console.log(
    JSON.stringify({ total, sample, visit, snapshotCard, withCards }, null, 2),
  );
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(JSON.stringify({ ok: false, error: String(e) }));
  process.exit(1);
});
