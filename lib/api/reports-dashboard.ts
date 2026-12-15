import { apiFetch } from "@/lib/api/client";
import type { ActivityTrendPoint } from "@/lib/rack-centre/activity-trend";

export type ReportsDashboard = {
  generatedAt: string;
  timeZone: string;
  filters: {
    dateFrom: string;
    dateTo: string;
    branchId: string | null;
  };
  kpis: {
    totalVisitorEvents: number;
    totalVisitorEventsDetail: string;
    checkInRatePercent: number | null;
    checkInRateLabel: string;
    checkInRateDetail: string;
    checkInDenominator: string;
    averageVisitDurationMs: number | null;
    averageVisitDurationLabel: string;
    averageVisitDurationDetail: string;
  };
  companyKpis: {
    totalCompanyVisits: number;
    uniqueCompanies: number;
    mostActiveCompany: string;
    mostActiveCompanyVisits: number;
  };
  movementKpis: {
    totalCheckIns: number;
    totalCheckOuts: number;
    currentlyOnsite: number;
  };
  returningKpis: {
    returningVisitors: number;
    repeatVisits: number;
    returnRatePercent: number | null;
    returnRateLabel: string;
    checkedInVisitors: number;
  };
  activityTrend: ActivityTrendPoint[];
  companies: Array<{ name: string; visits: number; percent: number }>;
  movements: Array<{
    id: string;
    type: "Check-in" | "Check-out";
    at: string;
    atLabel: string;
    visitorName: string;
    company: string;
    site: string;
    reference: string;
  }>;
  returning: {
    count: number;
    items: Array<{
      visitorId: string;
      visitorName: string;
      company: string;
      visitCount: number;
      lastCheckIn: string | null;
      lastCheckInLabel: string;
      lastReference: string;
    }>;
  };
};

export function getReportsDashboard(params?: {
  dateFrom?: string;
  dateTo?: string;
  branchId?: string;
}) {
  return apiFetch<ReportsDashboard>("/api/v1/rack-centre/reports/overview", {
    searchParams: params,
  });
}
