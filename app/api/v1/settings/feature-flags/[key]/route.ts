import { CUSTOMER_FEATURE_FLAG_DEFINITIONS, FEATURE_FLAGS } from "@/lib/settings/feature-flags";
import { withTenantParams } from "@/lib/api/with-tenant";
import { success } from "@/lib/api/response";
import { ServiceError } from "@/lib/services/errors";
import {
  getFeatureFlag,
  setFeatureFlag,
} from "@/lib/services/settings.service";
import { setFeatureFlagSchema } from "@/lib/validations/settings";
import type { FeatureFlagKey } from "@/lib/settings/feature-flags";

const FLAG_KEYS = new Set<string>(CUSTOMER_FEATURE_FLAG_DEFINITIONS.map((flag) => flag.key));

function assertCustomerFlag(key: string) {
  if (key === FEATURE_FLAGS.RACK_CENTRE_POC || !FLAG_KEYS.has(key)) {
    throw new ServiceError("FEATURE_FLAG_UNKNOWN", "Unknown feature flag");
  }
}

export const GET = withTenantParams<{ key: string }>(
  async (_request, ctx, { key }) => {
    assertCustomerFlag(key);

    const result = await getFeatureFlag(ctx, key as FeatureFlagKey);
    return success(result);
  },
);

export const PUT = withTenantParams<{ key: string }>(
  async (request, ctx, { key }) => {
    assertCustomerFlag(key);
    const body = await request.json();
    const input = setFeatureFlagSchema.parse({ ...body, key });
    const flag = await setFeatureFlag(
      ctx,
      input.key,
      input.value,
      input.description,
    );
    return success({ flag });
  },
);
