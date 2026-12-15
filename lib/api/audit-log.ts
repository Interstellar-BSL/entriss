import { apiFetch } from "@/lib/api/client";
import type { AuditCategory, AuditFact, AuditLink, AuditTone } from "@/lib/rack-centre/audit-log";

export interface AuditLogEntryView {
  id: string;
  occurredAt: string;
  event: string;
  eventLabel: string;
  category: AuditCategory;
  categoryLabel: string;
  moduleLabel: string;
  visitorName: string | null;
  requestReference: string | null;
  actorName: string;
  details: string;
  status: string;
  tone: AuditTone;
  outcomeLabel: string;
  outcomeTone: "success" | "warning" | "danger" | "neutral";
  facts: AuditFact[];
  links: AuditLink[];
}

export interface AuditLogPageView {
  items: AuditLogEntryView[];
  total: number;
  page: number;
  pageSize: number;
  truncated: boolean;
  summary: {
    audit: number;
    visitor: number;
    hse: number;
    identity: number;
  };
  events: Array<{ code: string; label: string }>;
  statuses: string[];
  modules: string[];
}

export interface AuditActivityView {
  from: string;
  to: string;
  total: number;
  events: Array<{ event: string; label: string; count: number }>;
  categories: Array<{ category: AuditCategory; label: string; count: number }>;
  trend: Array<{ date: string; count: number }>;
}

export interface AuditLogQuery {
  dateFrom?: string;
  dateTo?: string;
  event?: string;
  visitor?: string;
  request?: string;
  actor?: string;
  status?: string;
  module?: string;
  q?: string;
  page?: number;
}

export function listAuditLog(query: AuditLogQuery) {
  return apiFetch<AuditLogPageView>("/api/v1/audit-log", { searchParams: query });
}

export function getAuditActivity(query: { dateFrom?: string; dateTo?: string }) {
  return apiFetch<AuditActivityView>("/api/v1/audit-log/activity", { searchParams: query });
}
