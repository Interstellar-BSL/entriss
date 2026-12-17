import { formatDisplayDateTime } from "@/lib/datetime/display";

/**
 * A stored BioStar "Connected" row is shown as Connected only inside this window.
 * Older health or sync successes stay Configured until someone runs Test connection.
 */
export const BIOSTAR_HEALTH_DISPLAY_FRESH_MS = 60 * 60 * 1000;

export type IntegrationReadiness =
  | "connected"
  | "configured"
  | "simulated"
  | "disconnected"
  | "not_configured"
  | "unavailable";

export type IntegrationKey = "odoo" | "prembly" | "biostar" | "hid" | "kantech" | "email";

export const INTEGRATION_ROUTES: Record<IntegrationKey, string> = {
  odoo: "/integrations/odoo",
  prembly: "/integrations/prembly",
  biostar: "/integrations/biostar",
  hid: "/integrations/hid",
  kantech: "/integrations/kantech",
  email: "/integrations/email",
};

export function isIntegrationKey(value: string): value is IntegrationKey {
  return Object.prototype.hasOwnProperty.call(INTEGRATION_ROUTES, value);
}

export type IntegrationDetailLine = {
  label: string;
  value: string;
};

export type IntegrationMenuItem = {
  id: "open" | "refresh";
  label: string;
};

export type IntegrationCardModel = {
  key: IntegrationKey;
  name: string;
  initials: string;
  readiness: IntegrationReadiness;
  badge: string;
  lastActivity: string;
  successful: number;
  failed: number;
  pending: number;
  footnote: string | null;
  details: IntegrationDetailLine[];
  menu: IntegrationMenuItem[];
};

export type OdooSyncBanner = {
  title: string;
  body: string;
  badge: string;
  readiness: IntegrationReadiness;
};

export type IntegrationsBoardModel = {
  banner: OdooSyncBanner;
  cards: IntegrationCardModel[];
};

export type OdooBoardFacts = {
  inboundConfigured: boolean;
  writeConfigured: boolean;
  mode: "LIVE" | "SIMULATED";
  connectivity: "ONLINE" | "UNAVAILABLE" | "UNKNOWN";
  connectivityLabel: string;
  inboundSucceeded: number;
  inboundFailed: number;
  inboundAbandoned: number;
  inboundPartial: number;
  inboundRunning: number;
  outboundSucceeded: number;
  outboundFailed: number;
  outboundPending: number;
  outboundLiveSucceeded: number;
  outboundSimulatedSucceeded: number;
  lastInboundAt: string | null;
  lastOutboundAt: string | null;
  lastProbeAt: string | null;
};

export type PremblyBoardFacts = {
  configured: boolean;
  host: string;
  verified: number;
  failed: number;
  pending: number;
  manualReview: number;
  notStarted: number;
  lastCheckedAt: string | null;
  loadError: string | null;
};

export type BioStarBoardFacts = {
  configured: boolean;
  mode: "off" | "simulated" | "live";
  storedStatus: "CONNECTED" | "DEGRADED" | "DISCONNECTED" | "UNKNOWN" | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  baseUrl: string | null;
  successfulSyncs: number;
  failedSyncs: number;
  pendingSyncs: number;
  revokedSyncs: number;
  lastSyncAt: string | null;
  syncNote: string | null;
  nowMs: number;
  loadError: string | null;
};

export type HidBoardFacts = {
  fingerprintEnabled: boolean;
  provider: string;
  model: string | null;
  captured: number;
  captureFailed: number;
  enrolledReferences: number;
  lastCaptureAt: string | null;
  loadError: string | null;
};

export type EmailBoardFacts = {
  graphConfigured: boolean;
  smtpConfigured: boolean;
  graphSender: string | null;
  smtpHost: string | null;
  sent: number;
  failed: number;
  pending: number;
  other: number;
  lastActivityAt: string | null;
  lastStatus: string | null;
  loadError: string | null;
};

