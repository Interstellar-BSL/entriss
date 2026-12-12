import { success } from "@/lib/api/response";
import { withTenantParams } from "@/lib/api/with-tenant";
import {
  getRackCentreVisitorProfile,
  updateRackCentreVisitorProfile,
  visitorProfileUpdateSchema,
} from "@/lib/rack-centre/visitor-profile.service";

export const GET = withTenantParams<{ id: string }>(async (_request, ctx, { id }) => {
  return success(await getRackCentreVisitorProfile(ctx, id));
});

export const PATCH = withTenantParams<{ id: string }>(async (request, ctx, { id }) => {
  const input = visitorProfileUpdateSchema.parse(await request.json());
  return success(await updateRackCentreVisitorProfile(ctx, id, input));
});
