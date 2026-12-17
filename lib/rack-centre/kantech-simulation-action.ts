"use server";

import { revalidatePath } from "next/cache";

import { requireIntegrationsAccess } from "@/lib/rack-centre/integrations-access";
import { runKantechSimulation, type KantechActionResult } from "@/lib/rack-centre/kantech-simulation.service";
import { PermissionDeniedError } from "@/lib/tenant/tenant-context";

const denied: KantechActionResult = {
  ok: false,
  duplicate: false,
  message: "You do not have permission to run this simulation.",
  response: null,
};

async function run(visitId: string, operation: "PROVISION_ACCESS" | "REVOKE_ACCESS") {
  const access = await requireIntegrationsAccess();
  if (access.denied || !access.canSync) {
    return denied;
  }
  try {
    const result = await runKantechSimulation(access.ctx, visitId, operation);
    revalidatePath("/integrations/kantech");
    revalidatePath("/integrations");
    return result;
  } catch (error) {
    if (error instanceof PermissionDeniedError) {
      return denied;
    }
    return {
      ok: false,
      duplicate: false,
      message: "The simulation could not be recorded. No physical Kantech permissions were changed.",
      response: null,
    };
  }
}

export async function simulateKantechProvisioning(visitId: string) {
  return run(visitId, "PROVISION_ACCESS");
}

export async function simulateKantechRevocation(visitId: string) {
  return run(visitId, "REVOKE_ACCESS");
}
