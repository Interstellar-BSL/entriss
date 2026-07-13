import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/password";
import { writeAuditLog } from "@/lib/audit/logger";
import { enforceUserManagement } from "@/lib/rbac/enforce";
import { SYSTEM_ROLE_SLUGS } from "@/lib/rbac/roles";
import type { TenantContext } from "@/lib/tenant/tenant-context";
import type {
  CreateOrganizationMemberInput,
  UpdateOrganizationMemberInput,
} from "@/lib/validations/member";
import { ensureHostRoleIdForContext } from "@/lib/hosts/ensure-host-role";

import { ServiceError } from "./errors";
import { adminIssuePasswordResetForMember } from "./password-reset.service";

function generateTemporaryPassword() {
  return randomBytes(9).toString("base64url");
}

async function getActorRoleSlug(ctx: TenantContext) {
  if (!ctx.roleId) {
    return null;
  }

  const role = await prisma.role.findFirst({
    where: {
      id: ctx.roleId,
      organizationId: ctx.organizationId,
    },
    select: { slug: true },
  });

  return role?.slug ?? null;
}

async function enforceMemberRemoval(ctx: TenantContext) {
  enforceUserManagement(ctx);

  const actorRoleSlug = await getActorRoleSlug(ctx);
  if (
    actorRoleSlug !== SYSTEM_ROLE_SLUGS.OWNER &&
    actorRoleSlug !== SYSTEM_ROLE_SLUGS.ORG_ADMIN
  ) {
    throw new ServiceError(
      "FORBIDDEN",
      "Only organization owners or administrators can remove members",
    );
  }
}

async function loadMemberWithRole(
  ctx: TenantContext,
  memberId: string,
) {
  const member = await prisma.organizationMember.findFirst({
    where: {
      id: memberId,
      organizationId: ctx.organizationId,
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          passwordHash: true,
          isActive: true,
        },
      },
      role: { select: { id: true, name: true, slug: true } },
    },
  });

  if (!member) {
    throw new ServiceError("MEMBER_NOT_FOUND", "Member not found");
  }

  return member;
}

async function assertCanManageTargetMember(
  ctx: TenantContext,
  member: { id: string; userId: string; role: { slug: string } },
) {
  if (member.id === ctx.memberId) {
    throw new ServiceError(
      "MEMBER_SELF_ACTION",
      "You cannot perform this action on your own account",
    );
  }

  if (member.role.slug === SYSTEM_ROLE_SLUGS.OWNER) {
    const actorRoleSlug = await getActorRoleSlug(ctx);
    if (actorRoleSlug !== SYSTEM_ROLE_SLUGS.OWNER) {
      throw new ServiceError(
        "FORBIDDEN",
        "Only organization owners can manage owner accounts",
      );
    }
  }
}

export async function listOrganizationRoles(ctx: TenantContext) {
  enforceUserManagement(ctx);

  return prisma.role.findMany({
    where: { organizationId: ctx.organizationId },
    select: { id: true, name: true, slug: true },
    orderBy: { name: "asc" },
  });
}

export async function listOrganizationMembers(ctx: TenantContext) {
  enforceUserManagement(ctx);

  const members = await prisma.organizationMember.findMany({
    where: {
      organizationId: ctx.organizationId,
    },
    include: {
      user: { select: { id: true, email: true, name: true, isActive: true } },
      role: { select: { id: true, name: true, slug: true } },
    },
    orderBy: [{ joinedAt: "asc" }],
  });

  return members.map((member) => ({
    id: member.id,
    userId: member.user.id,
    email: member.user.email,
    name: member.user.name,
    role: {
      id: member.role.id,
      name: member.role.name,
      slug: member.role.slug,
    },
    status: member.status,
    isActive: member.isActive && member.user.isActive,
    joinedAt: member.joinedAt.toISOString(),
  }));
}

