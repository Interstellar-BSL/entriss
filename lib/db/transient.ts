import { isPrismaKnownRequestError } from "@/lib/db/prisma-errors";

const TRANSIENT_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024", "P2034"]);

const TRANSIENT_MESSAGE =
  /connection terminated|connection closed|econnreset|econnrefused|etimedout|too many clients|server closed the connection|timeout exceeded|can't reach database server|kind:\s*"closed"/i;

export function isTransientDbError(error: unknown): boolean {
  if (isPrismaKnownRequestError(error) && TRANSIENT_CODES.has(error.code)) {
    return true;
  }

  const message = error instanceof Error ? error.message : String(error);
  return TRANSIENT_MESSAGE.test(message);
}

/** One retry for a dropped or saturated connection. The query itself is unchanged. */
export async function withTransientRetry<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isTransientDbError(error)) {
      throw error;
    }
    return run();
  }
}
