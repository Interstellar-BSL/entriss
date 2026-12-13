import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseOdooDateTime, lagosCalendarDayToUtcRange } from "./odoo-dates";
import { hashOdooImport, visitorPartnerKey } from "./odoo-identity";
import { dryRunOdooImport, mapCardStatus, splitVisitorName } from "./odoo-mapper";
import { parseOdooAccessRequest } from "./odoo-validate";

const approvedRequest = {
  id: 26933,
  reference: "REQ0000058068",
  description: "Quarterly rack maintenance",
  state: "approved",
  organization: "Example Telecom Ltd",
  client: { id: 512, name: "Example Telecom Ltd" },
  designation: "DC Engineer",
  legend: "operational",
  purpose_of_access: "Replace a failed power supply",
  access_category: { id: 3, name: "Contractor" },
  requested_by: { id: 88, name: "Ada Okafor" },
  requested_for: { id: 9120, name: "Example Telecom Ltd" },
  employee: null,
  department: null,
  request_date: "2026-11-23T06:55:42.869531",
  start_date: "2026-11-23T16:30:00",
  end_date: "2026-11-28T16:00:00",
  reason_for_visit: false,
  additional_info: "Two laptops on site",
  requires_rams: "no",
  from_portal: true,
  approved_by: { id: 41, name: "DC Manager" },
  approved_date: "2026-11-23T18:11:29.964947",
  areas_accessed: ["Office Building", "Data Centre (LGS1)"],
  updated_at: "2026-11-24T08:02:11.120934",
  visitors: [
    {
      id: 63218,
      external_ref: "GATE-5521",
      name: "Tunde Bello",
      designation: "Field Engineer",
      company: "Example Telecom Ltd",
      phone: "08000000000",
      email: false,
      tag_number: false,
      laptop_model: "Dell Latitude 5440",
      serial_number: "SN-0001",
      check_in_status: "checked_in",
      checked_in: "2026-11-23T16:41:07",
      checked_out: null,
      updated_at: "2026-11-24T08:02:11.120934",
      access_card: {
        number: "E0:05744",
        holder_name: "Tunde Bello",
        status: "issued",
        valid_from: "2026-11-23T16:30:00",
        valid_until: "2026-11-28T16:00:00",
        issued_by: { id: 7, name: "Front Desk" },
        issued_on: "2026-11-23T16:41:07",
        returned_by: null,
        returned_on: null,
      },
    },
  ],
};

describe("parseOdooAccessRequest", () => {
  it("reads the official request, visitor, and nested card", () => {
    const parsed = parseOdooAccessRequest(approvedRequest);

    assert.equal(parsed.dto?.id, "26933");
    assert.equal(parsed.dto?.reference, "REQ0000058068");
    assert.equal(parsed.dto?.state, "approved");
    assert.equal(parsed.dto?.requiresRams, "no");
    assert.equal(parsed.dto?.fromPortal, true);
    assert.equal(parsed.dto?.reasonForVisit, null);
    assert.equal(parsed.dto?.client?.id, "512");
    assert.equal(parsed.dto?.approvedBy?.name, "DC Manager");
    assert.equal(parsed.dto?.requestDate, "2026-11-23T06:55:42.869Z");
    assert.equal(parsed.dto?.startDate, "2026-11-23T16:30:00.000Z");
    assert.deepEqual(parsed.dto?.areasAccessed, [
      "Office Building",
      "Data Centre (LGS1)",
    ]);
    assert.equal(parsed.dto?.updatedAt, "2026-11-24T08:02:11.120Z");
    assert.equal(parsed.dto?.visitors[0]?.id, "63218");
    assert.equal(parsed.dto?.visitors[0]?.externalRef, "GATE-5521");
    assert.equal(parsed.dto?.visitors[0]?.email, null);
    assert.equal(parsed.dto?.visitors[0]?.phone, "08000000000");
    assert.equal(parsed.dto?.visitors[0]?.checkInStatus, "checked_in");
    assert.equal(parsed.dto?.visitors[0]?.checkedOut, null);
    assert.equal(parsed.dto?.visitors[0]?.updatedAt, "2026-11-24T08:02:11.120Z");
    assert.equal(parsed.dto?.visitors[0]?.accessCard?.number, "E0:05744");
    assert.equal(parsed.dto?.visitors[0]?.accessCard?.status, "issued");
    assert.equal(parsed.issues.some((issue) => issue.severity === "error"), false);
  });

  it("keeps from_portal false and treats false text as empty", () => {
    const parsed = parseOdooAccessRequest({
      id: 1,
      reference: "REQ0000000001",
      from_portal: false,
      description: false,
      visitors: false,
      areas_accessed: [],
    });

    assert.equal(parsed.dto?.fromPortal, false);
    assert.equal(parsed.dto?.description, null);
    assert.deepEqual(parsed.dto?.visitors, []);
    assert.equal(parsed.issues.some((issue) => issue.code === "no_visitors"), true);
  });

  it("rejects a request that has no id", () => {
    const parsed = parseOdooAccessRequest({
      reference: "REQ0000000001",
      visitors: [],
    });
    assert.equal(parsed.dto, null);
    assert.equal(parsed.issues[0]?.code, "missing_id");
  });
});

