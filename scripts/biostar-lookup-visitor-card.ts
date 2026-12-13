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
  const visitorId = "434755cc-42eb-40aa-8ce1-c77c91530776";
  const cards = await prisma.accessCard.findMany({
    where: { visitorId, organization: { slug: "rack-centre" } },
    select: {
      id: true,
      cardNumber: true,
      status: true,
      odooCardId: true,
      validFrom: true,
      validTo: true,
      accessRequestId: true,
      visitorId: true,
    },
  });
  console.log(JSON.stringify({ visitorId, cards }, null, 2));
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(JSON.stringify({ ok: false, error: String(e) }));
  process.exit(1);
});
