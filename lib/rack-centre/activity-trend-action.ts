"use server";

import { getCommandCentreTrend, type CommandCentreTrend } from "@/lib/rack-centre/command-centre-data";

const unavailable: CommandCentreTrend = {
  points: [],
  note: "The activity trend is unavailable.",
  includeAccessRequests: false,
};

export async function loadActivityTrend(dayCount: number): Promise<CommandCentreTrend> {
  if (dayCount !== 7 && dayCount !== 30 && dayCount !== 90) {
    return unavailable;
  }

  try {
    return await getCommandCentreTrend(dayCount);
  } catch {
    return unavailable;
  }
}
