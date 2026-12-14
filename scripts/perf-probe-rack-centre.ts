/**
 * Local performance probe for Rack Centre hot paths (no Odoo writes).
 * Usage: npx tsx scripts/perf-probe-rack-centre.ts
 */
import "dotenv/config";
import { prisma } from "@/lib/db/client";
import { listAccessRequests } from "@/lib/services/access-request.service";
import {
  countUnreadNotifications,
  listInAppNotifications,
} from "@/lib/services/notification.service";
import { getCommandCentreData } from "@/lib/rack-centre/command-centre-data";
import { loadOrganizationContext } from "@/lib/tenant/resolve-organization";
import { buildTenantContext } from "@/lib/tenant/tenant-context";
import { ALL_PERMISSIONS } from "@/lib/rbac/permissions";

async function time<T>(label: string, fn: () => Promise<T>) {
  const started = performance.now();
  const value = await fn();
  const ms = Math.round(performance.now() - started);
  console.log(JSON.stringify({ label, ms }));
  return { value, ms };
}

async function main() {
  const org = await prisma.organization.findFirst({
    where: { slug: "rack-centre", deletedAt: null },
    select: { id: true, name: true, slug: true },
  });
  if (!org) {
    throw new Error("rack-centre organization not found");
  }

  const member = await prisma.organizationMember.findFirst({
    where: { organizationId: org.id, isActive: true, status: "ACTIVE" },
    select: {
      id: true,
      roleId: true,
      userId: true,
      user: { select: { email: true, systemRole: true } },
      role: { select: { name: true } },
    },
  });
  if (!member) {
    throw new Error("no active Rack Centre member");
  }

  const ctx = buildTenantContext({
    userId: member.userId,
    email: member.user.email,
    systemRole: member.user.systemRole,
    organizationId: org.id,
    organization: org,
    role: member.role.name,
    memberId: member.id,
    roleId: member.roleId,
    permissions: [...ALL_PERMISSIONS],
  });

  await time("loadOrganizationContext#1", () =>
    loadOrganizationContext(member.userId, member.user.systemRole),
  );
  await time("loadOrganizationContext#2(cached)", () =>
    loadOrganizationContext(member.userId, member.user.systemRole),
  );
  await time("listAccessRequests(limit=25)", () =>
    listAccessRequests(ctx, { limit: 25, offset: 0 }),
  );
  await time("listInAppNotifications(limit=20)", () =>
    listInAppNotifications(ctx, { limit: 20 }),
  );
  await time("countUnreadNotifications", () => countUnreadNotifications(ctx));
  // getCommandCentreData uses getTenantContext (session) — skip if no session; probe KPIs via services instead
  await time("commandCentreAccess+counts", async () => {
    const [{ getCommandCentreAccessRequests }] = await Promise.all([
      import("@/lib/services/access-request.service"),
    ]);
    const [requests, onsite, pendingCheckout] = await Promise.all([
      getCommandCentreAccessRequests(ctx),
      prisma.visit.count({
        where: { organizationId: org.id, status: "CHECKED_IN" },
      }),
      prisma.visit.count({
        where: {
          organizationId: org.id,
          status: "CHECKED_IN",
          windowEnd: { lt: new Date() },
        },
      }),
    ]);
    return {
      active: requests.activeCount,
      latest: requests.latest.length,
      onsite,
      pendingCheckout,
    };
  });

  void getCommandCentreData;
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
