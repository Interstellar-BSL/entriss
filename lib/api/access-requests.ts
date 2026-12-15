import { ApiError, apiFetch, type PaginatedResult } from "@/lib/api/client";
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

export async function downloadAccessRequests(params?: ListAccessRequestsParams) {
  const url = new URL("/api/v1/access-requests/export", window.location.origin);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, { credentials: "include" });
  if (!response.ok) {
    throw new ApiError("EXPORT_FAILED", "Could not export access requests.", response.status);
  }
  const blob = await response.blob();
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = "rack-centre-access-requests.csv";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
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

export function resendPreCheckInInvitation(
  requestId: string,
  requestVisitorId: string,
  options?: { acknowledgeReplacement?: boolean },
) {
  return apiFetch<{ expiresAt: string; email: InvitationEmailReceipt }>(
    `/api/v1/access-requests/${requestId}/pre-check-in`,
    {
      method: "POST",
      body: JSON.stringify({
        requestVisitorId,
        intent: "resend",
        acknowledgeReplacement: options?.acknowledgeReplacement === true,
      }),
    },
  );
}

export function sendNewPreCheckInInvitation(requestId: string, requestVisitorId: string) {
  return apiFetch<{ expiresAt: string; email: InvitationEmailReceipt }>(
    `/api/v1/access-requests/${requestId}/pre-check-in`,
    {
      method: "POST",
      body: JSON.stringify({ requestVisitorId, intent: "send-new" }),
    },
  );
}

export function saveRequestVisitorEmail(requestId: string, requestVisitorId: string, email: string) {
  return apiFetch<{ email: string; unchanged: boolean }>(
    `/api/v1/access-requests/${requestId}/visitors/${requestVisitorId}/contact`,
    {
      method: "POST",
      body: JSON.stringify({ email }),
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
    operatorConfirmed: boolean;
    identityResolution?: "reuse_confirmed" | "create_separate";
    authorizeLiveOdooSync?: boolean;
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
      odooSync: {
        status: string;
        mode: string | null;
        odooVisitorId: string | null;
        errorSummary: string | null;
        invitationDeferred: boolean;
      };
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
