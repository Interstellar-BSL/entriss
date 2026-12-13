import { writeAuditLog } from "@/lib/audit/logger";
import { prisma } from "@/lib/db/client";
import {
  createBioStarClient,
  clearBioStarSessionCache,
} from "@/lib/integrations/biostar/biostar-client";
import {
  getBioStarConfigSummary,
  getBioStarMode,
  getBioStarSyncOrganizationId,
  getBioStarUserGroupId,
  isBioStarConfigured,
  isBioStarLiveEnabled,
} from "@/lib/integrations/biostar/biostar-config";
import {
  getBioStarConnection,
  upsertBioStarConnection,
} from "@/lib/integrations/biostar/biostar-connection";
import { BioStarApiError } from "@/lib/integrations/biostar/biostar-errors";
import type {
  BioStarAccessStatus,
  BioStarLinkRecord,
} from "@/lib/integrations/biostar/biostar-dto";
import {
  biostarLoginIdForVisitor,
  cardNumbersMatch,
  formatBioStarDateTime,
  mapAccessCardNumberForBioStar,
  mapVisitorToBioStarCreate,
  mapVisitorToBioStarUpdate,
} from "@/lib/integrations/biostar/biostar-mapper";
import {
  BIOSTAR_SYNC_FRESHNESS_MS,
  canSkipBioStarUserWrite,
} from "@/lib/integrations/biostar/biostar-sync-policy";
import {
  getBioStarLink,
  saveBioStarLink,
} from "@/lib/integrations/biostar/biostar-store";

export { BIOSTAR_SYNC_FRESHNESS_MS, canSkipBioStarUserWrite };
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { publishCardIssued } from "@/lib/rack-centre/odoo-outbound.service";
import { assertRackCentreEnabled } from "@/lib/services/access-request.service";
import { ServiceError } from "@/lib/services/errors";
import { requirePermission, type TenantContext } from "@/lib/tenant/tenant-context";

export const BIOSTAR_ACCESS_STATUS_LABEL: Record<BioStarAccessStatus, string> = {
  user_synced: "BioStar user synchronized",
  card_assigned: "Card assigned",
  access_active: "Access active",
  revocation_pending: "Revocation pending",
  revoked: "Revoked",
};

export function presentBioStarAccessStatus(
  status: BioStarAccessStatus | null | undefined,
): { label: string; tone: string } | null {
  if (!status) {
    return null;
  }
  switch (status) {
    case "user_synced":
      return { label: BIOSTAR_ACCESS_STATUS_LABEL[status], tone: "" };
    case "card_assigned":
      return { label: BIOSTAR_ACCESS_STATUS_LABEL[status], tone: "success" };
    case "access_active":
      return { label: BIOSTAR_ACCESS_STATUS_LABEL[status], tone: "success" };
    case "revocation_pending":
      return { label: BIOSTAR_ACCESS_STATUS_LABEL[status], tone: "warning" };
    case "revoked":
      return { label: BIOSTAR_ACCESS_STATUS_LABEL[status], tone: "danger" };
    default:
      return null;
  }
}


export type BioStarPresentationStatus =
  | "Not configured"
  | "Disabled"
  | "Connected"
  | "Disconnected"
  | "Error";

function assertOrgBinding(organizationId: string) {
  const bound = getBioStarSyncOrganizationId();
  if (bound && bound !== organizationId) {
    throw new ServiceError(
      "BIOSTAR_ORG_MISMATCH",
      "BioStar is bound to a different organization",
    );
  }
}

function presentStatus(input: {
  configured: boolean;
  mode: string;
  storedStatus: string | null;
}): BioStarPresentationStatus {
  if (!input.configured) {
    return "Not configured";
  }
  if (input.mode === "off") {
    return "Disabled";
  }
  if (input.mode === "simulated") {
    // Simulated never claims a live Connected state.
    return "Disabled";
  }
  switch (input.storedStatus) {
    case "CONNECTED":
      return "Connected";
    case "DEGRADED":
      return "Error";
    case "DISCONNECTED":
      return "Disconnected";
    default:
      return "Disconnected";
  }
}

