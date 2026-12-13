import type {
  OdooAccessCardDto,
  OdooAccessRequestDto,
  OdooImportIssue,
  OdooParsedPage,
  OdooParsedRecord,
  OdooVisitorDto,
} from "./odoo-dto";
import { parseOdooDateTime } from "./odoo-dates";
import {
  asRecord,
  isOdooEmpty,
  readOdooBoolean,
  readOdooId,
  readOdooLink,
  readOdooText,
} from "./odoo-values";

const REFERENCE_PATTERN = /^REQ\d{10}$/;

function issue(
  severity: OdooImportIssue["severity"],
  code: OdooImportIssue["code"],
  path: string,
  message: string,
): OdooImportIssue {
  return { severity, code, path, message };
}

function readDate(
  value: unknown,
  path: string,
  issues: OdooImportIssue[],
): string | null {
  if (isOdooEmpty(value)) {
    return null;
  }
  const parsed = parseOdooDateTime(value);
  if (!parsed) {
    issues.push(
      issue("warning", "invalid_date", path, "Date could not be read as UTC"),
    );
    return null;
  }
  return parsed;
}

function readAreas(value: unknown, issues: OdooImportIssue[]): string[] {
  if (isOdooEmpty(value)) {
    issues.push(
      issue(
        "warning",
        "unexpected",
        "areas_accessed",
        "Areas were empty",
      ),
    );
    return [];
  }
  if (!Array.isArray(value)) {
    issues.push(
      issue(
        "warning",
        "unexpected",
        "areas_accessed",
        "Areas were not a list",
      ),
    );
    return [];
  }
  return value.flatMap((entry, index) => {
    const label = readOdooText(entry);
    if (!label) {
      issues.push(
        issue(
          "warning",
          "unexpected",
          `areas_accessed[${index}]`,
          "Area name was empty",
        ),
      );
      return [];
    }
    return [label];
  });
}

function parseCard(
  value: unknown,
  path: string,
  issues: OdooImportIssue[],
): OdooAccessCardDto | null {
  if (isOdooEmpty(value)) {
    issues.push(
      issue("warning", "card_missing", path, "Visitor has no access card object"),
    );
    return null;
  }
  const record = asRecord(value);
  if (!record) {
    issues.push(
      issue("warning", "card_missing", path, "Access card was not an object"),
    );
    return null;
  }

  const status = readOdooText(record.status)?.toLowerCase() ?? null;
  if (!status) {
    issues.push(
      issue("warning", "unexpected", `${path}.status`, "Access card status was empty"),
    );
  } else if (status !== "none" && status !== "issued" && status !== "returned") {
    issues.push(
      issue(
        "warning",
        "unexpected",
        `${path}.status`,
        "Access card status was not none, issued, or returned",
      ),
    );
  }

  return {
    number: readOdooText(record.number),
    holderName: readOdooText(record.holder_name),
    status,
    validFrom: readDate(record.valid_from, `${path}.valid_from`, issues),
    validUntil: readDate(record.valid_until, `${path}.valid_until`, issues),
    issuedBy: readOdooLink(record.issued_by),
    issuedOn: readDate(record.issued_on, `${path}.issued_on`, issues),
    returnedBy: readOdooLink(record.returned_by),
    returnedOn: readDate(record.returned_on, `${path}.returned_on`, issues),
  };
}

function readCheckInStatus(
  value: unknown,
  path: string,
  issues: OdooImportIssue[],
): string | null {
  if (isOdooEmpty(value)) {
    return null;
  }
  const status = readOdooText(value)?.toLowerCase() ?? null;
  if (status === "checked_in" || status === "checked_out") {
    return status;
  }
  issues.push(
    issue("warning", "unexpected", path, "Check-in status was not recognized"),
  );
  return null;
}

function parseVisitor(
  value: unknown,
  path: string,
  issues: OdooImportIssue[],
): OdooVisitorDto | null {
  const record = asRecord(value);
  if (!record) {
    issues.push(
      issue("warning", "visitor_skipped", path, "Visitor was not an object and was skipped"),
    );
    return null;
  }
  return {
    id: readOdooId(record.id),
    externalRef: readOdooText(record.external_ref),
    name: readOdooText(record.name),
    designation: readOdooText(record.designation),
    company: readOdooText(record.company),
    phone: readOdooText(record.phone),
    email: readOdooText(record.email),
    tagNumber: readOdooText(record.tag_number),
    laptopModel: readOdooText(record.laptop_model),
    serialNumber: readOdooText(record.serial_number),
    checkInStatus: readCheckInStatus(record.check_in_status, `${path}.check_in_status`, issues),
    checkedIn: readDate(record.checked_in, `${path}.checked_in`, issues),
    checkedOut: readDate(record.checked_out, `${path}.checked_out`, issues),
    accessCard: parseCard(record.access_card, `${path}.access_card`, issues),
    updatedAt: readDate(record.updated_at, `${path}.updated_at`, issues),
  };
}

