import { prisma } from "@/lib/db/client";

const SYNC_STALE_MS = 30 * 60 * 1000;

/** A run that is still Running and has not reported progress for 30 minutes is Abandoned. */
export async function abandonStaleSyncRuns(organizationId: string, now = new Date()) {
  const cutoff = new Date(now.getTime() - SYNC_STALE_MS);
  await prisma.odooSyncRun.updateMany({
    where: {
      organizationId,
      status: "RUNNING",
      OR: [
        { lastProgressAt: { lt: cutoff } },
        { lastProgressAt: null, startedAt: { lt: cutoff } },
      ],
    },
    data: {
      status: "ABANDONED",
      finishedAt: now,
      errorSummary: "Sync stopped reporting progress and was marked abandoned.",
    },
  });
}

export async function recordSyncProgress(syncRunId: string, requestsSeen: number) {
  await prisma.odooSyncRun.update({
    where: { id: syncRunId },
    data: {
      requestsSeen,
      lastProgressAt: new Date(),
    },
  });
}
