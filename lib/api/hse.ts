import { apiFetch } from "@/lib/api/client";

export interface HseRecord {
  id: string;
  visitorId: string;
  visitorName: string;
  company: string | null;
  visitId: string | null;
  requestReference: string | null;
  status: "Not started" | "In progress" | "Completed" | "Expired";
  courseVersion: string;
  title: string;
  completedAt: string | null;
  validUntil: string | null;
  completedBy: string | null;
  source: string;
}

export interface HseList {
  requirement: {
    title: string;
    courseVersion: string;
    validityDays: number;
  };
  counts: {
    pending: number;
    completed: number;
    expired: number;
    expiringSoon: number;
    active: number;
  };
  items: HseRecord[];
}

export function listHse(params?: {
  visitor?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  visitorId?: string;
}) {
  return apiFetch<HseList>("/api/v1/hse", { searchParams: params });
}
