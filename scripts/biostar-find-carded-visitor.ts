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
    select: { id: true },
  });
  if (!org) throw new Error("org missing");

  const card = await prisma.accessCard.findFirst({
    where: {
      organizationId: org.id,
      cardNumber: { not: "" },
      visitor: { deletedAt: null },
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      cardNumber: true,
      status: true,
      odooCardId: true,
      validFrom: true,
      validTo: true,
      visitorId: true,
      visitor: { select: { firstName: true, lastName: true } },
    },
  });

  if (!card) {
    console.log(JSON.stringify({ ok: false, reason: "no_access_card" }));
    await prisma.$disconnect();
    return;
  }

  const visit = await prisma.visit.findFirst({
    where: {
      organizationId: org.id,
      visitorId: card.visitorId,
      OR: [{ windowStart: { not: null } }, { scheduledAt: { not: null } }],
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      windowStart: true,
      windowEnd: true,
      scheduledAt: true,
      status: true,
    },
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        card,
        visit,
        name: `${card.visitor.firstName} ${card.visitor.lastName}`.trim(),
      },
      null,
      2,
    ),
  );
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(JSON.stringify({ ok: false, error: String(e) }));
  process.exit(1);
});