export async function createOrganizationMember(
  ctx: TenantContext,
  input: CreateOrganizationMemberInput,
) {
  enforceUserManagement(ctx);

  const role = await prisma.role.findFirst({
    where: {
      id: input.roleId,
      organizationId: ctx.organizationId,
    },
    select: { id: true, name: true },
  });

  if (!role) {
    throw new ServiceError("ROLE_NOT_FOUND", "Role not found in this organization");
  }

  const existingMembership = await prisma.organizationMember.findFirst({
    where: {
      user: { email: input.email },
      organizationId: { not: ctx.organizationId },
      isActive: true,
      status: "ACTIVE",
    },
    select: { id: true },
  });

  if (existingMembership) {
    throw new ServiceError(
      "USER_ORG_CONFLICT",
      "This user already belongs to another organization",
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, passwordHash: true },
  });

  const existingOrgMembership = existingUser
    ? await prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId: ctx.organizationId,
            userId: existingUser.id,
          },
        },
        select: { id: true, status: true },
      })
    : null;

  if (existingOrgMembership) {
    if (existingOrgMembership.status === "DISABLED") {
      throw new ServiceError(
        "MEMBER_ALREADY_DISABLED",
        "This user already belongs to your organization but is disabled. Enable them instead of creating a new account.",
      );
    }

    throw new ServiceError(
      "MEMBER_ALREADY_EXISTS",
      "This user already belongs to your organization.",
    );
  }

  if (existingUser) {
    throw new ServiceError(
      "USER_ALREADY_EXISTS",
      "This account already exists. You may resend the invitation or assign a different role.",
    );
  }

  const temporaryPassword = generateTemporaryPassword();

  const member = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash: await hashPassword(temporaryPassword),
        isActive: true,
      },
      select: { id: true, email: true, name: true },
    });

    const membership = await tx.organizationMember.create({
      data: {
        organizationId: ctx.organizationId,
        userId: user.id,
        roleId: role.id,
        status: "ACTIVE",
        isActive: true,
      },
      include: {
        role: { select: { id: true, name: true, slug: true } },
      },
    });

    return { user, membership };
  });

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "MEMBER_CREATED",
    resourceType: "OrganizationMember",
    resourceId: member.membership.id,
    metadata: { email: member.user.email, roleId: role.id },
  });

  return {
    id: member.membership.id,
    userId: member.user.id,
    email: member.user.email,
    name: member.user.name,
    role: member.membership.role,
    temporaryPassword,
  };
}

export async function createOrganizationHost(
  ctx: TenantContext,
  input: { email: string; name: string },
) {
  const hostRoleId = await ensureHostRoleIdForContext(ctx);
  return createOrganizationMember(ctx, {
    email: input.email,
    name: input.name,
    roleId: hostRoleId,
  });
}

export async function updateOrganizationMember(
  ctx: TenantContext,
  memberId: string,
  input: UpdateOrganizationMemberInput,
) {
  enforceUserManagement(ctx);

  const member = await loadMemberWithRole(ctx, memberId);
  await assertCanManageTargetMember(ctx, member);

  if (input.roleId) {
    const role = await prisma.role.findFirst({
      where: { id: input.roleId, organizationId: ctx.organizationId },
      select: { id: true, slug: true },
    });
    if (!role) {
      throw new ServiceError("ROLE_NOT_FOUND", "Role not found in this organization");
    }

    if (
      member.role.slug === SYSTEM_ROLE_SLUGS.OWNER &&
      role.slug !== SYSTEM_ROLE_SLUGS.OWNER
    ) {
      const ownerCount = await prisma.organizationMember.count({
        where: {
          organizationId: ctx.organizationId,
          status: "ACTIVE",
          isActive: true,
          role: { slug: SYSTEM_ROLE_SLUGS.OWNER },
        },
      });

      if (ownerCount <= 1) {
        throw new ServiceError(
          "LAST_OWNER",
          "Cannot change the role of the last organization owner",
        );
      }
    }
  }

  await prisma.$transaction(async (tx) => {
    if (input.name) {
      await tx.user.update({
        where: { id: member.userId },
        data: { name: input.name },
      });
    }

    await tx.organizationMember.update({
      where: { id: member.id },
      data: {
        ...(input.roleId ? { roleId: input.roleId } : {}),
      },
    });
  });

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: input.roleId ? "MEMBER_ROLE_CHANGED" : "MEMBER_UPDATED",
    resourceType: "OrganizationMember",
    resourceId: member.id,
    metadata: { ...input },
  });

  return { id: member.id, updated: true };
}

