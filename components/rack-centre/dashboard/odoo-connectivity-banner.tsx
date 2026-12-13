import Link from "next/link";

import { getTenantContext } from "@/lib/auth/session";
import { getOdooConnectivityView } from "@/lib/rack-centre/odoo-connectivity.service";
import { isRackCentrePocEnabled } from "@/lib/rack-centre/flag";

/**
 * Compact Command Centre connectivity strip.
 * Technical diagnostics stay on Integrations.
 */
export async function OdooConnectivityBanner() {
  const ctx = await getTenantContext();
  if (!ctx || !(await isRackCentrePocEnabled(ctx.organizationId))) {
    return null;
  }

  try {
    const status = await getOdooConnectivityView(ctx.organizationId);
    const tone =
      status.indicator === "reconciliation_failed"
        ? "is-danger"
        : status.operatingOnCachedData
          ? "is-warning"
          : status.pendingOutbound > 0 || status.indicator === "synchronization_resumed"
            ? "is-pending"
            : status.state === "ONLINE"
              ? "is-online"
              : "is-pending";

    return (
      <div className={`connectivity-strip ${tone}`} role="status">
        <span className="connectivity-dot" />
        <strong>{status.label}</strong>
        <span>{status.detail}</span>
        {status.pendingOutbound > 0 ? (
          <span className="connectivity-meta">{status.pendingOutbound} pending</span>
        ) : null}
        <Link href="/integrations" className="connectivity-link">
          Integrations
        </Link>
      </div>
    );
  } catch {
    return null;
  }
}
