import type { OdooApprovedAccessRequest } from "./odoo-client";

export type NormalizedOdooVisitor = {
  odooPartnerId: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  sourceUpdatedAt: string | null;
};

export type NormalizedOdooCard = {
  odooCardId: string;
  odooPartnerId: string;
  cardNumber: string;
  status: "ACTIVE" | "INACTIVE" | "UNKNOWN";
  validFrom: string | null;
  validTo: string | null;
  sourceUpdatedAt: string | null;
};

export type NormalizedOdooAccessRequest = {
  odooId: string;
  reference: string | null;
  companyName: string | null;
  hostLabel: string | null;
  locationCode: string | null;
  windowStart: string | null;
  windowEnd: string | null;
  sourceStatus: string | null;
  sourceUpdatedAt: string | null;
  visitors: NormalizedOdooVisitor[];
  cards: NormalizedOdooCard[];
};

/**
 * Maps one Odoo payload into the import shape used by odoo-import.service.
 * TODO: map the live fields from rackcentre/docs/Odoo-API.md.
 */
export function mapApprovedAccessRequest(
  _source: OdooApprovedAccessRequest,
): NormalizedOdooAccessRequest {
  throw new Error("Odoo access request mapping is not implemented");
}
