import type { VisitStatus } from "@prisma/client";
import { ApiError, apiFetch, type PaginatedResult } from "@/lib/api/client";
import type { VisitWithRelations } from "@/lib/services/internal/visit-include";
import {
  detachVisitDetail,
  detachVisitWithRelations,
  detachVisits,
} from "@/lib/visits/detach";
import type {
  A4BadgeLayout,
  CheckInResult,
  CheckOutResult,
  RegisterVisitResponse,
  ResolvedVisitQrResult,
  ThermalBadgeData,
  VisitDetail,
  VisitQRResult,
} from "@/lib/visits/types";
import type { FindVisitByVisitorDetailsInput } from "@/lib/validations/operations";

export interface ListVisitsParams {
  limit?: number;
  offset?: number;
  status?: VisitStatus;
  branchId?: string;
  visitorId?: string;
  hostMemberId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export async function listVisits(params?: ListVisitsParams) {
  const data = await apiFetch<PaginatedResult<VisitWithRelations>>(
    "/api/v1/visits",
    {
      searchParams: params,
    },
  );

  return {
    ...data,
    items: detachVisits(data.items),
  };
}

export interface CreateVisitResponse {
  visit: VisitWithRelations;
}

export async function createVisit(payload: {
  visitorId: string;
  branchId: string;
  hostMemberId: string;
  purpose?: string;
  scheduledAt?: string;
}) {
  const data = await apiFetch<CreateVisitResponse>("/api/v1/visits", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  return {
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function registerVisit(payload: {
  visitorId?: string;
  forceCreateVisitor?: boolean;
  visitor?: {
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    company?: string;
    photoUrl?: string;
    notes?: string;
  };
  visit: {
    branchId: string;
    hostMemberId: string;
    purpose?: string;
    scheduledAt?: string;
  };
}) {
  const data = await apiFetch<RegisterVisitResponse>("/api/v1/visits", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  return {
    ...data,
    visitor: { ...data.visitor },
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function searchVisits(criteria: FindVisitByVisitorDetailsInput) {
  const data = await apiFetch<{ visits: VisitWithRelations[] }>(
    "/api/v1/visits/search",
    {
      method: "POST",
      body: JSON.stringify(criteria),
    },
  );

  return {
    visits: detachVisits(data.visits),
  };
}

export async function checkInWithQrToken(qrToken: string) {
  const data = await apiFetch<CheckInResult>("/api/v1/visits/check-in", {
    method: "POST",
    body: JSON.stringify({ qrToken }),
  });

  return {
    ...data,
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function checkOutWithQrToken(qrToken: string) {
  const data = await apiFetch<CheckOutResult>("/api/v1/visits/check-out", {
    method: "POST",
    body: JSON.stringify({ qrToken }),
  });

  return {
    ...data,
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function getVisit(visitId: string): Promise<VisitDetail> {
  const data = await apiFetch<{ visit: VisitDetail }>(
    `/api/v1/visits/${visitId}`,
  );

  if (!data?.visit) {
    throw new Error("Could not load visit details");
  }

  return detachVisitDetail(data.visit);
}

export async function checkInVisit(
  visitId: string,
  capture?: {
    photoUrl?: string | null;
    source?: "kiosk" | "reception" | "api";
    documents?: Array<{
      id: string;
      type?: string;
      imageUrl: string;
      label?: string;
      capturedAt?: string | Date;
    }>;
  },
) {
  const data = await apiFetch<CheckInResult>("/api/v1/visits/check-in", {
    method: "POST",
    body: JSON.stringify({
      visitId,
      ...(capture?.source ? { source: capture.source } : {}),
      ...(capture?.photoUrl ? { photoUrl: capture.photoUrl } : {}),
      ...(capture?.documents?.length ? { documents: capture.documents } : {}),
    }),
  });

  return {
    ...data,
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function checkOutVisit(visitId: string) {
  const data = await apiFetch<CheckOutResult>("/api/v1/visits/check-out", {
    method: "POST",
    body: JSON.stringify({ visitId }),
  });

  return {
    ...data,
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function cancelVisit(
  visitId: string,
  cancelReason = "Cancelled at reception",
) {
  const data = await apiFetch<{ visit: VisitWithRelations }>(
    `/api/v1/visits/${visitId}/cancel`,
    {
      method: "POST",
      body: JSON.stringify({ cancelReason }),
    },
  );

  return {
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function forceCheckInVisit(
  visitId: string,
  payload: { reason: string; note?: string },
) {
  const data = await apiFetch<{ visit: VisitWithRelations }>(
    `/api/v1/visits/${visitId}/force-check-in`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );

  return {
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function forceCheckOutVisit(
  visitId: string,
  payload: { reason: string; note?: string },
) {
  const data = await apiFetch<{ visit: VisitWithRelations }>(
    `/api/v1/visits/${visitId}/force-check-out`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );

  return {
    visit: detachVisitWithRelations(data.visit),
  };
}

export async function resolveVisitFromQr(qrToken: string) {
  const data = await apiFetch<ResolvedVisitQrResult>(
    "/api/v1/visits/qr/resolve",
    {
      method: "POST",
      body: JSON.stringify({ qrToken }),
    },
  );

  return {
    visit: detachVisitWithRelations(data.visit),
    qr: data.qr,
  };
}

export function generateVisitQR(visitId: string) {
  return apiFetch<VisitQRResult>(`/api/v1/visits/${visitId}/qr`, {
    method: "POST",
  });
}

export function getVisitBadge(visitId: string) {
  return apiFetch<ThermalBadgeData>(`/api/v1/visits/${visitId}/badge`);
}

export type VisitRegisterCategory = "all" | "onsite" | "expected" | "upcoming" | "completed" | "expired";

export interface VisitRegisterRow {
  id: string;
  visitorId: string;
  firstName: string;
  lastName: string;
  photoUrl: string | null;
  visitor: string;
  reference: string;
  company: string;
  window: string;
  location: string;
  status: string;
  checkedIn: string;
  checkedOut: string;
}

export interface VisitRegisterResult {
  items: VisitRegisterRow[];
  pagination: { total: number; limit: number; offset: number; hasMore: boolean };
  counts: Record<VisitRegisterCategory, number>;
}

export interface ListVisitRegisterParams {
  category?: VisitRegisterCategory;
  limit?: number;
  offset?: number;
  q?: string;
  company?: string;
  location?: string;
  status?: VisitStatus;
  dateFrom?: string;
  dateTo?: string;
}

export function listVisitRegister(params?: ListVisitRegisterParams) {
  return apiFetch<VisitRegisterResult>("/api/v1/visits/register", { searchParams: params });
}

export async function downloadVisitRegister(params?: ListVisitRegisterParams) {
  const url = new URL("/api/v1/visits/register/export", window.location.origin);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) {
    throw new ApiError("EXPORT_FAILED", "Could not export visits.", response.status);
  }
  const blob = await response.blob();
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = "rack-centre-visits.csv";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export interface RackCentreVisitDetail {
  visit: {
    id: string;
    status: string;
    statusLabel: string;
    purpose: string | null;
    window: string;
    location: string;
    checkedIn: string;
    checkedOut: string;
    canCheckIn: boolean;
    canCheckOut: boolean;
    qrAvailable: boolean;
  };
  visitor: {
    id: string;
    firstName: string;
    lastName: string;
    company: string | null;
    photoUrl: string | null;
    capturedPhotoUrl: string | null;
  };
  request: { id: string; reference: string };
  host: string | null;
  areas: string[];
  card: string;
  accessCard: { number: string; status: string; validity: string | null } | null;
  fingerprint: string;
  biostarAccess: {
    label: string;
    tone: string;
    biostarUserId: string | null;
    cardNumber: string | null;
  } | null;
  document: string;
  qr: {
    status: "not_issued" | "active" | "expired" | "revoked";
    expiresLabel: string | null;
    payload: string | null;
  };
  barcode: string | null;
  steps: Array<{ label: string; detail: string; state: "complete" | "pending" | "warning" | "danger" | "current" }>;
  timeline: Array<{ id: string; label: string; actor: string; at: string; atLabel: string; outcome: string }>;
}

export function getRackCentreVisitDetail(visitId: string) {
  return apiFetch<RackCentreVisitDetail>(`/api/v1/visits/${visitId}/presentation`);
}

export function getVisitBadgeA4(visitId: string) {
  return apiFetch<A4BadgeLayout>(`/api/v1/visits/${visitId}/badge`, {
    searchParams: { format: "a4" },
  });
}