const OPEN_AND_REFRESH: IntegrationMenuItem[] = [
  { id: "open", label: "Open details" },
  { id: "refresh", label: "Refresh status" },
];

export function readinessLabel(readiness: IntegrationReadiness): string {
  switch (readiness) {
    case "connected":
      return "Connected";
    case "configured":
      return "Configured";
    case "simulated":
      return "Simulated";
    case "disconnected":
      return "Disconnected";
    case "not_configured":
      return "Not configured";
    case "unavailable":
      return "Unavailable";
    default: {
      const unreachable: never = readiness;
      return unreachable;
    }
  }
}

export function readinessTone(readiness: IntegrationReadiness): string {
  switch (readiness) {
    case "connected":
      return "success";
    case "configured":
      return "info";
    case "simulated":
      return "warning";
    case "disconnected":
    case "unavailable":
      return "danger";
    case "not_configured":
      return "";
    default: {
      const unreachable: never = readiness;
      return unreachable;
    }
  }
}

function activityLabel(iso: string | null): string {
  return formatDisplayDateTime(iso) ?? "No activity";
}

function latestIso(values: Array<string | null>): string | null {
  let best: number | null = null;
  let iso: string | null = null;
  for (const value of values) {
    if (!value) {
      continue;
    }
    const time = Date.parse(value);
    if (!Number.isFinite(time)) {
      continue;
    }
    if (best === null || time > best) {
      best = time;
      iso = value;
    }
  }
  return iso;
}

export function odooReadiness(
  facts: Pick<OdooBoardFacts, "inboundConfigured" | "writeConfigured" | "mode" | "connectivity">,
): IntegrationReadiness {
  if (!facts.inboundConfigured && !facts.writeConfigured) {
    return "not_configured";
  }
  if (facts.connectivity === "UNAVAILABLE") {
    return "disconnected";
  }
  if (facts.mode === "SIMULATED") {
    return "simulated";
  }
  if (facts.mode === "LIVE" && facts.writeConfigured && facts.connectivity === "ONLINE") {
    return "connected";
  }
  return "configured";
}

export function presentOdooBanner(facts: OdooBoardFacts): OdooSyncBanner {
  const readiness = odooReadiness(facts);
  const inbound = facts.inboundConfigured
    ? "Inbound synchronization is configured against the Odoo read API."
    : "Inbound synchronization is not configured.";
  const outbound =
    facts.mode === "LIVE"
      ? facts.writeConfigured
        ? "Outbound mode is Live. New events are delivered to Odoo."
        : "Outbound mode is Live, but the write token is not configured, so live writes cannot be sent."
      : "Outbound mode is Simulated. New events stay in Entriss and are not sent to Odoo.";
  const link =
    facts.connectivity === "ONLINE"
      ? "The last stored connectivity check reported Odoo as reachable."
      : facts.connectivity === "UNAVAILABLE"
        ? "The last stored connectivity check reported Odoo as unavailable."
        : "Connectivity has not been verified. This page does not probe Odoo on load.";

  return {
    title: "Odoo synchronization mode",
    body: `${inbound} ${outbound} ${link}`,
    badge: readinessLabel(readiness),
    readiness,
  };
}