/**
 * Parses one approved access request.
 * A missing id drops the record. `false`, `null`, and blank text become null.
 * A missing visitor list becomes an empty list with a warning.
 */
export function parseOdooAccessRequest(value: unknown): OdooParsedRecord {
  const issues: OdooImportIssue[] = [];
  const record = asRecord(value);
  if (!record) {
    return {
      dto: null,
      issues: [
        issue("error", "not_object", "request", "Access request was not an object"),
      ],
    };
  }

  const id = readOdooId(record.id);
  if (!id) {
    return {
      dto: null,
      issues: [
        issue("error", "missing_id", "request.id", "Access request has no Odoo id"),
      ],
    };
  }

  const reference = readOdooText(record.reference);
  if (reference && !REFERENCE_PATTERN.test(reference)) {
    issues.push(
      issue(
        "warning",
        "reference_format",
        "reference",
        "Reference was not REQ followed by 10 digits",
      ),
    );
  }

  let visitors: OdooVisitorDto[] = [];
  if (isOdooEmpty(record.visitors)) {
    issues.push(
      issue("warning", "no_visitors", "visitors", "No visitors were included"),
    );
  } else if (!Array.isArray(record.visitors)) {
    issues.push(
      issue("warning", "no_visitors", "visitors", "Visitors were not a list"),
    );
  } else {
    visitors = record.visitors.flatMap((entry, index) => {
      const visitor = parseVisitor(entry, `visitors[${index}]`, issues);
      return visitor ? [visitor] : [];
    });
  }

  const state = readOdooText(record.state);
  if (state && state.toLowerCase() !== "approved") {
    issues.push(
      issue(
        "warning",
        "unexpected",
        "state",
        "Access request state was not approved",
      ),
    );
  }

  const requiresRams = readOdooText(record.requires_rams)?.toLowerCase() ?? null;
  if (requiresRams && requiresRams !== "yes" && requiresRams !== "no") {
    issues.push(
      issue(
        "warning",
        "unexpected",
        "requires_rams",
        "requires_rams was not yes or no",
      ),
    );
  }

  const dto: OdooAccessRequestDto = {
    id,
    reference,
    description: readOdooText(record.description),
    state: state?.toLowerCase() ?? null,
    organization: readOdooText(record.organization),
    client: readOdooLink(record.client),
    designation: readOdooText(record.designation),
    legend: readOdooText(record.legend),
    purposeOfAccess: readOdooText(record.purpose_of_access),
    accessCategory: readOdooLink(record.access_category),
    requestedBy: readOdooLink(record.requested_by),
    requestedFor: readOdooLink(record.requested_for),
    employee: readOdooLink(record.employee),
    department: readOdooLink(record.department),
    requestDate: readDate(record.request_date, "request_date", issues),
    startDate: readDate(record.start_date, "start_date", issues),
    endDate: readDate(record.end_date, "end_date", issues),
    reasonForVisit: readOdooText(record.reason_for_visit),
    additionalInfo: readOdooText(record.additional_info),
    requiresRams,
    fromPortal: readOdooBoolean(record.from_portal),
    approvedBy: readOdooLink(record.approved_by),
    approvedDate: readDate(record.approved_date, "approved_date", issues),
    updatedAt: readDate(record.updated_at, "updated_at", issues),
    areasAccessed: readAreas(record.areas_accessed, issues),
    visitors,
  };

  return { dto, issues };
}

/** Reads the page envelope. Returns null when `results` is not a list. */
export function parseOdooAccessRequestPage(body: unknown): OdooParsedPage | null {
  const record = asRecord(body);
  if (!record || !Array.isArray(record.results)) {
    return null;
  }

  const count = record.count;
  const total = record.total;
  const limit = record.limit;
  const offset = record.offset;

  return {
    count:
      typeof count === "number" && count >= 0 ? count : record.results.length,
    total: typeof total === "number" && total >= 0 ? total : null,
    limit: typeof limit === "number" && limit > 0 ? limit : record.results.length,
    offset: typeof offset === "number" && offset >= 0 ? offset : 0,
    records: record.results,
  };
}
