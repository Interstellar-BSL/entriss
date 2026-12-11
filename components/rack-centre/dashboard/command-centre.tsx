import Link from "next/link";
import { ArrowRight, ClipboardList, FileText, Monitor, UserRoundPlus } from "lucide-react";

import { AccessRequestsWidget } from "@/components/rack-centre/dashboard/access-requests-widget";
import { ActivityFeed } from "@/components/rack-centre/dashboard/activity-feed";
import { CommandCentreKpiCards } from "@/components/rack-centre/dashboard/kpi-cards";
import { VisitorActivityTrend } from "@/components/rack-centre/dashboard/visitor-activity-trend";
import { getSessionUser } from "@/lib/auth/session";
import { getCommandCentreData } from "@/lib/rack-centre/command-centre-data";
import { PERMISSIONS } from "@/lib/rbac/permissions";

const ACTIONS = [
  { href: "/access-requests", label: "Access Requests", hint: "Open the request list", icon: FileText },
  { href: "/access-requests/batch", label: "Batch Registration", hint: "Register several visitors", icon: UserRoundPlus },
  { href: "/reception", label: "Reception", hint: "Desk check-in", icon: Monitor },
  { href: "/analytics", label: "Reports", hint: "Activity and occupancy", icon: ClipboardList },
];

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
      <div className="heading-row">
        <div>
          <h1>What requires attention right now</h1>
          <p>Active requests, people on site, and the last seven days.</p>
        </div>
      </div>

      <CommandCentreKpiCards kpis={data.kpis} />
      <VisitorActivityTrend
        points={data.trend.points}
        note={data.trend.note}
        includeAccessRequests={data.trend.includeAccessRequests}
      />

      <div className="dashboard-grid">
        <AccessRequestsWidget requests={data.requests} note={data.requestsNote} />
        <ActivityFeed items={data.feed} note={data.feedNote} />
      </div>

      <div className="action-grid">
        {actions.map((action) => {
          const Icon = action.icon;
          return (
            <Link href={action.href} key={action.href} className="action-card">
              <span className="metric-icon">
                <Icon size={18} aria-hidden />
              </span>
              <span>
                <strong>{action.label}</strong>
                <small>{action.hint}</small>
              </span>
              <ArrowRight className="action-arrow" size={16} aria-hidden />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