export async function getBioStarIntegrationStatus(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_READ);
  await assertRackCentreEnabled(ctx);
  assertOrgBinding(ctx.organizationId);

  const summary = getBioStarConfigSummary();
  const connection = await getBioStarConnection(ctx.organizationId);
  const presentation = presentStatus({
    configured: summary.configured,
    mode: summary.mode,
    storedStatus: connection?.status ?? null,
  });

  return {
    key: "biostar",
    name: "BioStar 2",
    presentation,
    configured: summary.configured,
    mode: summary.mode,
    liveEnabled: summary.liveEnabled,
    baseUrl: summary.baseUrl,
    loginIdConfigured: summary.loginId === "(set)",
    passwordConfigured: summary.password === "(set)",
    tlsInsecure: summary.tlsInsecure,
    userGroupId: summary.userGroupId,
    lastSuccessAt: connection?.lastSuccessAt?.toISOString() ?? null,
    lastError: connection?.lastError ?? null,
    storedStatus: connection?.status ?? "UNKNOWN",
  };
}

export async function testBioStarConnection(ctx: TenantContext) {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);
  assertOrgBinding(ctx.organizationId);

  if (!isBioStarConfigured()) {
    await upsertBioStarConnection(ctx.organizationId, {
      status: "DISCONNECTED",
      lastError: "BioStar credentials or base URL are not configured",
    });
    throw new ServiceError(
      "BIOSTAR_NOT_CONFIGURED",
      "BioStar is not configured. Set BIOSTAR_BASE_URL, BIOSTAR_LOGIN_ID, and BIOSTAR_PASSWORD.",
    );
  }

  if (getBioStarMode() !== "live") {
    await upsertBioStarConnection(ctx.organizationId, {
      status: "DISCONNECTED",
      lastError: `BioStar mode is ${getBioStarMode()} — set BIOSTAR_MODE=live for live API calls`,
    });
    throw new ServiceError(
      "BIOSTAR_MODE_DISABLED",
      `BioStar mode is "${getBioStarMode()}". Set BIOSTAR_MODE=live to test the live API.`,
    );
  }

  clearBioStarSessionCache();
  const client = createBioStarClient();
  const health = await client.healthCheck();
  const now = new Date();

  if (!health.ok) {
    await upsertBioStarConnection(ctx.organizationId, {
      status: "DISCONNECTED",
      lastError: health.message,
    });
    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_HEALTH_FAILED",
      resourceType: "integration_connection",
      resourceId: "biostar",
      metadata: { message: health.message },
    });
    return {
      ok: false as const,
      presentation: "Disconnected" as const,
      message: health.message,
      lastSuccessAt: null,
      lastError: health.message,
      testedAt: now.toISOString(),
    };
  }

  await upsertBioStarConnection(ctx.organizationId, {
    status: "CONNECTED",
    lastSuccessAt: now,
    lastError: null,
  });
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "BIOSTAR_HEALTH_SUCCEEDED",
    resourceType: "integration_connection",
    resourceId: "biostar",
    metadata: { message: health.message },
  });

  return {
    ok: true as const,
    presentation: "Connected" as const,
    message: health.message,
    lastSuccessAt: now.toISOString(),
    lastError: null,
    testedAt: now.toISOString(),
  };
}

export type EnsureBioStarUserResult = {
  biostarUserId: string;
  loginId: string;
  created: boolean;
  updated: boolean;
  /** True when a prior confirmed sync was reused without a BioStar write. */
  skipped: boolean;
  skipReason?: string | null;
};

function windowIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/**
 * Core Visitor → BioStar User sync (no RBAC). Callers must authorize.
 * Does not send NIN, Prembly, or fingerprint material.
 */
