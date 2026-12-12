import { apiFetch, type PaginatedResult } from "@/lib/api/client";
import type {
  AccessRequestDetail,
  AccessRequestSummary,
} from "@/lib/services/access-request.service";

export type { AccessRequestDetail, AccessRequestSummary, PaginatedResult };

export type ListAccessRequestsParams = {
  limit?: number;
  offset?: number;
  reference?: string;
  organization?: string;
  dateFrom?: string;
  dateTo?: string;
  q?: string;
  eligible?: "open";
  phase?: "active" | "upcoming" | "expired";
  location?: string;
};

export function listAccessRequests(params?: ListAccessRequestsParams) {
  return apiFetch<PaginatedResult<AccessRequestSummary>>("/api/v1/access-requests", {
    searchParams: params,
  });
}

export function getAccessRequest(requestId: string) {
  return apiFetch<{ accessRequest: AccessRequestDetail }>(
    `/api/v1/access-requests/${requestId}`,
  );
}

export type InvitationEmailReceipt = {
  status: "pending" | "sent" | "delivered" | "failed";
  sentAt: string | null;
  error: string | null;
};

export function issuePreCheckInLink(requestId: string, requestVisitorId: string) {
  return apiFetch<{ expiresAt: string; email: InvitationEmailReceipt }>(
    `/api/v1/access-requests/${requestId}/pre-check-in`,
    {
      method: "POST",
      body: JSON.stringify({ requestVisitorId }),
    },
  );
}

export function resendPreCheckInInvitation(requestId: string, requestVisitorId: string) {
  return apiFetch<{ expiresAt: string; email: InvitationEmailReceipt }>(
    `/api/v1/access-requests/${requestId}/pre-check-in`,
    {
      method: "POST",
      body: JSON.stringify({ requestVisitorId, intent: "resend" }),
    },
  );
}

export function addAccessRequestVisitor(
  requestId: string,
  input: {
    fullName: string;
    company?: string;
    email: string;
    phone: string;
    designation?: string;
    reason: string;
  },
) {
  return apiFetch<{
    visitor: {
      visitorId: string;
      requestVisitorId: string;
      visitId: string;
      reusedProfile: boolean;
      fullName: string;
      reference: string;
      originalVisitorCount: number;
      visitorCount: number;
      invitation: {
        expiresAt: string;
        emailStatus: InvitationEmailReceipt["status"];
        sentAt: string | null;
        error: string | null;
      } | null;
    };
  }>(`/api/v1/access-requests/${requestId}/visitors`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function revokePreCheckInLink(requestId: string, requestVisitorId: string) {
  return apiFetch<{ revoked: boolean }>(
    `/api/v1/access-requests/${requestId}/pre-check-in`,
    {
      method: "POST",
      body: JSON.stringify({ requestVisitorId, intent: "revoke" }),
    },
  );
}
