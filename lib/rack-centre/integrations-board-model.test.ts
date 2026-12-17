import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assembleIntegrationsBoard,
  INTEGRATION_ROUTES,
  isIntegrationKey,
  bioStarReadiness,
  presentBioStarCard,
  presentEmailCard,
  presentHidCard,
  presentKantechCard,
  presentOdooBanner,
  presentOdooCard,
  presentPremblyCard,
  type BioStarBoardFacts,
  type EmailBoardFacts,
  type HidBoardFacts,
  type OdooBoardFacts,
  type PremblyBoardFacts,
} from "./integrations-board-model";

const nowMs = Date.parse("2026-12-17T09:00:00.000Z");

function odooFacts(overrides: Partial<OdooBoardFacts> = {}): OdooBoardFacts {
  return {
    inboundConfigured: true,
    writeConfigured: true,
    mode: "LIVE",
    connectivity: "ONLINE",
    connectivityLabel: "Online",
    inboundSucceeded: 4,
    inboundFailed: 1,
    inboundAbandoned: 0,
    inboundPartial: 2,
    inboundRunning: 1,
    outboundSucceeded: 3,
    outboundFailed: 1,
    outboundPending: 5,
    outboundLiveSucceeded: 3,
    outboundSimulatedSucceeded: 0,
    lastInboundAt: "2026-12-17T08:00:00.000Z",
    lastOutboundAt: "2026-12-17T08:30:00.000Z",
    lastProbeAt: "2026-12-17T08:40:00.000Z",
    ...overrides,
  };
}

function premblyFacts(overrides: Partial<PremblyBoardFacts> = {}): PremblyBoardFacts {
  return {
    configured: true,
    host: "api.prembly.com",
    verified: 8,
    failed: 1,
    pending: 2,
    manualReview: 1,
    notStarted: 4,
    lastCheckedAt: "2026-12-17T07:00:00.000Z",
    loadError: null,
    ...overrides,
  };
}

function biostarFacts(overrides: Partial<BioStarBoardFacts> = {}): BioStarBoardFacts {
  return {
    configured: true,
    mode: "live",
    storedStatus: "CONNECTED",
    lastSuccessAt: "2026-12-17T08:30:00.000Z",
    lastError: null,
    baseUrl: "https://biostar.example",
    successfulSyncs: 6,
    failedSyncs: 1,
    pendingSyncs: 0,
    revokedSyncs: 0,
    lastSyncAt: "2026-12-17T08:20:00.000Z",
    syncNote: null,
    nowMs,
    loadError: null,
    ...overrides,
  };
}

function hidFacts(overrides: Partial<HidBoardFacts> = {}): HidBoardFacts {
  return {
    fingerprintEnabled: true,
    provider: "hid-digitalpersona",
    model: "DigitalPersona 4500",
    captured: 2,
    captureFailed: 1,
    enrolledReferences: 0,
    lastCaptureAt: "2026-12-17T08:00:00.000Z",
    loadError: null,
    ...overrides,
  };
}

function emailFacts(overrides: Partial<EmailBoardFacts> = {}): EmailBoardFacts {
  return {
    graphConfigured: true,
    smtpConfigured: false,
    graphSender: "visitor.operations@rackcentre.example",
    smtpHost: null,
    sent: 10,
    failed: 1,
    pending: 2,
    other: 0,
    lastActivityAt: "2026-12-17T08:00:00.000Z",
    lastStatus: "sent",
    loadError: null,
    ...overrides,
  };
}

