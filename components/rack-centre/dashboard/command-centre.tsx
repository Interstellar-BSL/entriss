import Link from "next/link";

import "./command-centre.css";

import { AccessRequestsWidget } from "@/components/rack-centre/dashboard/access-requests-widget";
import { ActivityFeed } from "@/components/rack-centre/dashboard/activity-feed";
import { CommandCentreKpiCards } from "@/components/rack-centre/dashboard/kpi-cards";
import { OdooConnectivityBanner } from "@/components/rack-centre/dashboard/odoo-connectivity-banner";
import { RackIcon } from "@/components/rack-centre/shell/icon";
import { VisitorActivityTrend } from "@/components/rack-centre/dashboard/visitor-activity-trend";
import { getSessionUser } from "@/lib/auth/session";
import { getCommandCentreData } from "@/lib/rack-centre/command-centre-data";
import { PERMISSIONS } from "@/lib/rbac/permissions";

const ACTIONS = [
  { href: "/access-requests", label: "Access Requests", icon: "file" },
  { href: "/access-requests/batch", label: "Batch Registration", icon: "plus" },
  { href: "/reception", label: "Reception", icon: "reception" },
  { href: "/analytics", label: "Reports & Analytics", icon: "chart" },
];

const today = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Africa/Lagos",
});

export async function CommandCentre() {
  const data = await getCommandCentreData();
  const user = await getSessionUser();
  const permissions = user?.permissions ?? [];
  const canRegisterVisitors =
    permissions.includes(PERMISSIONS.ACCESS_REQUEST_READ) &&
    permissions.includes(PERMISSIONS.VISITOR_CREATE);
  const actions = ACTIONS.filter(
    (action) => action.href !== "/access-requests/batch" || canRegisterVisitors,
  );

  return (
    <div className="command-centre">
      <div className="page-head">
        <div>
          <div className="eyebrow">{today.format(new Date())}</div>
          <h1>Command Centre</h1>
        </div>
      </div>

      <OdooConnectivityBanner />
      <CommandCentreKpiCards kpis={data.kpis} />
      <VisitorActivityTrend
        points={data.trend.points}
        note={data.trend.note}
        includeAccessRequests={data.trend.includeAccessRequests}
      />

      <div className="two-col">
        <AccessRequestsWidget requests={data.requests} note={data.requestsNote} />
        <ActivityFeed items={data.feed} note={data.feedNote} />
      </div>

      <section className="quick-actions">
        <h2>Quick actions</h2>
        <div>
          {actions.map((action) => (
            <Link href={action.href} key={action.href}>
              <span>
                <RackIcon name={action.icon} />
              </span>
              <span>{action.label}</span>
              <RackIcon name="arrow" />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
