import { apiFetch } from "@/lib/api/client";
import type { OdooConnectivityView } from "@/lib/rack-centre/odoo-connectivity.service";

export type { OdooConnectivityView };

export function getOdooConnectivityStatus() {
  return apiFetch<OdooConnectivityView>("/api/v1/odoo/connectivity");
}

export function probeOdooConnectivityStatus() {
  return apiFetch<OdooConnectivityView>("/api/v1/odoo/connectivity", {
    method: "POST",
  });
}
