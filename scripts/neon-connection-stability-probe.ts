/**
 * Bounded read-only Neon connectivity probe for Rack Centre.
 * Does not mutate records, run migrations, or change DATABASE_URL.
 *
 * Run: npx tsx --env-file=.env scripts/neon-connection-stability-probe.ts
 */
import "dotenv/config";

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { prisma, getPgPoolStats } from "@/lib/db/client";
import { listAccessRequests } from "@/lib/services/access-request.service";
import { listInAppNotifications } from "@/lib/services/notification.service";
import { ALL_PERMISSIONS } from "@/lib/rbac/permissions";
import { buildTenantContext } from "@/lib/tenant/tenant-context";

const RAW_OUT = join(
  process.cwd(),
  "rackcentre",
  "analysis",
  "_neon-connection-stability-raw.json",
);

const ROUNDS = 8;
const PAUSE_MS = 2_000;

type Sample = {
  label: string;
  ok: boolean;
  ms: number;
  error?: string;
  code?: string;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyError(error: unknown): { message: string; code?: string } {
  if (!error || typeof error !== "object") {
    return { message: String(error) };
  }
  const err = error as { message?: string; code?: string; cause?: unknown };
  const message = err.message ?? String(error);
  const cause =
    err.cause && typeof err.cause === "object"
      ? (err.cause as { code?: string; message?: string })
      : null;
  const code = err.code ?? cause?.code;
  return {
    message: cause?.message ? `${message} (${cause.message})` : message,
    code: typeof code === "string" ? code : undefined,
  };
}

async function sample(label: string, fn: () => Promise<unknown>): Promise<Sample> {
  const started = performance.now();
  try {
    await fn();
    return { label, ok: true, ms: Math.round(performance.now() - started) };
  } catch (error) {
    const classified = classifyError(error);
    return {
      label,
      ok: false,
      ms: Math.round(performance.now() - started),
      error: classified.message,
      code: classified.code,
    };
  }
}

async function main() {
  const host = (() => {
    try {
      const url = process.env.DATABASE_URL
        ? new URL(process.env.DATABASE_URL.replace(/^postgresql:/, "https:"))
        : null;
      return url?.hostname ?? null;
    } catch {
      return null;
    }
  })();

  const org = await prisma.organization.findFirst({
    where: { slug: "rack-centre", deletedAt: null, isActive: true },
    select: { id: true, name: true, slug: true },
  });
  if (!org) {
    throw new Error("rack-centre organization not found");
  }

  const member = await prisma.organizationMember.findFirst({
    where: { organizationId: org.id, isActive: true, status: "ACTIVE" },
    select: {
      id: true,
      roleId: true,
      userId: true,
      user: { select: { email: true, systemRole: true } },
      role: { select: { name: true } },
    },
  });
  if (!member) {
    throw new Error("no active Rack Centre member");
  }

  const ctx = buildTenantContext({
    userId: member.userId,
    email: member.user.email,
    systemRole: member.user.systemRole,
    organizationId: org.id,
    organization: org,
    role: member.role.name,
    memberId: member.id,
    roleId: member.roleId,
    permissions: [...ALL_PERMISSIONS],
  });

  const samples: Sample[] = [];
  const poolSnapshots: Array<ReturnType<typeof getPgPoolStats> & { at: string }> = [];

  // Round 0: baseline health
  samples.push(
    await sample("select1", () => prisma.$queryRaw`SELECT 1 AS ok`),
  );
  samples.push(
    await sample("organizationLookup", () =>
      prisma.organization.findFirst({
        where: { id: org.id },
        select: { id: true, slug: true, status: true },
      }),
    ),
  );

  for (let round = 1; round <= ROUNDS; round += 1) {
    samples.push(
      await sample(`round${round}.select1`, () => prisma.$queryRaw`SELECT 1 AS ok`),
    );
    samples.push(
      await sample(`round${round}.orgSlug`, () =>
        prisma.organization.findFirst({
          where: { slug: "rack-centre", deletedAt: null },
          select: { id: true },
        }),
      ),
    );
    if (round % 2 === 0) {
      samples.push(
        await sample(`round${round}.accessRequests`, () =>
          listAccessRequests(ctx, { limit: 10, offset: 0 }),
        ),
      );
      samples.push(
        await sample(`round${round}.notifications`, () =>
          listInAppNotifications(ctx, { limit: 10 }),
        ),
      );
    }
    poolSnapshots.push({ at: new Date().toISOString(), ...getPgPoolStats() });
    if (round < ROUNDS) {
      await sleep(PAUSE_MS);
    }
  }

  // Recovery check: one more SELECT after the observation window
  samples.push(
    await sample("recovery.select1", () => prisma.$queryRaw`SELECT 1 AS ok`),
  );

  const ok = samples.filter((row) => row.ok);
  const failed = samples.filter((row) => !row.ok);
  const latencies = ok.map((row) => row.ms).sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? null;
  const p95 =
    latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] ??
    null;

  const timeoutish = failed.filter((row) => {
    const text = `${row.error ?? ""} ${row.code ?? ""}`.toLowerCase();
    return (
      text.includes("timeout") ||
      text.includes("eai_again") ||
      text.includes("econnreset") ||
      text.includes("terminat")
    );
  });

  const report = {
    generatedAt: new Date().toISOString(),
    host,
    database: "entriss_db",
    observation: {
      rounds: ROUNDS,
      pauseMs: PAUSE_MS,
      samples: samples.length,
    },
    pool: {
      config: { max: 5, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 10_000 },
      snapshots: poolSnapshots,
    },
    results: {
      successCount: ok.length,
      failureCount: failed.length,
      successRate:
        samples.length === 0
          ? 0
          : Number(((ok.length / samples.length) * 100).toFixed(1)),
      latencyMs: {
        min: latencies[0] ?? null,
        p50,
        p95,
        max: latencies[latencies.length - 1] ?? null,
      },
      timeoutOrDnsFailures: timeoutish.length,
      failures: failed,
    },
    samples,
  };

  writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  try {
    await prisma.$disconnect();
  } catch {
    /* ignore */
  }
  process.exitCode = 1;
});
