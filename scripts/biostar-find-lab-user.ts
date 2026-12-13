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
  const { createBioStarClient, clearBioStarSessionCache } = await import(
    "../lib/integrations/biostar/biostar-client"
  );
  clearBioStarSessionCache();
  const client = createBioStarClient();
  await client.authenticate();
  const users = await client.listUsers({ limit: 50, offset: 0 });
  const lab = users.filter(
    (u) =>
      (u.loginId ?? "").startsWith("e_") ||
      (u.userId ?? "").startsWith("9") ||
      (u.name ?? "").toLowerCase().includes("test") ||
      (u.name ?? "").length > 0,
  );
  console.log(
    JSON.stringify(
      {
        totalListed: users.length,
        sample: users.slice(0, 20).map((u) => ({
          userId: u.userId,
          name: u.name,
          loginId: u.loginId,
          start: u.startDatetime,
          expiry: u.expiryDatetime,
        })),
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: String(e) }));
  process.exit(1);
});