export async function disableOrganizationMember(
  ctx: TenantContext,
  memberId: string,
) {
  enforceUserManagement(ctx);

  const member = await loadMemberWithRole(ctx, memberId);
  await assertCanManageTargetMember(ctx, member);

  if (member.status === "DISABLED") {
    throw new ServiceError("MEMBER_ALREADY_DISABLED", "Member is already disabled");
  }

  await prisma.organizationMember.update({
    where: { id: member.id },
    data: {
      isActive: false,
      status: "DISABLED",
      deactivatedAt: new Date(),
    },
  });

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "MEMBER_DISABLED",
    resourceType: "OrganizationMember",
    resourceId: member.id,
  });

  return { id: member.id, disabled: true };
}

export async function enableOrganizationMember(
  ctx: TenantContext,
  memberId: string,
) {
  enforceUserManagement(ctx);

  const member = await loadMemberWithRole(ctx, memberId);

  if (member.status !== "DISABLED") {
    throw new ServiceError(
      "MEMBER_NOT_DISABLED",
      "Only disabled members can be enabled",
    );
  }

  await prisma.organizationMember.update({
    where: { id: member.id },
    data: {
      isActive: true,
      status: "ACTIVE",
      deactivatedAt: null,
    },
  });

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "MEMBER_ENABLED",
    resourceType: "OrganizationMember",
    resourceId: member.id,
    metadata: { roleId: member.role.id },
  });

  return { id: member.id, enabled: true };
}

export async function removeOrganizationMember(
  ctx: TenantContext,
  memberId: string,
) {
  await enforceMemberRemoval(ctx);

  const member = await loadMemberWithRole(ctx, memberId);
  await assertCanManageTargetMember(ctx, member);

  if (member.role.slug === SYSTEM_ROLE_SLUGS.OWNER) {
    const ownerCount = await prisma.organizationMember.count({
      where: {
        organizationId: ctx.organizationId,
        status: "ACTIVE",
        isActive: true,
        role: { slug: SYSTEM_ROLE_SLUGS.OWNER },
      },
    });

    if (ownerCount <= 1) {
      throw new ServiceError(
        "LAST_OWNER",
        "Cannot remove the last organization owner",
      );
    }
  }

  const [hostedVisits, approvals] = await Promise.all([
    prisma.visit.count({ where: { hostMemberId: member.id } }),
    prisma.visitApproval.count({ where: { approverMemberId: member.id } }),
  ]);

  if (hostedVisits > 0 || approvals > 0) {
    throw new ServiceError(
      "MEMBER_HAS_HISTORY",
      "This member cannot be removed because they are linked to visits or approvals. Disable the member instead.",
    );
  }

  await prisma.organizationMember.delete({
    where: { id: member.id },
  });

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "MEMBER_REMOVED",
    resourceType: "OrganizationMember",
    resourceId: member.id,
    metadata: {
      userId: member.userId,
      email: member.user.email,
      roleSlug: member.role.slug,
    },
  });

  return { id: member.id, removed: true };
}

export async function resetOrganizationMemberPassword(
  ctx: TenantContext,
  memberId: string,
) {
  enforceUserManagement(ctx);

  const member = await loadMemberWithRole(ctx, memberId);
  await assertCanManageTargetMember(ctx, member);

  if (member.status !== "ACTIVE" || !member.isActive) {
    throw new ServiceError(
      "MEMBER_NOT_ACTIVE",
      "Password reset is only available for active members",
    );
  }

  const result = await adminIssuePasswordResetForMember({
    email: member.user.email,
    organizationId: ctx.organizationId,
  });

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorId: ctx.userId,
    action: "MEMBER_PASSWORD_RESET_REQUESTED",
    resourceType: "OrganizationMember",
    resourceId: member.id,
    metadata: { email: member.user.email },
  });

  return result;
}