describe("integrations board readiness", () => {
  it("routes each card to its own integrations page", () => {
    assert.equal(isIntegrationKey("odoo"), true);
    assert.equal(isIntegrationKey("prembly"), true);
    assert.equal(isIntegrationKey("biostar"), true);
    assert.equal(isIntegrationKey("hid"), true);
    assert.equal(isIntegrationKey("kantech"), true);
    assert.equal(isIntegrationKey("email"), true);
    assert.equal(isIntegrationKey("odoo-sh"), false);
    assert.deepEqual(Object.values(INTEGRATION_ROUTES), [
      "/integrations/odoo",
      "/integrations/prembly",
      "/integrations/biostar",
      "/integrations/hid",
      "/integrations/kantech",
      "/integrations/email",
    ]);
  });

  it("renders six cards in the Figma order", () => {
    const board = assembleIntegrationsBoard({
      odoo: odooFacts(),
      prembly: premblyFacts(),
      biostar: biostarFacts(),
      hid: hidFacts(),
      email: emailFacts(),
    });
    assert.deepEqual(
      board.cards.map((card) => card.name),
      ["Odoo", "Prembly", "BioStar 2", "HID Manager", "Kantech", "Email Service"],
    );
    assert.deepEqual(
      board.cards.map((card) => card.initials),
      ["OD", "PR", "BI", "HI", "KA", "EM"],
    );
  });

  it("describes live Odoo outbound without the retired read-only wording", () => {
    const banner = presentOdooBanner(odooFacts());
    assert.equal(banner.readiness, "connected");
    assert.match(banner.body, /Outbound mode is Live/);
    assert.doesNotMatch(banner.body, /read-only/i);
    assert.equal(presentOdooCard(odooFacts()).successful, 7);
    assert.equal(presentOdooCard(odooFacts()).failed, 2);
    assert.equal(presentOdooCard(odooFacts()).pending, 6);
    assert.match(presentOdooCard(odooFacts()).footnote ?? "", /partial inbound runs are excluded/);
  });

  it("keeps simulated Odoo outbound labelled as simulated", () => {
    const facts = odooFacts({
      mode: "SIMULATED",
      connectivity: "UNKNOWN",
      outboundSimulatedSucceeded: 3,
      outboundLiveSucceeded: 0,
    });
    const banner = presentOdooBanner(facts);
    assert.equal(banner.readiness, "simulated");
    assert.match(banner.body, /Outbound mode is Simulated/);
    assert.match(banner.body, /not sent to Odoo/);
    assert.doesNotMatch(banner.body, /read-only/i);
    assert.match(presentOdooCard(facts).footnote ?? "", /not live acknowledgements/);
  });

  it("marks a failed Odoo connectivity check as disconnected", () => {
    assert.equal(
      presentOdooCard(odooFacts({ connectivity: "UNAVAILABLE", connectivityLabel: "Odoo unavailable" }))
        .readiness,
      "disconnected",
    );
  });

  it("does not treat a missing Odoo API as simulated", () => {
    assert.equal(
      presentOdooBanner(
        odooFacts({
          inboundConfigured: false,
          writeConfigured: false,
          mode: "SIMULATED",
          connectivity: "UNKNOWN",
        }),
      ).readiness,
      "not_configured",
    );
  });

  it("does not treat Prembly configuration as a live connection", () => {
    const card = presentPremblyCard(premblyFacts());
    assert.equal(card.readiness, "configured");
    assert.equal(card.successful, 8);
    assert.equal(card.pending, 3);
    assert.equal(JSON.stringify(card).includes("12345678901"), false);
    assert.equal(presentPremblyCard(premblyFacts({ configured: false })).readiness, "not_configured");
  });

  it("does not show a stale BioStar health check as connected", () => {
    const fresh = bioStarReadiness({
      configured: true,
      mode: "live",
      storedStatus: "CONNECTED",
      lastSuccessAt: "2026-12-17T08:30:00.000Z",
      nowMs,
    });
    const stale = bioStarReadiness({
      configured: true,
      mode: "live",
      storedStatus: "CONNECTED",
      lastSuccessAt: "2026-12-17T06:00:00.000Z",
      nowMs,
    });
    assert.equal(fresh.readiness, "connected");
    assert.equal(stale.readiness, "configured");
    assert.equal(stale.stale, true);
    assert.equal(
      bioStarReadiness({
        configured: true,
        mode: "live",
        storedStatus: "DISCONNECTED",
        lastSuccessAt: "2026-12-17T08:30:00.000Z",
        nowMs,
      }).readiness,
      "disconnected",
    );
    assert.equal(presentBioStarCard(biostarFacts({ mode: "simulated" })).readiness, "simulated");
    assert.equal(presentBioStarCard(biostarFacts({ configured: false, mode: "off" })).readiness, "not_configured");
  });

  it("keeps HID capture separate from enrollment and matching", () => {
    const card = presentHidCard(hidFacts({ enrolledReferences: 2 }));
    assert.equal(card.readiness, "configured");
    assert.notEqual(card.readiness, "connected");
    assert.match(card.details[0]?.value ?? "", /Not checked/);
    assert.match(card.details[1]?.value ?? "", /Samples are not stored/);
    assert.match(card.details[2]?.value ?? "", /not an HID Biometric Manager match/);
    assert.equal(card.pending, 0);
  });

  it("keeps Kantech simulated with no live activity", () => {
    const card = presentKantechCard();
    assert.equal(card.readiness, "simulated");
    assert.equal(card.successful, 0);
    assert.equal(card.failed, 0);
    assert.equal(card.pending, 0);
    assert.match(card.footnote ?? "", /has not provided a Kantech test environment/);
    assert.match(card.details.map((line) => line.value).join(" "), /does not create live acknowledgements/);
    assert.equal(card.menu.some((item) => item.id === "refresh"), false);
  });

  it("shows email configuration and delivery counts without secrets", () => {
    const configured = presentEmailCard(emailFacts());
    assert.equal(configured.readiness, "configured");
    assert.equal(configured.successful, 10);
    const serialized = JSON.stringify(configured);
    assert.equal(serialized.includes("password"), false);
    assert.equal(serialized.includes("client secret"), false);
    assert.equal(serialized.includes("SMTP_PASS"), false);
    assert.equal(
      presentEmailCard(
        emailFacts({
          graphConfigured: false,
          smtpConfigured: false,
          graphSender: null,
          sent: 0,
          failed: 4,
          pending: 0,
          lastStatus: "failed",
        }),
      ).readiness,
      "not_configured",
    );
    assert.equal(
      presentEmailCard(
        emailFacts({ sent: 0, failed: 4, pending: 1, lastStatus: "failed" }),
      ).readiness,
      "disconnected",
    );
  });
});
