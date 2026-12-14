import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
};

function createPool(connectionString: string): Pool {
  // Reuse one Pool across Next.js hot reloads — otherwise each HMR cycle can
  // open another set of Neon connections and exhaust the free/pooler budget.
  if (globalForPrisma.pgPool) {
    return globalForPrisma.pgPool;
  }

  // Neon free/pooler: keep the local pool small so concurrent API polls do not
  // open many server connections and queue behind each other.
  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  });
  pool.on("error", (error) => {
    // Idle clients can be closed by Neon; log and let the pool replace them.
    console.error("[db] idle connection closed", error.message);
  });
  globalForPrisma.pgPool = pool;
  return pool;
}

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const pool = createPool(connectionString);
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

/** Read-only pool counters for stability probes (no secrets). */
export function getPgPoolStats() {
  const pool = globalForPrisma.pgPool;
  if (!pool) {
    return {
      available: false as const,
      totalCount: null,
      idleCount: null,
      waitingCount: null,
    };
  }
  return {
    available: true as const,
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  };
}
