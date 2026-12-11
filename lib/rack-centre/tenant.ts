export const RACK_CENTRE_ORGANIZATION_SLUG = "rack-centre";

const RACK_CENTRE_SETTING_KEYS = [
  "earlyArrivalGraceMinutes",
  "lateArrivalGraceMinutes",
  "hseRequired",
  "odooOutboundMode",
  "identityVerificationRequired",
  "rackCentreFallbackBranchId",
  "rackCentreFallbackHostMemberId",
] as const;

const RACK_CENTRE_CHECK_IN_KEYS = [
  "earlyArrivalGraceMinutes",
  "lateArrivalGraceMinutes",
  "hseRequired",
  "identityVerificationRequired",
  "fallbackBranchId",
  "fallbackHostMemberId",
] as const;

export function isRackCentreSlug(slug: string | null | undefined) {
  return slug === RACK_CENTRE_ORGANIZATION_SLUG;
}

export function rackCentreSettingsRequested(checkIn: {
  earlyArrivalGraceMinutes?: number;
  lateArrivalGraceMinutes?: number;
  hseRequired?: boolean;
  identityVerificationRequired?: boolean;
  fallbackBranchId?: string | null;
  fallbackHostMemberId?: string | null;
} | undefined) {
  if (!checkIn) {
    return false;
  }
  return (
    checkIn.earlyArrivalGraceMinutes !== undefined ||
    checkIn.lateArrivalGraceMinutes !== undefined ||
    checkIn.hseRequired !== undefined ||
    checkIn.identityVerificationRequired !== undefined ||
    checkIn.fallbackBranchId !== undefined ||
    checkIn.fallbackHostMemberId !== undefined
  );
}

/** Drop the Rack Centre flag and, outside that organization, the Rack Centre settings. */
export function presentOrganizationSettings<T extends {
  settings: object;
  config: {
    features: Record<string, unknown>;
    checkIn: object;
  };
}>(payload: T, rackCentre: boolean): T {
  const features = { ...payload.config.features };
  delete features.RACK_CENTRE_POC;
  if (rackCentre) {
    return {
      ...payload,
      config: { ...payload.config, features },
    };
  }

  const settings = { ...payload.settings } as Record<string, unknown>;
  for (const key of RACK_CENTRE_SETTING_KEYS) {
    delete settings[key];
  }
  const checkIn = { ...payload.config.checkIn } as Record<string, unknown>;
  for (const key of RACK_CENTRE_CHECK_IN_KEYS) {
    delete checkIn[key];
  }
  return {
    ...payload,
    settings: settings as T["settings"],
    config: {
      ...payload.config,
      features,
      checkIn: checkIn as T["config"]["checkIn"],
    },
  };
}
