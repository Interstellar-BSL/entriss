/**
 * Normalized Rack Centre Access Request API values.
 * Wire JSON is parsed in odoo-validate.ts. These types are not the raw payload.
 * Dates are UTC ISO-8601 strings with a Z suffix.
 */

export type OdooLinkDto = {
  id: string;
  name: string | null;
};

export type OdooAccessCardDto = {
  number: string | null;
  holderName: string | null;
  /** `none`, `issued`, or `returned`. Null only when the payload omitted a status. */
  status: string | null;
  validFrom: string | null;
  validUntil: string | null;
  issuedBy: OdooLinkDto | null;
  issuedOn: string | null;
  returnedBy: OdooLinkDto | null;
  returnedOn: string | null;
};

export type OdooVisitorDto = {
  /** Odoo visitor id (API v2.0). Null only when an older payload omitted it. */
  id: string | null;
  /** Vendor external reference, if provided. */
  externalRef: string | null;
  name: string | null;
  designation: string | null;
  company: string | null;
  phone: string | null;
  email: string | null;
  tagNumber: string | null;
  laptopModel: string | null;
  serialNumber: string | null;
  /** `checked_in`, `checked_out`, or null when the visitor has not arrived. */
  checkInStatus: string | null;
  checkedIn: string | null;
  checkedOut: string | null;
  accessCard: OdooAccessCardDto | null;
  /** When this visitor last changed in Odoo (UTC ISO). */
  updatedAt: string | null;
};

export type OdooAccessRequestDto = {
  id: string;
  reference: string | null;
  description: string | null;
  state: string | null;
  organization: string | null;
  client: OdooLinkDto | null;
  designation: string | null;
  legend: string | null;
  purposeOfAccess: string | null;
  accessCategory: OdooLinkDto | null;
  requestedBy: OdooLinkDto | null;
  requestedFor: OdooLinkDto | null;
  employee: OdooLinkDto | null;
  department: OdooLinkDto | null;
  requestDate: string | null;
  startDate: string | null;
  endDate: string | null;
  reasonForVisit: string | null;
  additionalInfo: string | null;
  /** `yes` or `no`. The API sends a string, not a boolean. */
  requiresRams: string | null;
  fromPortal: boolean | null;
  approvedBy: OdooLinkDto | null;
  approvedDate: string | null;
  /** When the request or a visitor on it last changed (UTC ISO). API v2.0. */
  updatedAt: string | null;
  areasAccessed: string[];
  visitors: OdooVisitorDto[];
};

export type OdooImportIssueCode =
  | "not_object"
  | "missing_id"
  | "reference_format"
  | "invalid_date"
  | "no_visitors"
  | "visitor_skipped"
  | "visitor_ambiguous"
  | "visitor_absent"
  | "card_missing"
  | "card_not_issued"
  | "card_absent"
  | "duplicate_reference"
  | "unexpected";

export type OdooImportIssue = {
  severity: "error" | "warning";
  code: OdooImportIssueCode;
  path: string;
  message: string;
};

export type OdooParsedRecord = {
  dto: OdooAccessRequestDto | null;
  issues: OdooImportIssue[];
};

export type OdooParsedPage = {
  count: number;
  total: number | null;
  limit: number;
  offset: number;
  records: unknown[];
};
