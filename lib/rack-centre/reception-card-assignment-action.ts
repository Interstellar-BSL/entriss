"use server";

import { revalidatePath } from "next/cache";

import { getTenantContext } from "@/lib/auth/session";
import {
  assignReceptionTestCard,
  listReceptionTestCards,
} from "@/lib/rack-centre/reception-card-assignment.service";

export async function loadAssignableTestCards() {
  const ctx = await getTenantContext();
  if (!ctx) {
    return [];
  }
  return listReceptionTestCards(ctx);
}

export async function assignTestCard(visitId: string, cardNumber: string) {
  const ctx = await getTenantContext();
  if (!ctx) {
    return { ok: false, message: "You do not have permission to assign a test card." };
  }
  const result = await assignReceptionTestCard(ctx, visitId, cardNumber);
  if (result.ok) {
    revalidatePath("/reception");
    revalidatePath("/integrations/kantech");
  }
  return result;
}
