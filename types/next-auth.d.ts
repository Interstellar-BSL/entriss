import type { OrgStatus, SystemRole } from "@prisma/client";

import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email: string;
      name?: string | null;
      organizationId: string | null;
      role: string | null;
      organizationStatus: OrgStatus | null;
      systemRole?: SystemRole | null;
      permissions?: string[];
      organizationName?: string | null;
      organizationSlug?: string | null;
      memberId?: string | null;
      roleId?: string | null;
    };
  }

  interface User {
    id: string;
    email: string;
    name?: string | null;
    organizationId: string | null;
    role: string | null;
    organizationStatus: OrgStatus | null;
    systemRole?: SystemRole | null;
    permissions?: string[];
    organizationName?: string | null;
    organizationSlug?: string | null;
    memberId?: string | null;
    roleId?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId: string;
    email: string;
    name?: string | null;
    systemRole?: SystemRole | null;
    organizationId: string | null;
    role: string | null;
    organizationStatus: OrgStatus | null;
    permissions?: string[];
    organizationName?: string | null;
    organizationSlug?: string | null;
    memberId?: string | null;
    roleId?: string | null;
    /** Epoch ms when permissions were last loaded from the database. */
    permissionsRefreshedAt?: number;
  }
}