export async function ensureBioStarUserCore(
  ctx: Pick<TenantContext, "organizationId" | "userId">,
  input: { visitorId: string; visitId: string },
): Promise<EnsureBioStarUserResult> {
  assertOrgBinding(ctx.organizationId);

  if (!isBioStarLiveEnabled()) {
    throw new ServiceError(
      "BIOSTAR_NOT_CONFIGURED",
      "BioStar live mode is not enabled or credentials are incomplete",
    );
  }

  const visitor = await prisma.visitor.findFirst({
    where: {
      id: input.visitorId,
      organizationId: ctx.organizationId,
      deletedAt: null,
    },
    select: { id: true, firstName: true, lastName: true },
  });
  if (!visitor) {
    throw new ServiceError("VISITOR_NOT_FOUND", "Visitor not found");
  }

  const visit = await prisma.visit.findFirst({
    where: {
      id: input.visitId,
      organizationId: ctx.organizationId,
      visitorId: visitor.id,
    },
    select: {
      id: true,
      windowStart: true,
      windowEnd: true,
      scheduledAt: true,
    },
  });
  if (!visit) {
    throw new ServiceError("VISIT_NOT_FOUND", "Visit not found for visitor");
  }

  const mapInput = {
    visitorId: visitor.id,
    firstName: visitor.firstName,
    lastName: visitor.lastName,
    windowStart: visit.windowStart,
    windowEnd: visit.windowEnd,
    scheduledAt: visit.scheduledAt,
    userGroupId: getBioStarUserGroupId(),
  };
  const createPayload = mapVisitorToBioStarCreate(mapInput);
  const updatePayload = mapVisitorToBioStarUpdate(mapInput);
  const loginId = biostarLoginIdForVisitor(visitor.id);
  const displayName = `${visitor.firstName} ${visitor.lastName}`.trim() || "Visitor";
  const syncedWindowStart = windowIso(visit.windowStart ?? visit.scheduledAt);
  const syncedWindowEnd = windowIso(
    visit.windowEnd ??
      (visit.scheduledAt
        ? new Date(visit.scheduledAt.getTime() + 8 * 60 * 60 * 1000)
        : null),
  );
  const client = createBioStarClient();

  try {
    const existingLink = await getBioStarLink(ctx.organizationId, visitor.id);
    const nowMs = Date.now();
    if (existingLink) {
      const skipDecision = canSkipBioStarUserWrite({
        link: existingLink,
        visitId: visit.id,
        windowStart: syncedWindowStart,
        windowEnd: syncedWindowEnd,
        name: displayName.slice(0, 120),
        nowMs,
      });
      if (skipDecision.skip) {
        // Light existence check — do not trust a deleted remote user.
        const remote = await client.getUser(existingLink.biostarUserId);
        if (remote) {
          await writeAuditLog({
            organizationId: ctx.organizationId,
            actorId: ctx.userId,
            action: "BIOSTAR_USER_UPSERTED",
            resourceType: "Visitor",
            resourceId: visitor.id,
            metadata: {
              visitId: visit.id,
              biostarUserId: existingLink.biostarUserId,
              loginId: existingLink.loginId,
              created: false,
              updated: false,
              skipped: true,
              skipReason: skipDecision.reason,
              accessStatus: existingLink.accessStatus ?? "user_synced",
            },
          });
          return {
            biostarUserId: existingLink.biostarUserId,
            loginId: existingLink.loginId,
            created: false,
            updated: false,
            skipped: true,
            skipReason: skipDecision.reason,
          };
        }
      }
    }

    let biostarUserId = existingLink?.biostarUserId ?? null;
    let created = false;
    let updated = false;

    if (biostarUserId) {
      const remote = await client.getUser(biostarUserId);
      if (remote) {
        await client.updateUser(biostarUserId, updatePayload);
        updated = true;
      } else {
        biostarUserId = null;
      }
    }

    if (!biostarUserId) {
      const byLogin = await client.findUserByLoginId(loginId);
      if (byLogin) {
        biostarUserId = byLogin.userId;
        await client.updateUser(biostarUserId, updatePayload);
        updated = true;
      } else {
        const byDeterministicId = await client.getUser(createPayload.userId);
        if (byDeterministicId) {
          biostarUserId = byDeterministicId.userId;
          await client.updateUser(biostarUserId, updatePayload);
          updated = true;
        } else {
          const createdUser = await client.createUser(createPayload);
          biostarUserId = createdUser.userId;
          created = true;
        }
      }
    }

    const nowIso = new Date().toISOString();
    const prior = existingLink;
    const nextAccess: BioStarAccessStatus =
      prior?.accessStatus === "revoked" ||
      prior?.accessStatus === "revocation_pending"
        ? "user_synced"
        : prior?.accessStatus === "card_assigned" ||
            prior?.accessStatus === "access_active"
          ? prior.accessStatus
          : "user_synced";

    await saveBioStarLink(ctx.organizationId, {
      visitorId: visitor.id,
      biostarUserId,
      loginId,
      lastVisitId: visit.id,
      lastSyncedAt: nowIso,
      lastError: null,
      accessStatus: nextAccess,
      entrissAccessCardId: prior?.entrissAccessCardId ?? null,
      cardNumber: prior?.cardNumber ?? null,
      cardAssignedAt: prior?.cardAssignedAt ?? null,
      revokedAt: nextAccess === "user_synced" ? null : prior?.revokedAt ?? null,
      lastSyncedWindowStart: syncedWindowStart,
      lastSyncedWindowEnd: syncedWindowEnd,
      lastSyncedName: displayName.slice(0, 120),
    });

    await upsertBioStarConnection(ctx.organizationId, {
      status: "CONNECTED",
      lastSuccessAt: new Date(),
      lastError: null,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_USER_UPSERTED",
      resourceType: "Visitor",
      resourceId: visitor.id,
      metadata: {
        visitId: visit.id,
        biostarUserId,
        loginId,
        created,
        updated,
        skipped: false,
        accessStatus: nextAccess,
      },
    });

    return {
      biostarUserId,
      loginId,
      created,
      updated,
      skipped: false,
      skipReason: null,
    };
  } catch (error) {
    const message =
      error instanceof BioStarApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : "BioStar user sync failed";

    await upsertBioStarConnection(ctx.organizationId, {
      status: "DEGRADED",
      lastError: message,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_USER_SYNC_FAILED",
      resourceType: "Visitor",
      resourceId: visitor.id,
      metadata: {
        visitId: visit.id,
        message,
      },
    });

    if (error instanceof ServiceError) {
      throw error;
    }
    throw new ServiceError("BIOSTAR_SYNC_FAILED", message);
  }
}

