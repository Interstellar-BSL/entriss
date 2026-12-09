import { isOdooConfigured } from "./odoo-config";

/**
 * Placeholder for one approved access request returned by Odoo.
 * Field names stay loose until rackcentre/docs/Odoo-API.md records the live payload.
 */
export type OdooApprovedAccessRequest = {
  odooId: string;
  sourceUpdatedAt: string | null;
  body: unknown;
};

/**
 * Lists approved Rack Centre access requests.
 * TODO: send Authorization: Bearer <ODOO_API_TOKEN> to the path recorded in
 * rackcentre/docs/Odoo-API.md. Do not invent that path here.
 */
export async function listApprovedAccessRequests(): Promise<
  OdooApprovedAccessRequest[]
> {
  if (!isOdooConfigured()) {
    throw new Error("Odoo is not configured");
  }

  throw new Error("Odoo listApprovedAccessRequests is not implemented");
}