export function presentOdooCard(facts: OdooBoardFacts): IntegrationCardModel {
  const readiness = odooReadiness(facts);
  const footnote = [
    "Counts combine inbound sync runs and outbound events.",
    facts.outboundSimulatedSucceeded > 0
      ? `${facts.outboundSimulatedSucceeded} successful outbound events are simulated and are not live acknowledgements.`
      : null,
    facts.inboundPartial > 0
      ? `${facts.inboundPartial} partial inbound runs are excluded from Successful.`
      : null,
  ]
    .filter(Boolean)
    .join(" ");

  return {
    key: "odoo",
    name: "Odoo",
    initials: "OD",
    readiness,
    badge: readinessLabel(readiness),
    lastActivity: activityLabel(
      latestIso([facts.lastInboundAt, facts.lastOutboundAt, facts.lastProbeAt]),
    ),
    successful: facts.inboundSucceeded + facts.outboundSucceeded,
    failed: facts.inboundFailed + facts.inboundAbandoned + facts.outboundFailed,
    pending: facts.inboundRunning + facts.outboundPending,
    footnote,
    details: [
      {
        label: "Inbound API",
        value: facts.inboundConfigured ? "Configured" : "Not configured",
      },
      {
        label: "Outbound mode",
        value: facts.mode === "LIVE" ? "Live" : "Simulated",
      },
      {
        label: "Write token",
        value: facts.writeConfigured ? "Configured" : "Not configured",
      },
      { label: "Connectivity", value: facts.connectivityLabel },
      { label: "Last inbound", value: activityLabel(facts.lastInboundAt) },
      { label: "Last outbound", value: activityLabel(facts.lastOutboundAt) },
      { label: "Last probe", value: activityLabel(facts.lastProbeAt) },
      {
        label: "Live outbound successes",
        value: String(facts.outboundLiveSucceeded),
      },
      {
        label: "Simulated outbound successes",
        value: String(facts.outboundSimulatedSucceeded),
      },
      { label: "Partial inbound runs", value: String(facts.inboundPartial) },
    ],
    menu: OPEN_AND_REFRESH,
  };
}

export function presentPremblyCard(facts: PremblyBoardFacts): IntegrationCardModel {
  if (facts.loadError) {
    return unavailableCard("prembly", "Prembly", "PR", facts.loadError);
  }
  const readiness: IntegrationReadiness = facts.configured ? "configured" : "not_configured";
  return {
    key: "prembly",
    name: "Prembly",
    initials: "PR",
    readiness,
    badge: readinessLabel(readiness),
    lastActivity: activityLabel(facts.lastCheckedAt),
    successful: facts.verified,
    failed: facts.failed,
    pending: facts.pending + facts.manualReview,
    footnote: facts.configured
      ? "Counts are stored verification outcomes. The server API key is stored, and that is not treated as a live connection. Identity numbers are not shown."
      : "No server API key is configured. Identity numbers are not shown.",
    details: [
      { label: "API key", value: facts.configured ? "Configured" : "Not configured" },
      { label: "Endpoint host", value: facts.host },
      { label: "Verified", value: String(facts.verified) },
      { label: "Failed", value: String(facts.failed) },
      { label: "Pending", value: String(facts.pending) },
      { label: "Manual review", value: String(facts.manualReview) },
      { label: "Not started", value: String(facts.notStarted) },
      {
        label: "Identity numbers",
        value: "Not stored on this screen and not included in these counts.",
      },
    ],
    menu: OPEN_AND_REFRESH,
  };
}

export function bioStarHealthIsFresh(lastSuccessAt: string | null, nowMs: number): boolean {
  if (!lastSuccessAt) {
    return false;
  }
  const time = Date.parse(lastSuccessAt);
  if (!Number.isFinite(time)) {
    return false;
  }
  return nowMs - time <= BIOSTAR_HEALTH_DISPLAY_FRESH_MS;
}

export function bioStarReadiness(input: {
  configured: boolean;
  mode: string;
  storedStatus: string | null;
  lastSuccessAt: string | null;
  nowMs: number;
}): { readiness: IntegrationReadiness; stale: boolean } {
  if (!input.configured || input.mode === "off") {
    return { readiness: "not_configured", stale: false };
  }
  if (input.mode === "simulated") {
    return { readiness: "simulated", stale: false };
  }
  const fresh = bioStarHealthIsFresh(input.lastSuccessAt, input.nowMs);
  if (input.storedStatus === "DISCONNECTED" || input.storedStatus === "DEGRADED") {
    return { readiness: "disconnected", stale: false };
  }
  if (input.storedStatus === "CONNECTED" && fresh && input.mode === "live") {
    return { readiness: "connected", stale: false };
  }
  return {
    readiness: "configured",
    stale: input.storedStatus === "CONNECTED" && !fresh,
  };
}