/**
 * Idempotent Visitor → BioStar User sync (Integrations permission).
 * Does not send NIN, Prembly, or fingerprint material.
 */
export async function ensureBioStarUser(
  ctx: TenantContext,
  input: { visitorId: string; visitId: string },
): Promise<EnsureBioStarUserResult> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);
  return ensureBioStarUserCore(ctx, input);
}

export type AssignBioStarCardResult = {
  biostarUserId: string;
  cardNumber: string;
  biostarCardId: string;
  assigned: boolean;
  alreadyAssigned: boolean;
  accessStatus: BioStarAccessStatus;
  startDatetime: string;
  expiryDatetime: string;
};

/**
 * Assign an existing Entriss AccessCard to a linked BioStar user.
 * Never invents card numbers. Fail-closed when no AccessCard exists.
 */
export async function assignBioStarCard(
  ctx: TenantContext,
  input: { visitorId: string; visitId: string; accessCardId?: string },
): Promise<AssignBioStarCardResult> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);
  assertOrgBinding(ctx.organizationId);

  if (!isBioStarLiveEnabled()) {
    throw new ServiceError(
      "BIOSTAR_NOT_CONFIGURED",
      "BioStar live mode is not enabled or credentials are incomplete",
    );
  }

  const ensure = await ensureBioStarUser(ctx, {
    visitorId: input.visitorId,
    visitId: input.visitId,
  });

  const visit = await prisma.visit.findFirst({
    where: {
      id: input.visitId,
      organizationId: ctx.organizationId,
      visitorId: input.visitorId,
    },
    select: {
      id: true,
      windowStart: true,
      windowEnd: true,
      scheduledAt: true,
    },
  });
  if (!visit) {
    throw new ServiceError("VISIT_NOT_FOUND", "Visit not found for visitor");
  }

  const accessCard = await prisma.accessCard.findFirst({
    where: {
      organizationId: ctx.organizationId,
      visitorId: input.visitorId,
      ...(input.accessCardId ? { id: input.accessCardId } : {}),
      cardNumber: { not: "" },
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    select: {
      id: true,
      cardNumber: true,
      status: true,
    },
  });

  if (!accessCard?.cardNumber?.trim()) {
    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_PROVISIONING_FAILED",
      resourceType: "Visitor",
      resourceId: input.visitorId,
      metadata: {
        visitId: input.visitId,
        biostarUserId: ensure.biostarUserId,
        reason: "NO_ACCESS_CARD",
        message:
          "No Entriss AccessCard found for visitor — card numbers are never invented",
      },
    });
    throw new ServiceError(
      "BIOSTAR_CARD_REQUIRED",
      "No Entriss AccessCard found for this visitor. Card numbers are never invented.",
    );
  }

  const mapped = mapAccessCardNumberForBioStar(accessCard.cardNumber);
  const validity = mapVisitorToBioStarUpdate({
    visitorId: input.visitorId,
    firstName: "",
    lastName: "",
    windowStart: visit.windowStart,
    windowEnd: visit.windowEnd,
    scheduledAt: visit.scheduledAt,
    userGroupId: getBioStarUserGroupId(),
  });
  const client = createBioStarClient();

  try {
    const remote = await client.getUser(ensure.biostarUserId);
    if (!remote) {
      throw new ServiceError(
        "BIOSTAR_USER_MISSING",
        "BioStar user was not found after ensure",
      );
    }

    const alreadyOnUser = remote.cards.some((card) =>
      cardNumbersMatch(card.cardId, mapped.cardId) ||
      cardNumbersMatch(card.displayCardId, accessCard.cardNumber) ||
      cardNumbersMatch(card.cardId, accessCard.cardNumber),
    );

    let biostarCardId: string | null =
      remote.cards.find(
        (card) =>
          cardNumbersMatch(card.cardId, mapped.cardId) ||
          cardNumbersMatch(card.displayCardId, accessCard.cardNumber),
      )?.id ?? null;

    if (!alreadyOnUser) {
      let enrolled = await client.findCardByCardId(mapped.cardId);
      if (!enrolled?.id) {
        enrolled = await client.createCsnCard({
          cardNumber: accessCard.cardNumber,
          cardTypeId: "0",
        });
      }
      if (!enrolled.id) {
        throw new ServiceError(
          "BIOSTAR_CARD_ENROLL_FAILED",
          "BioStar enrolled card did not return a database id",
        );
      }
      biostarCardId = enrolled.id;

      // Duplicate prevention: if card already exists assigned elsewhere, BioStar
      // will reject the PUT — surface as provisioning failure.
      await client.updateUser(ensure.biostarUserId, {
        startDatetime: validity.startDatetime,
        expiryDatetime: validity.expiryDatetime,
        disabled: false,
        cardIds: [enrolled.id],
      });
    } else {
      await client.updateUser(ensure.biostarUserId, {
        startDatetime: validity.startDatetime,
        expiryDatetime: validity.expiryDatetime,
        disabled: false,
      });
    }

    const confirmed = await client.getUser(ensure.biostarUserId);
    const confirmedCard = confirmed?.cards.find(
      (card) =>
        cardNumbersMatch(card.cardId, mapped.cardId) ||
        cardNumbersMatch(card.displayCardId, accessCard.cardNumber) ||
        card.id === biostarCardId,
    );
    if (!confirmedCard) {
      throw new ServiceError(
        "BIOSTAR_CARD_ASSIGN_FAILED",
        "BioStar did not confirm the card on the user after assignment",
      );
    }

    const nowIso = new Date().toISOString();
    const accessStatus: BioStarAccessStatus = "access_active";
    const prior = await getBioStarLink(ctx.organizationId, input.visitorId);
    const link: BioStarLinkRecord = {
      visitorId: input.visitorId,
      biostarUserId: ensure.biostarUserId,
      loginId: ensure.loginId,
      lastVisitId: visit.id,
      lastSyncedAt: nowIso,
      lastError: null,
      accessStatus,
      entrissAccessCardId: accessCard.id,
      cardNumber: accessCard.cardNumber,
      cardAssignedAt: prior?.cardAssignedAt ?? nowIso,
      revokedAt: null,
    };
    await saveBioStarLink(ctx.organizationId, link);

    await upsertBioStarConnection(ctx.organizationId, {
      status: "CONNECTED",
      lastSuccessAt: new Date(),
      lastError: null,
    });

    if (!alreadyOnUser) {
      await writeAuditLog({
        organizationId: ctx.organizationId,
        actorId: ctx.userId,
        action: "BIOSTAR_CARD_ASSIGNED",
        resourceType: "Visitor",
        resourceId: input.visitorId,
        metadata: {
          visitId: visit.id,
          biostarUserId: ensure.biostarUserId,
          entrissAccessCardId: accessCard.id,
          cardNumber: accessCard.cardNumber,
          biostarCardId: confirmedCard.id,
          accessStatus: "card_assigned",
        },
      });
    }

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_ACCESS_UPDATED",
      resourceType: "Visitor",
      resourceId: input.visitorId,
      metadata: {
        visitId: visit.id,
        biostarUserId: ensure.biostarUserId,
        startDatetime: validity.startDatetime,
        expiryDatetime: validity.expiryDatetime,
        accessStatus,
        alreadyAssigned: alreadyOnUser,
      },
    });

    if (!alreadyOnUser) {
      const holder = await prisma.visitor.findFirst({
        where: { id: input.visitorId, organizationId: ctx.organizationId },
        select: { firstName: true, lastName: true },
      });
      const holderName = holder
        ? `${holder.firstName} ${holder.lastName}`.trim()
        : accessCard.cardNumber;
      await publishCardIssued(ctx, {
        visitId: visit.id,
        cardNumber: accessCard.cardNumber,
        holderName,
      });
    }

    return {
      biostarUserId: ensure.biostarUserId,
      cardNumber: accessCard.cardNumber,
      biostarCardId: confirmedCard.id ?? biostarCardId!,
      assigned: !alreadyOnUser,
      alreadyAssigned: alreadyOnUser,
      accessStatus,
      startDatetime: validity.startDatetime!,
      expiryDatetime: validity.expiryDatetime!,
    };
  } catch (error) {
    if (error instanceof ServiceError && error.code === "BIOSTAR_CARD_REQUIRED") {
      throw error;
    }
    const message =
      error instanceof BioStarApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : "BioStar card assignment failed";

    await upsertBioStarConnection(ctx.organizationId, {
      status: "DEGRADED",
      lastError: message,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_PROVISIONING_FAILED",
      resourceType: "Visitor",
      resourceId: input.visitorId,
      metadata: {
        visitId: input.visitId,
        biostarUserId: ensure.biostarUserId,
        entrissAccessCardId: accessCard.id,
        cardNumber: accessCard.cardNumber,
        message,
      },
    });

    if (error instanceof ServiceError) {
      throw error;
    }
    throw new ServiceError("BIOSTAR_SYNC_FAILED", message);
  }
}

