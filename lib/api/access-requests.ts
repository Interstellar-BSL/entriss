import { apiFetch } from "@/lib/api/client";
import type {
  AccessRequestDetail,
  AccessRequestSummary,
} from "@/lib/services/access-request.service";

export type { AccessRequestDetail, AccessRequestSummary };

export function listAccessRequests() {
  return apiFetch<{ items: AccessRequestSummary[] }>("/api/v1/access-requests");
}

export function getAccessRequest(requestId: string) {
  return apiFetch<{ accessRequest: AccessRequestDetail }>(
    `/api/v1/access-requests/${requestId}`,
  );
}
