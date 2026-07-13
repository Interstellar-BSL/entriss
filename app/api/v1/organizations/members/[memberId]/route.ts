import { withTenantParams } from "@/lib/api/with-tenant";
import { success, handleApiError } from "@/lib/api/response";
import {
  removeOrganizationMember,
  updateOrganizationMember,
} from "@/lib/services/member.service";
import { updateOrganizationMemberSchema } from "@/lib/validations/member";

export const PATCH = withTenantParams<{ memberId: string }>(
  async (request, ctx, params) => {
    try {
      const body = await request.json();
      const input = updateOrganizationMemberSchema.parse(body);
      const result = await updateOrganizationMember(ctx, params.memberId, input);
      return success(result);
    } catch (err) {
      return handleApiError(err);
    }
  },
);

export const DELETE = withTenantParams<{ memberId: string }>(
  async (_request, ctx, params) => {
    try {
      const result = await removeOrganizationMember(ctx, params.memberId);
      return success(result);
    } catch (err) {
      return handleApiError(err);
    }
  },
);