describe("dates", () => {
  it("reads UTC values and ignores a zone offset", () => {
    assert.equal(parseOdooDateTime("2026-11-23 16:30:00"), "2026-11-23T16:30:00.000Z");
    assert.equal(
      parseOdooDateTime("2026-11-24T09:00:00+01:00"),
      "2026-11-24T09:00:00.000Z",
    );
    assert.equal(parseOdooDateTime("2026-13-45"), null);
  });

  it("converts a Lagos calendar day to the UTC window the API expects", () => {
    assert.deepEqual(lagosCalendarDayToUtcRange("2026-11-24"), {
      dateFrom: "2026-11-23 23:00:00",
      dateTo: "2026-11-24 22:59:59",
    });
  });
});

describe("dryRunOdooImport", () => {
  it("maps the official payload onto the Entriss import shape", () => {
    const result = dryRunOdooImport(approvedRequest);
    const draft = result.draft;

    assert.ok(draft);
    assert.equal(draft.request.odooId, "26933");
    assert.equal(draft.request.reference, "REQ0000058068");
    assert.equal(draft.request.companyName, "Example Telecom Ltd");
    assert.equal(draft.request.hostLabel, "Ada Okafor");
    assert.equal(draft.request.locationCode, null);
    assert.equal(draft.request.windowStart, "2026-11-23T16:30:00.000Z");
    assert.equal(draft.request.windowEnd, "2026-11-28T16:00:00.000Z");
    assert.equal(draft.request.sourceStatus, "approved");
    assert.equal(draft.visitors[0]?.firstName, "Tunde");
    assert.equal(draft.visitors[0]?.lastName, "Bello");
    assert.equal(draft.visitors[0]?.email, null);
    assert.equal(draft.cards[0]?.cardNumber, "E0:05744");
    assert.equal(draft.cards[0]?.status, "ACTIVE");
    assert.equal(draft.cards[0]?.odooCardId, "card:E0:05744");
    assert.equal(draft.cards[0]?.partnerKey, draft.visitors[0]?.partnerKey);
    assert.equal(draft.visitors[0]?.odooVisitorId, "63218");
    assert.equal(draft.visitors[0]?.externalRef, "GATE-5521");
    assert.equal(draft.visitors[0]?.partnerKey, "odoo:63218");
    assert.equal(draft.request.sourceUpdatedAt, "2026-11-24T08:02:11.120Z");
  });

  it("skips a nameless visitor and a card that was not issued", () => {
    const result = dryRunOdooImport({
      id: 7,
      reference: "REQ0000000007",
      state: "approved",
      areas_accessed: [],
      visitors: [
        {
          name: false,
          email: false,
          access_card: { number: null, holder_name: null, status: "none" },
        },
        {
          name: "Ada Lovelace",
          email: "ada@example.com",
          access_card: {
            number: null,
            holder_name: false,
            status: "none",
            valid_from: null,
            valid_until: null,
          },
        },
      ],
    });

    assert.equal(result.draft?.visitors.length, 1);
    assert.deepEqual(result.draft?.cards, []);
    assert.equal(
      result.issues.some((issue) => issue.code === "visitor_skipped"),
      true,
    );
    assert.equal(
      result.issues.some((issue) => issue.code === "card_not_issued"),
      true,
    );
  });

  it("uses one partner key for the same email", () => {
    const left = visitorPartnerKey({
      email: "Ada@Example.com",
      phone: null,
      firstName: "Ada",
      lastName: "Lovelace",
      company: null,
    });
    const right = visitorPartnerKey({
      email: "ada@example.com",
      phone: "0800",
      firstName: "Someone",
      lastName: "Else",
      company: "Other",
    });
    assert.equal(left, right);
  });

  it("hashes the same draft to the same value", () => {
    const first = dryRunOdooImport(approvedRequest).draft;
    const second = dryRunOdooImport(approvedRequest).draft;
    assert.ok(first && second);
    assert.equal(hashOdooImport(first), hashOdooImport(second));
    assert.notEqual(hashOdooImport(first), hashOdooImport(first, ["rc:skipped"]));
  });
});

describe("map helpers", () => {
  it("maps card status from the official vocabulary", () => {
    assert.equal(mapCardStatus("issued"), "ACTIVE");
    assert.equal(mapCardStatus("returned"), "INACTIVE");
    assert.equal(mapCardStatus("none"), "UNKNOWN");
    assert.equal(mapCardStatus(null), "UNKNOWN");
  });

  it("uses the only name token for both first and last name", () => {
    assert.deepEqual(splitVisitorName("Tunde"), {
      firstName: "Tunde",
      lastName: "Tunde",
    });
    assert.equal(splitVisitorName(null), null);
  });
});
