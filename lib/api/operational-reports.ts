import { apiFetch } from "@/lib/api/client";

export type PeopleOnSiteReport = {
  generatedAt: string;
  timeZone: string;
  total: number;
  truncated: boolean;
  kpis: {
    currentlyOnsite: number;
    checkedInToday: number;
    averageOnsiteDurationLabel: string;
    averageOnsiteDurationDetail: string;
  };
  charts: {
    byHour: Array<{ hour: number; label: string; count: number }>;
    byCompany: Array<{ name: string; count: number; percent: number }>;
  };
  items: Array<{
    visitId: string;
    visitorName: string;
    company: string;
    host: string;
    approvedSite: string;
    checkedInAt: string;
    checkedInLabel: string;
    onsiteDuration: string;
    reference: string;
    visitStatus: string;
  }>;
};

export type PreCheckCompletionReport = {
  generatedAt: string;
  dateFrom: string | null;
  dateTo: string | null;
  denominatorDefinition: string;
  eligibleInvited: number;
  completedPreCheckIns: number;
  incomplete: number;
  completionRatePercent: number | null;
  completionRateLabel: string;
};

export type CheckInTimeReport = {
  generatedAt: string;
  emptyMessage: string | null;
  overall: {
    count: number;
    averageMs: number | null;
    medianMs: number | null;
    minMs: number | null;
    maxMs: number | null;
  };
  segments: Record<
    "pre_registered" | "assisted" | "returning",
    {
      count: number;
      averageMs: number | null;
      medianMs: number | null;
      minMs: number | null;
      maxMs: number | null;
    }
  >;
  labels: Record<string, string>;
};

export function getPeopleOnSiteReport(params?: { q?: string }) {
  return apiFetch<PeopleOnSiteReport>("/api/v1/rack-centre/reports/people-on-site", {
    searchParams: params,
  });
}

export function getPreCheckCompletionReport(params?: {
  dateFrom?: string;
  dateTo?: string;
}) {
  return apiFetch<PreCheckCompletionReport>(
    "/api/v1/rack-centre/reports/precheck-completion",
    { searchParams: params },
  );
}

export function getCheckInTimeReport() {
  return apiFetch<CheckInTimeReport>("/api/v1/rack-centre/reports/check-in-time");
}

export async function recordKioskTiming(input: {
  visitId: string;
  durationMs: number;
  stage?: string;
  preCheckInCompleted?: boolean;
  returning?: boolean;
  sessionId?: string | null;
}) {
  return apiFetch<{ recorded: boolean; duplicate?: boolean; eventId?: string }>(
    "/api/v1/rack-centre/kiosk-timing",
    { method: "POST", body: JSON.stringify(input) },
  );
}