export type RevokeBioStarAccessResult = {
  biostarUserId: string;
  accessStatus: BioStarAccessStatus;
  expiryDatetime: string;
  cardsCleared: boolean;
  alreadyRevoked: boolean;
  confirmed: boolean;
};

/**
 * Checkout revocation: expire validity and clear assigned card credentials.
 * Does not touch doors, access groups, or fingerprints.
 */
export async function revokeBioStarAccess(
  ctx: TenantContext,
  input: { visitorId: string; visitId?: string },
): Promise<RevokeBioStarAccessResult> {
  requirePermission(ctx, PERMISSIONS.INTEGRATION_SYNC);
  await assertRackCentreEnabled(ctx);
  assertOrgBinding(ctx.organizationId);

  if (!isBioStarLiveEnabled()) {
    throw new ServiceError(
      "BIOSTAR_NOT_CONFIGURED",
      "BioStar live mode is not enabled or credentials are incomplete",
    );
  }

  const link = await getBioStarLink(ctx.organizationId, input.visitorId);
  if (!link?.biostarUserId) {
    throw new ServiceError(
      "BIOSTAR_LINK_MISSING",
      "Visitor has no BioStar user link to revoke",
    );
  }

  if (link.accessStatus === "revoked") {
    return {
      biostarUserId: link.biostarUserId,
      accessStatus: "revoked",
      expiryDatetime: link.revokedAt ?? formatBioStarDateTime(new Date()),
      cardsCleared: true,
      alreadyRevoked: true,
      confirmed: true,
    };
  }

  const pendingAt = new Date().toISOString();
  await saveBioStarLink(ctx.organizationId, {
    ...link,
    accessStatus: "revocation_pending",
    lastSyncedAt: pendingAt,
    lastError: null,
    lastVisitId: input.visitId ?? link.lastVisitId,
  });

  const client = createBioStarClient();
  const expiryDatetime = formatBioStarDateTime(new Date());

  try {
    await client.updateUser(link.biostarUserId, {
      expiryDatetime,
      disabled: false,
      cardIds: [],
    });

    const confirmed = await client.getUser(link.biostarUserId);
    const cardsCleared = (confirmed?.cards.length ?? 0) === 0;
    const expiryMatches =
      Boolean(confirmed?.expiryDatetime) &&
      new Date(confirmed!.expiryDatetime!).getTime() <= Date.now() + 60_000;

    if (!confirmed || !cardsCleared || !expiryMatches) {
      throw new ServiceError(
        "BIOSTAR_REVOKE_UNCONFIRMED",
        "BioStar did not confirm credential revocation",
        {
          cardsCleared,
          expiryDatetime: confirmed?.expiryDatetime ?? null,
        },
      );
    }

    const revokedAt = new Date().toISOString();
    await saveBioStarLink(ctx.organizationId, {
      ...link,
      lastVisitId: input.visitId ?? link.lastVisitId,
      lastSyncedAt: revokedAt,
      lastError: null,
      accessStatus: "revoked",
      revokedAt,
      cardAssignedAt: link.cardAssignedAt ?? null,
      entrissAccessCardId: link.entrissAccessCardId ?? null,
      cardNumber: link.cardNumber ?? null,
    });

    await upsertBioStarConnection(ctx.organizationId, {
      status: "CONNECTED",
      lastSuccessAt: new Date(),
      lastError: null,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_CREDENTIAL_REVOKED",
      resourceType: "Visitor",
      resourceId: input.visitorId,
      metadata: {
        visitId: input.visitId ?? link.lastVisitId,
        biostarUserId: link.biostarUserId,
        expiryDatetime: confirmed.expiryDatetime,
        cardsCleared,
        accessStatus: "revoked",
      },
    });

    return {
      biostarUserId: link.biostarUserId,
      accessStatus: "revoked",
      expiryDatetime: confirmed.expiryDatetime!,
      cardsCleared,
      alreadyRevoked: false,
      confirmed: true,
    };
  } catch (error) {
    const message =
      error instanceof BioStarApiError
        ? error.message
        : error instanceof Error
          ? error.message
          : "BioStar credential revocation failed";

    await saveBioStarLink(ctx.organizationId, {
      ...link,
      accessStatus: "revocation_pending",
      lastSyncedAt: new Date().toISOString(),
      lastError: message,
      lastVisitId: input.visitId ?? link.lastVisitId,
    });

    await upsertBioStarConnection(ctx.organizationId, {
      status: "DEGRADED",
      lastError: message,
    });

    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action: "BIOSTAR_PROVISIONING_FAILED",
      resourceType: "Visitor",
      resourceId: input.visitorId,
      metadata: {
        visitId: input.visitId ?? link.lastVisitId,
        biostarUserId: link.biostarUserId,
        phase: "revoke",
        message,
      },
    });

    if (error instanceof ServiceError) {
      throw error;
    }
    throw new ServiceError("BIOSTAR_SYNC_FAILED", message);
  }
}