export function presentBioStarCard(facts: BioStarBoardFacts): IntegrationCardModel {
  if (facts.loadError) {
    return unavailableCard("biostar", "BioStar 2", "BI", facts.loadError);
  }
  const health = bioStarReadiness(facts);
  const footnote = health.stale
    ? "Successful, failed, and pending are stored visitor sync records. The health check is older than 1 hour, so Connected is not shown. This page does not probe BioStar on load."
    : "Successful, failed, and pending are stored visitor sync records. Connection state is the last stored check. This page does not probe BioStar on load.";

  return {
    key: "biostar",
    name: "BioStar 2",
    initials: "BI",
    readiness: health.readiness,
    badge: readinessLabel(health.readiness),
    lastActivity: activityLabel(latestIso([facts.lastSuccessAt, facts.lastSyncAt])),
    successful: facts.successfulSyncs,
    failed: facts.failedSyncs,
    pending: facts.pendingSyncs,
    footnote,
    details: [
      { label: "Mode", value: facts.mode },
      { label: "Base URL", value: facts.baseUrl ?? "Not configured" },
      {
        label: "Stored connection",
        value: facts.storedStatus ?? "No stored check",
      },
      { label: "Last successful API call", value: activityLabel(facts.lastSuccessAt) },
      { label: "Last error", value: facts.lastError?.trim() || "None" },
      { label: "Visitor sync succeeded", value: String(facts.successfulSyncs) },
      { label: "Visitor sync failed", value: String(facts.failedSyncs) },
      { label: "Visitor sync pending", value: String(facts.pendingSyncs) },
      { label: "Visitor access revoked", value: String(facts.revokedSyncs) },
      ...(facts.syncNote ? [{ label: "Visitor sync", value: facts.syncNote }] : []),
    ],
    menu: OPEN_AND_REFRESH,
  };
}

export function presentHidCard(facts: HidBoardFacts): IntegrationCardModel {
  if (facts.loadError) {
    return unavailableCard("hid", "HID Manager", "HI", facts.loadError);
  }
  const readiness: IntegrationReadiness = facts.fingerprintEnabled ? "configured" : "not_configured";
  return {
    key: "hid",
    name: "HID Manager",
    initials: "HI",
    readiness,
    badge: readinessLabel(readiness),
    lastActivity: activityLabel(facts.lastCaptureAt),
    successful: facts.captured,
    failed: facts.captureFailed,
    pending: 0,
    footnote:
      "The workstation is not probed on load. Successful means a stored DigitalPersona capture, not enrollment or matching.",
    details: [
      {
        label: "HID Authentication Device Client",
        value: "Not checked on this page. Open the fingerprint lab on this PC to talk to DpHost / DPAgent.",
      },
      {
        label: "DigitalPersona fingerprint capture",
        value: facts.fingerprintEnabled
          ? `${facts.provider}${facts.model ? ` · ${facts.model}` : ""}. ${facts.captured} captured, ${facts.captureFailed} failed. Samples are not stored.`
          : "Fingerprint capture is disabled for this workspace.",
      },
      {
        label: "HID Biometric Manager",
        value:
          facts.enrolledReferences > 0
            ? `${facts.enrolledReferences} enrollment reference(s) are stored. That is not an HID Biometric Manager match, and matching is not claimed.`
            : "Not configured. No enrollment or matching evidence is recorded for HID Biometric Manager.",
      },
    ],
    menu: [
      { id: "open", label: "Open fingerprint lab" },
      { id: "refresh", label: "Refresh status" },
    ],
  };
}

export type KantechBoardFacts = {
  provisioned: number;
  revoked: number;
  blocked: number;
  lastActivityAt: string | null;
};

const EMPTY_KANTECH_FACTS: KantechBoardFacts = {
  provisioned: 0,
  revoked: 0,
  blocked: 0,
  lastActivityAt: null,
};

