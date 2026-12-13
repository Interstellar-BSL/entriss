import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { dryRunOdooImport } from "./odoo-mapper";
import {
  applyOdooImport,
  type OdooImportRepository,
  type OdooRequestWrite,
  type OdooStoredCard,
  type OdooStoredLink,
  type OdooStoredRequest,
  type OdooStoredVisitor,
  type OdooVisitorWrite,
} from "./odoo-persist";
import { resolveOdooSyncRunStatus } from "./odoo-sync-status";

const organizationId = "org-1";

function memoryRepository(): OdooImportRepository & {
  requests: OdooStoredRequest[];
  visitors: OdooStoredVisitor[];
  links: OdooStoredLink[];
  cards: OdooStoredCard[];
} {
  const requests: OdooStoredRequest[] = [];
  const visitors: OdooStoredVisitor[] = [];
  const links: OdooStoredLink[] = [];
  const cards: OdooStoredCard[] = [];
  let sequence = 0;
  const nextId = () => {
    sequence += 1;
    return `id-${sequence}`;
  };

  return {
    requests,
    visitors,
    links,
    cards,
    async findRequestByOdooId(org, odooId) {
      return (
        requests.find((row) => row.organizationId === org && row.odooId === odooId) ??
        null
      );
    },
    async findRequestByReference(org, reference) {
      return (
        requests.find(
          (row) => row.organizationId === org && row.reference === reference,
        ) ?? null
      );
    },
    async createRequest(data: OdooRequestWrite) {
      const row: OdooStoredRequest = { id: nextId(), ...data };
      requests.push(row);
      return row;
    },
    async updateRequest(id, data) {
      const row = requests.find((entry) => entry.id === id);
      if (!row) {
        throw new Error("missing request");
      }
      Object.assign(row, data);
      return row;
    },
    async findVisitorByPartnerKey(org, odooPartnerId) {
      return (
        visitors.find(
          (row) => row.organizationId === org && row.odooPartnerId === odooPartnerId,
        ) ?? null
      );
    },
    async findActiveVisitorsByEmail(org, email) {
      return visitors
        .filter(
          (row) =>
            row.organizationId === org &&
            row.email?.toLowerCase() === email.toLowerCase(),
        )
        .slice(0, 2);
    },
    async createVisitor(org, data: OdooVisitorWrite) {
      const row: OdooStoredVisitor = { id: nextId(), organizationId: org, ...data };
      visitors.push(row);
      return row;
    },
    async updateVisitor(id, data) {
      const row = visitors.find((entry) => entry.id === id);
      if (!row) {
        throw new Error("missing visitor");
      }
      Object.assign(row, data);
      return row;
    },
    async listLinks(org, accessRequestId) {
      return links.filter(
        (row) => row.organizationId === org && row.accessRequestId === accessRequestId,
      );
    },
    async findLinkByOdooVisitorId(org, odooVisitorId) {
      return (
        links.find(
          (row) => row.organizationId === org && row.odooVisitorId === odooVisitorId,
        ) ?? null
      );
    },
    async findLinkByExternalRef(org, accessRequestId, externalRef) {
      return (
        links.find(
          (row) =>
            row.organizationId === org &&
            row.accessRequestId === accessRequestId &&
            row.externalRef === externalRef,
        ) ?? null
      );
    },
    async createLink(data) {
      const row: OdooStoredLink = {
        id: nextId(),
        ...data,
        odooVisitorId: data.odooVisitorId ?? null,
        externalRef: data.externalRef ?? null,
      };
      links.push(row);
      return row;
    },
    async updateLink(id, data) {
      const row = links.find((entry) => entry.id === id);
      if (!row) {
        throw new Error("missing link");
      }
      Object.assign(row, data);
      return row;
    },
    async listCards(org, accessRequestId) {
      return cards.filter(
        (row) => row.organizationId === org && row.accessRequestId === accessRequestId,
      );
    },
    async findCard(org, odooCardId) {
      return (
        cards.find(
          (row) => row.organizationId === org && row.odooCardId === odooCardId,
        ) ?? null
      );
    },
    async createCard(data) {
      const row: OdooStoredCard = { id: nextId(), ...data };
      cards.push(row);
      return row;
    },
    async updateCard(id, data) {
      const row = cards.find((entry) => entry.id === id);
      if (!row) {
        throw new Error("missing card");
      }
      Object.assign(row, data);
      return row;
    },
  };
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    id: 26933,
    reference: "REQ0000058068",
    state: "approved",
    organization: "Example Telecom Ltd",
    requested_by: { id: 88, name: "Ada Okafor" },
    start_date: "2026-11-23T16:30:00",
    end_date: "2026-11-28T16:00:00",
    approved_date: "2026-11-23T18:11:29",
    areas_accessed: ["Data Centre (LGS1)"],
    visitors: [
      {
        name: "Tunde Bello",
        company: "Example Telecom Ltd",
        phone: "08000000000",
        email: false,
        access_card: {
          number: "E0:05744",
          holder_name: "Tunde Bello",
          status: "issued",
          valid_from: "2026-11-23T16:30:00",
          valid_until: "2026-11-28T16:00:00",
        },
      },
    ],
    ...overrides,
  };
}

