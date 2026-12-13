import { apiFetch } from "@/lib/api/client";

export type BioStarIntegrationStatus = {
  key: "biostar";
  name: string;
  presentation:
    | "Not configured"
    | "Disabled"
    | "Connected"
    | "Disconnected"
    | "Error";
  configured: boolean;
  mode: string;
  liveEnabled: boolean;
  baseUrl: string;
  loginIdConfigured: boolean;
  passwordConfigured: boolean;
  tlsInsecure: boolean;
  userGroupId: number;
  lastSuccessAt: string | null;
  lastError: string | null;
  storedStatus: string;
};

export type BioStarTestResult = {
  ok: boolean;
  presentation: "Connected" | "Disconnected";
  message: string;
  lastSuccessAt: string | null;
  lastError: string | null;
  testedAt: string;
};

export type BioStarEnsureResult = {
  biostarUserId: string;
  loginId: string;
  created: boolean;
  updated: boolean;
};

export type BioStarAssignCardResult = {
  biostarUserId: string;
  cardNumber: string;
  biostarCardId: string;
  assigned: boolean;
  alreadyAssigned: boolean;
  accessStatus: string;
  startDatetime: string;
  expiryDatetime: string;
};

export type BioStarRevokeResult = {
  biostarUserId: string;
  accessStatus: string;
  expiryDatetime: string;
  cardsCleared: boolean;
  alreadyRevoked: boolean;
  confirmed: boolean;
};

export function getBioStarStatus() {
  return apiFetch<BioStarIntegrationStatus>("/api/v1/integrations/biostar/status");
}

export function testBioStarConnection() {
  return apiFetch<BioStarTestResult>("/api/v1/integrations/biostar/test", {
    method: "POST",
  });
}

export function ensureBioStarUser(input: { visitorId: string; visitId: string }) {
  return apiFetch<BioStarEnsureResult>("/api/v1/integrations/biostar/users/ensure", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type HidCaptureBioStarSyncResult = {
  ok: boolean;
  captureStatus: string;
  biostarSyncStatus: string;
  enrollmentStatus: string;
  biostarUserId: string | null;
  loginId: string | null;
  created: boolean;
  updated: boolean;
  message: string;
  bothSucceeded: boolean;
};

export function completeHidCaptureBioStarSync(input: {
  visitorId: string;
  visitId: string;
  consentConfirmed: boolean;
  captureSucceeded: boolean;
  captureCode?: string | null;
  captureMessage?: string | null;
  discardedPayloadLength?: number | null;
  sampleRef?: string | null;
  provider?: string;
}) {
  return apiFetch<HidCaptureBioStarSyncResult>(
    "/api/v1/integrations/biostar/capture-sync",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function assignBioStarCard(input: {
  visitorId: string;
  visitId: string;
  accessCardId?: string;
}) {
  return apiFetch<BioStarAssignCardResult>(
    "/api/v1/integrations/biostar/cards/assign",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function revokeBioStarAccess(input: {
  visitorId: string;
  visitId?: string;
}) {
  return apiFetch<BioStarRevokeResult>(
    "/api/v1/integrations/biostar/access/revoke",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}