export function presentKantechCard(facts: KantechBoardFacts = EMPTY_KANTECH_FACTS): IntegrationCardModel {
  return {
    key: "kantech",
    name: "Kantech",
    initials: "KA",
    readiness: "simulated",
    badge: "Simulated",
    lastActivity: activityLabel(facts.lastActivityAt),
    successful: facts.provisioned,
    failed: facts.blocked,
    pending: 0,
    footnote:
      "Demonstration only. Rack Centre has not provided a Kantech test environment. No live connection is claimed. Simulated results are not live acknowledgements.",
    details: [
      {
        label: "Environment",
        value: "Not supplied. No Kantech test environment has been provided.",
      },
      {
        label: "Connection",
        value: "Not connected. This card does not create live acknowledgements.",
      },
      {
        label: "Access provisioning",
        value:
          facts.provisioned > 0
            ? `${facts.provisioned} simulated provisioning record(s) and ${facts.revoked} simulated revocation record(s). Physical access was not changed.`
            : "Simulation runs from a checked-in visit. It does not change physical access.",
      },
    ],
    menu: [{ id: "open", label: "Open simulation" }],
  };
}

export function presentEmailCard(facts: EmailBoardFacts): IntegrationCardModel {
  if (facts.loadError) {
    return unavailableCard("email", "Email Service", "EM", facts.loadError);
  }
  const configured = facts.graphConfigured || facts.smtpConfigured;
  const lastFailed =
    (facts.lastStatus ?? "").toLowerCase() === "failed" && facts.sent === 0 && facts.failed > 0;
  const readiness: IntegrationReadiness = !configured
    ? "not_configured"
    : lastFailed
      ? "disconnected"
      : "configured";
  const transports = [
    facts.graphConfigured ? "Microsoft Graph" : null,
    facts.smtpConfigured ? "SMTP" : null,
  ].filter(Boolean);

  return {
    key: "email",
    name: "Email Service",
    initials: "EM",
    readiness,
    badge: readinessLabel(readiness),
    lastActivity: activityLabel(facts.lastActivityAt),
    successful: facts.sent,
    failed: facts.failed,
    pending: facts.pending,
    footnote: configured
      ? "Delivery history is shown. Graph and SMTP are not probed on this page, and secrets are not displayed."
      : "Microsoft Graph and SMTP are not configured.",
    details: [
      {
        label: "Microsoft Graph",
        value: facts.graphConfigured ? "Configured" : "Not configured",
      },
      {
        label: "Graph sender",
        value: facts.graphSender ?? "Not set",
      },
      {
        label: "SMTP",
        value: facts.smtpConfigured
          ? `Configured${facts.smtpHost ? ` · ${facts.smtpHost}` : ""}`
          : "Not configured",
      },
      {
        label: "Transports",
        value: transports.length > 0 ? transports.join(", ") : "None",
      },
      {
        label: "Other delivery statuses",
        value: String(facts.other),
      },
    ],
    menu: OPEN_AND_REFRESH,
  };
}

export function unavailableCard(
  key: IntegrationKey,
  name: string,
  initials: string,
  message: string,
): IntegrationCardModel {
  return {
    key,
    name,
    initials,
    readiness: "unavailable",
    badge: "Unavailable",
    lastActivity: "No activity",
    successful: 0,
    failed: 0,
    pending: 0,
    footnote: message,
    details: [{ label: "Status", value: message }],
    menu: [{ id: "refresh", label: "Refresh status" }],
  };
}

export function assembleIntegrationsBoard(input: {
  odoo: OdooBoardFacts;
  prembly: PremblyBoardFacts;
  biostar: BioStarBoardFacts;
  hid: HidBoardFacts;
  email: EmailBoardFacts;
  kantech?: KantechBoardFacts;
}): IntegrationsBoardModel {
  return {
    banner: presentOdooBanner(input.odoo),
    cards: [
      presentOdooCard(input.odoo),
      presentPremblyCard(input.prembly),
      presentBioStarCard(input.biostar),
      presentHidCard(input.hid),
      presentKantechCard(input.kantech),
      presentEmailCard(input.email),
    ],
  };
}