describe("applyOdooImport", () => {
  it("creates once and then leaves the same payload unchanged", async () => {
    const repo = memoryRepository();
    const draft = dryRunOdooImport(payload()).draft;
    assert.ok(draft);

    const created = await applyOdooImport(repo, { organizationId, draft });
    const again = await applyOdooImport(repo, { organizationId, draft });

    assert.equal(created.outcome, "created");
    assert.equal(created.visitorsCreated, 1);
    assert.equal(created.cardsCreated, 1);
    assert.equal(again.outcome, "unchanged");
    assert.equal(repo.requests.length, 1);
    assert.equal(repo.visitors.length, 1);
    assert.equal(repo.links.length, 1);
    assert.equal(repo.cards.length, 1);
    assert.equal(repo.cards[0]?.status, "ACTIVE");
    assert.equal(repo.requests[0]?.companyName, "Example Telecom Ltd");
    assert.equal(repo.requests[0]?.hostLabel, "Ada Okafor");
  });

  it("updates a returned card and keeps a visitor who leaves the payload", async () => {
    const repo = memoryRepository();
    const first = dryRunOdooImport(payload()).draft;
    assert.ok(first);
    await applyOdooImport(repo, { organizationId, draft: first });

    const returned = dryRunOdooImport(
      payload({
        visitors: [
          {
            name: "Tunde Bello",
            phone: "08000000000",
            email: false,
            access_card: {
              number: "E0:05744",
              holder_name: "Tunde Bello",
              status: "returned",
              valid_from: "2026-11-23T16:30:00",
              valid_until: "2026-11-28T16:00:00",
            },
          },
        ],
      }),
    ).draft;
    assert.ok(returned);
    const updated = await applyOdooImport(repo, { organizationId, draft: returned });
    assert.equal(updated.outcome, "updated");
    assert.equal(updated.cardsUpdated, 1);
    assert.equal(repo.cards[0]?.status, "INACTIVE");
    assert.equal(repo.visitors.length, 1);

    const withoutVisitor = dryRunOdooImport(payload({ visitors: [] })).draft;
    assert.ok(withoutVisitor);
    const kept = await applyOdooImport(repo, {
      organizationId,
      draft: withoutVisitor,
    });
    assert.equal(kept.outcome, "updated");
    assert.equal(repo.links.length, 1);
    assert.equal(repo.cards.length, 1);
    assert.equal(kept.issues.some((issue) => issue.code === "visitor_absent"), true);
    assert.equal(kept.issues.some((issue) => issue.code === "card_absent"), true);
  });

  it("reuses one visitor by email and skips the visitor when email is ambiguous", async () => {
    const repo = memoryRepository();
    repo.visitors.push({
      id: "existing",
      organizationId,
      odooPartnerId: null,
      firstName: "Tunde",
      lastName: "Bello",
      email: "tunde@example.com",
      phone: null,
      company: null,
    });
    const draft = dryRunOdooImport(
      payload({
        visitors: [
          {
            name: "Tunde Bello",
            email: "tunde@example.com",
            phone: false,
            access_card: { number: null, status: "none", holder_name: null },
          },
        ],
      }),
    ).draft;
    assert.ok(draft);
    const matched = await applyOdooImport(repo, { organizationId, draft });
    assert.equal(matched.visitorsCreated, 0);
    assert.equal(matched.visitorsUpdated, 1);
    assert.equal(repo.visitors.length, 1);
    assert.equal(repo.visitors[0]?.odooPartnerId, draft.visitors[0]?.partnerKey);

    repo.visitors.push({
      id: "other",
      organizationId,
      odooPartnerId: "rc:other",
      firstName: "Other",
      lastName: "Person",
      email: "shared@example.com",
      phone: null,
      company: null,
    });
    repo.visitors.push({
      id: "other-2",
      organizationId,
      odooPartnerId: "rc:other-2",
      firstName: "Second",
      lastName: "Person",
      email: "shared@example.com",
      phone: null,
      company: null,
    });
    const ambiguous = dryRunOdooImport({
      id: 50,
      reference: "REQ0000000050",
      state: "approved",
      areas_accessed: [],
      visitors: [
        {
          name: "Shared Person",
          email: "shared@example.com",
          access_card: { number: null, status: "none", holder_name: null },
        },
      ],
    }).draft;
    assert.ok(ambiguous);
    const skipped = await applyOdooImport(repo, { organizationId, draft: ambiguous });
    assert.equal(skipped.visitorsSkipped, 1);
    assert.equal(skipped.issues.some((issue) => issue.code === "visitor_ambiguous"), true);
    assert.equal(repo.links.filter((link) => link.accessRequestId === skipped.accessRequestId).length, 0);
  });
});

describe("resolveOdooSyncRunStatus", () => {
  it("fails only when every record was rejected", () => {
    assert.equal(
      resolveOdooSyncRunStatus({ seen: 2, rejected: 2, needsAttention: 0 }),
      "FAILED",
    );
    assert.equal(
      resolveOdooSyncRunStatus({ seen: 2, rejected: 1, needsAttention: 0 }),
      "PARTIAL",
    );
    assert.equal(
      resolveOdooSyncRunStatus({ seen: 2, rejected: 0, needsAttention: 1 }),
      "PARTIAL",
    );
    assert.equal(
      resolveOdooSyncRunStatus({ seen: 2, rejected: 0, needsAttention: 0 }),
      "SUCCEEDED",
    );
  });
});
