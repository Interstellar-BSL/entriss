import { StatusBadge } from "@/components/ui/badge";
import { SYSTEM_ROLE_SLUGS } from "@/lib/rbac/roles";
import { cn } from "@/lib/utils/cn";

const roleStyles: Record<string, string> = {
  [SYSTEM_ROLE_SLUGS.OWNER]: "bg-violet-50 text-violet-800 ring-violet-200",
  [SYSTEM_ROLE_SLUGS.ORG_ADMIN]: "bg-indigo-50 text-indigo-800 ring-indigo-200",
  [SYSTEM_ROLE_SLUGS.ADMIN]: "bg-blue-50 text-blue-800 ring-blue-200",
  [SYSTEM_ROLE_SLUGS.RECEPTIONIST]: "bg-sky-50 text-sky-800 ring-sky-200",
  [SYSTEM_ROLE_SLUGS.SECURITY]: "bg-amber-50 text-amber-800 ring-amber-200",
  [SYSTEM_ROLE_SLUGS.HSE_MANAGER]: "bg-teal-50 text-teal-800 ring-teal-200",
  [SYSTEM_ROLE_SLUGS.VIEWER]: "bg-slate-50 text-slate-700 ring-slate-200",
  [SYSTEM_ROLE_SLUGS.HOST]: "bg-emerald-50 text-emerald-800 ring-emerald-200",
};

const roleLabels: Record<string, string> = {
  [SYSTEM_ROLE_SLUGS.OWNER]: "Owner",
  [SYSTEM_ROLE_SLUGS.ORG_ADMIN]: "Org Admin",
  [SYSTEM_ROLE_SLUGS.ADMIN]: "Admin",
  [SYSTEM_ROLE_SLUGS.RECEPTIONIST]: "Receptionist",
  [SYSTEM_ROLE_SLUGS.SECURITY]: "Security",
  [SYSTEM_ROLE_SLUGS.HSE_MANAGER]: "HSE Manager",
  [SYSTEM_ROLE_SLUGS.VIEWER]: "Viewer",
  [SYSTEM_ROLE_SLUGS.HOST]: "Host",
};

export function MemberRoleBadge({
  slug,
  name,
}: {
  slug: string;
  name?: string;
}) {
  const label = roleLabels[slug] ?? name ?? slug;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        roleStyles[slug] ??
          "bg-[var(--surface-muted)] text-[var(--foreground)] ring-[var(--border)]",
      )}
    >
      {label}
    </span>
  );
}

export function MemberStatusBadge({
  status,
  isActive,
}: {
  status: string;
  isActive: boolean;
}) {
  if (!isActive || status === "DISABLED") {
    return <StatusBadge status="DISABLED" />;
  }

  return <StatusBadge status="ACTIVE" />;
}

export function InviteStatusBadge({ status }: { status: string }) {
  const normalized =
    status === "PENDING"
      ? "PENDING"
      : status === "ACCEPTED"
        ? "ACTIVE"
        : status;

  return <StatusBadge status={normalized} />;
}
