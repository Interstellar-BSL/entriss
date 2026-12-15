import { PERMISSIONS, type Permission } from "@/lib/rbac/permissions";
import { hasAnyPermission } from "@/lib/rbac/navigation";

export interface RackCentreNavItem {
  label: string;
  href: string;
  /** False until that screen exists. Hidden from the sidebar. */
  implemented: boolean;
  permissions: Permission[];
  /** Every listed permission is required. Otherwise any one is enough. */
  requireAll?: boolean;
}

export interface RackCentreNavGroup {
  label: string;
  items: RackCentreNavItem[];
}

/**
 * Full Rack Centre information architecture.
 * Unimplemented items stay in this list so the menu can grow without a redesign,
 * and they are omitted by `visibleRackCentreNav`.
 */
export const RACK_CENTRE_NAV_GROUPS: RackCentreNavGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Command Centre", href: "/", implemented: true, permissions: [PERMISSIONS.VISITOR_READ] },
    ],
  },
  {
    label: "Visitor Operations",
    items: [
      {
        label: "Access Requests",
        href: "/access-requests",
        implemented: true,
        permissions: [PERMISSIONS.ACCESS_REQUEST_READ],
      },
      {
        label: "Batch Registration",
        href: "/access-requests/batch",
        implemented: true,
        permissions: [PERMISSIONS.ACCESS_REQUEST_READ, PERMISSIONS.VISITOR_CREATE],
        requireAll: true,
      },
      { label: "Visitors", href: "/visitors", implemented: true, permissions: [PERMISSIONS.VISITOR_READ] },
      { label: "Visits", href: "/visits", implemented: true, permissions: [PERMISSIONS.VISITOR_READ] },
    ],
  },
  {
    label: "Onsite Operations",
    items: [
      {
        label: "Self Check-In",
        href: "/kiosk",
        implemented: true,
        permissions: [PERMISSIONS.VISIT_CHECK_IN],
      },
      {
        label: "Reception",
        href: "/reception",
        implemented: true,
        permissions: [PERMISSIONS.VISIT_CHECK_IN],
      },
      {
        label: "HSE Management",
        href: "/hse",
        implemented: true,
        permissions: [PERMISSIONS.VISITOR_READ],
      },
      {
        label: "Check-Out",
        href: "/check-out",
        implemented: true,
        permissions: [PERMISSIONS.VISIT_CHECK_OUT, PERMISSIONS.VISITOR_READ],
      },
    ],
  },
  {
    label: "Insights",
    items: [
      {
        label: "Reports & Analytics",
        href: "/analytics",
        implemented: true,
        permissions: [PERMISSIONS.VISITOR_READ],
      },
      { label: "Audit Logs", href: "/audit", implemented: true, permissions: [PERMISSIONS.AUDIT_READ] },
      {
        label: "Integrations",
        href: "/integrations",
        implemented: true,
        permissions: [PERMISSIONS.INTEGRATION_READ],
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        label: "Settings",
        href: "/dashboard/settings",
        implemented: true,
        permissions: [PERMISSIONS.USER_MANAGE, PERMISSIONS.BRANCH_MANAGE],
      },
    ],
  },
];

export function visibleRackCentreNav(userPermissions: string[]): RackCentreNavGroup[] {
  return RACK_CENTRE_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => {
      if (!item.implemented) {
        return false;
      }
      if (item.requireAll) {
        return item.permissions.every((permission) => userPermissions.includes(permission));
      }
      return hasAnyPermission(userPermissions, item.permissions);
    }),
  })).filter((group) => group.items.length > 0);
}

export function isRackCentreNavActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  if (href === "/access-requests") {
    return (
      pathname === "/access-requests" ||
      (pathname.startsWith("/access-requests/") &&
        !pathname.startsWith("/access-requests/batch"))
    );
  }
  if (href === "/dashboard/settings") {
    return pathname.startsWith("/dashboard/settings") || pathname.startsWith("/settings");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

const CRUMBS: Array<{ prefix: string; label: string }> = [
  { prefix: "/access-requests/batch", label: "Batch Registration" },
  { prefix: "/access-requests", label: "Access Requests" },
  { prefix: "/visitors", label: "Visitors" },
  { prefix: "/visits", label: "Visits" },
  { prefix: "/reception", label: "Reception" },
  { prefix: "/hse", label: "HSE Management" },
  { prefix: "/analytics", label: "Reports & Analytics" },
  { prefix: "/check-out", label: "Check-Out" },
  { prefix: "/audit", label: "Audit Logs" },
  { prefix: "/integrations", label: "Integrations" },
  { prefix: "/kiosk", label: "Self Check-In" },
  { prefix: "/dashboard/settings", label: "Settings" },
  { prefix: "/settings", label: "Settings" },
  { prefix: "/hosts", label: "Hosts" },
  { prefix: "/notifications", label: "Notifications" },
  { prefix: "/approvals", label: "Approvals" },
];

export function rackCentreCrumb(pathname: string): string {
  if (pathname === "/") {
    return "Command Centre";
  }
  const match = CRUMBS.find(
    (crumb) => pathname === crumb.prefix || pathname.startsWith(`${crumb.prefix}/`),
  );
  return match?.label ?? "Workspace";
}
