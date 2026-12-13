import { apiFetch } from "@/lib/api/client";

export interface ReceptionQueueCard {
  visitId: string;
  visitorId: string;
  requestId: string | null;
  name: string;
  company: string;
  reference: string;
  photoUrl: string | null;
  location: string;
  destination: string;
  accessWindow: string;
  arrivalLabel: string;
  arrivalTone: string;
  identityLabel: string;
  identityTone: string;
  hseLabel: string;
  hseTone: string;
  fingerprintLabel: string;
  fingerprintTone: string;
  fingerprintCaptureLabel: string | null;
  fingerprintCaptureTone: string;
  biostarSyncLabel: string | null;
  biostarSyncTone: string;
  biostarUserId: string | null;
  fingerprintEnrollmentLabel: string;
  fingerprintEnrollmentTone: string;
  biostarAccessLabel: string | null;
  biostarAccessTone: string;
  confirmAllowed: boolean;
  confirmReason: string | null;
  canCheckOut: boolean;
}

export interface ReceptionQueueResult {
  metrics: {
    expected: number;
    arrived: number;
    arrivedDetail: string;
    awaiting: number;
    onsite: number;
    onsiteDetail: string;
  };
  systemsOperational: boolean;
  systemsLabel: string;
  systemsTone: string;
  systems: Array<{
    key: string;
    name: string;
    status: string;
    tone: string;
    sync: string;
  }>;
  counts: { awaiting: number; expected: number; onsite: number };
  locations: string[];
  items: ReceptionQueueCard[];
  pagination: { total: number; limit: number; offset: number; hasMore: boolean };
}

export interface ListReceptionQueueParams {
  view?: "awaiting" | "expected" | "onsite";
  limit?: number;
  offset?: number;
  q?: string;
  identity?: string;
  hse?: string;
  fingerprint?: string;
  arrival?: string;
  location?: string;
  arrivalDate?: string;
}

export function listReceptionQueue(params?: ListReceptionQueueParams) {
  return apiFetch<ReceptionQueueResult>("/api/v1/reception/queue", { searchParams: params });
}
