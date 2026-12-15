/**
 * P11 validation probe — reads org-scoped reports and RBAC rules.
 * No Odoo mutations, Prembly calls, or emails.
 *
 * Run: npx tsx --env-file=.env scripts/p11-views-reporting-validate.ts
 */
import "dotenv/config";

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { prisma } from "@/lib/db/client";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { canAccessPath } from "@/lib/rbac/navigation";
import { visibleRackCentreNav } from "@/lib/rack-centre/navigation";
import {
  averageCheckInTimeReport,
  listPeopleOnSite,
  preCheckInCompletionReport,
} from "@/lib/rack-centre/operational-reports.service";
import { listHseRecords } from "@/lib/rack-centre/hse.service";
import { RACK_CENTRE_ORGANIZATION_SLUG } from "@/lib/rack-centre/tenant";
import type { TenantContext } from "@/lib/tenant/tenant-context";

const RAW_OUT = join(
  process.cwd(),
  "rackcentre",
  "analysis",
  "_p11-views-reporting-raw.json",
);

function asCtx(org: { id: string; name: string; slug: string }): TenantContext {
  return {
    userId: "p11-validation",
    email: "validation@rackcentre.local",
    systemRole: null,
    organizationId: org.id,
    activeOrganization: { id: org.id, name: org.name, slug: org.slug },
    role: "owner",
    memberId: null,
    roleId: null,
    permissions: Object.values(PERMISSIONS),
    isSystemOwner: true,
  };
}

async function main() {
  const org = await prisma.organization.findFirst({
    where: { slug: RACK_CENTRE_ORGANIZATION_SLUG },
    select: { id: true, name: true, slug: true },
  });
  if (!org) {
    throw new Error("Rack Centre organization not found.");
  }
  const ctx = asCtx(org);

  const securityPerms = [
    PERMISSIONS.VISITOR_READ,
    PERMISSIONS.VISIT_CHECK_IN,
    PERMISSIONS.VISIT_CHECK_OUT,
  ];
  const hsePerms = [
    PERMISSIONS.VISITOR_READ,
    PERMISSIONS.ACCESS_REQUEST_READ,
    PERMISSIONS.AUDIT_READ,
  ];

  const people = await listPeopleOnSite(ctx, {});
  const precheck = await preCheckInCompletionReport(ctx, {});
  const timing = await averageCheckInTimeReport(ctx);
  const hseValid = await listHseRecords(ctx, { status: "Valid" });
  const hseExpired = await listHseRecords(ctx, { status: "Expired" });

  const auditSample = await prisma.auditLog.findMany({
    where: { organizationId: org.id },
    orderBy: { createdAt: "desc" },
    take: 12,
    select: {
      action: true,
      resourceType: true,
      resourceId: true,
      actorId: true,
      createdAt: true,
      metadata: true,
    },
  });

  const report = {
    generatedAt: new Date().toISOString(),
    organization: org.slug,
    rbac: {
      securityCanKiosk: canAccessPath("/kiosk", securityPerms),
      securityCanSettings: canAccessPath("/dashboard/settings", securityPerms),
      securityNavHasSettings: visibleRackCentreNav(securityPerms)
        .flatMap((group) => group.items.map((item) => item.label))
        .includes("Settings"),
      hseCanHse: canAccessPath("/hse", hsePerms),
      hseCanAudit: canAccessPath("/audit", hsePerms),
      hseCanSettings: canAccessPath("/dashboard/settings", hsePerms),
    },
    peopleOnSite: {
      total: people.total,
      sample: people.items.slice(0, 5),
    },
    preCheckInCompletion: precheck,
    averageCheckInTime: {
      emptyMessage: timing.emptyMessage,
      overall: timing.overall,
      labels: timing.labels,
    },
    hse: {
      validCount: hseValid.items.length,
      expiredCount: hseExpired.items.length,
      validSample: hseValid.items.slice(0, 3).map((row) => ({
        visitor: row.visitorName,
        completedAt: row.completedAt,
        validUntil: row.validUntil,
        status: row.status,
      })),
      expiredSample: hseExpired.items.slice(0, 3).map((row) => ({
        visitor: row.visitorName,
        status: row.status,
        validUntil: row.validUntil,
      })),
    },
    auditSample: auditSample.map((row) => ({
      action: row.action,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      actorId: row.actorId,
      createdAt: row.createdAt,
      metadataKeys: Object.keys((row.metadata as Record<string, unknown>) ?? {}),
    })),
  };

  writeFileSync(RAW_OUT, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
