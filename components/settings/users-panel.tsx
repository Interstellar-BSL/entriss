"use client";

import { useSession } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";

import { useActionFeedback } from "@/components/providers/action-feedback-provider";
import { TeamMembersTable } from "@/components/settings/team-members-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/client";
import { listMembers } from "@/lib/api/invites";
import {
  createMember,
  listOrganizationRoles,
  type OrganizationRoleSummary,
} from "@/lib/api/members";
import type { OrganizationMemberSummary } from "@/lib/api/invites";

export function UsersPanel() {
  const { data: session } = useSession();
  const { showSuccess, showError } = useActionFeedback();
  const [members, setMembers] = useState<OrganizationMemberSummary[]>([]);
  const [roles, setRoles] = useState<OrganizationRoleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdPassword, setCreatedPassword] = useState<string | null>(null);

  const [addForm, setAddForm] = useState({ email: "", name: "", roleId: "" });

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [membersResult, rolesResult] = await Promise.all([
        listMembers(),
        listOrganizationRoles(),
      ]);
      setMembers(membersResult.items);
      setRoles(rolesResult.items);
      setAddForm((prev) => ({
        ...prev,
        roleId: prev.roleId || rolesResult.items[0]?.id || "",
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setCreatedPassword(null);
    setSubmitting(true);

    try {
      const result = await createMember({
        email: addForm.email.trim(),
        name: addForm.name.trim(),
        roleId: addForm.roleId,
      });
      if (result.temporaryPassword) {
        setCreatedPassword(result.temporaryPassword);
      }
      setAddForm({ email: "", name: "", roleId: roles[0]?.id ?? "" });
      showSuccess("User created successfully.");
      await loadUsers();
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Failed to create user";
      setError(message);
      showError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-[var(--foreground)]">Add user</h2>
          <p className="text-sm text-[var(--muted)]">
            Create a new user account for this organization. Existing accounts
            cannot be overwritten — use invitations instead.
          </p>
        </div>

        <form
          onSubmit={(event) => void handleCreate(event)}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <div className="space-y-2">
            <label htmlFor="user-name" className="text-sm font-medium text-[var(--foreground)]">
              Name
            </label>
            <Input
              id="user-name"
              value={addForm.name}
              onChange={(event) =>
                setAddForm((prev) => ({ ...prev, name: event.target.value }))
              }
              placeholder="Jane Doe"
              required
              disabled={submitting}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="user-email" className="text-sm font-medium text-[var(--foreground)]">
              Email
            </label>
            <Input
              id="user-email"
              type="email"
              value={addForm.email}
              onChange={(event) =>
                setAddForm((prev) => ({ ...prev, email: event.target.value }))
              }
              placeholder="jane@company.com"
              required
              disabled={submitting}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="user-role" className="text-sm font-medium text-[var(--foreground)]">
              Role
            </label>
            <select
              id="user-role"
              value={addForm.roleId}
              onChange={(event) =>
                setAddForm((prev) => ({ ...prev, roleId: event.target.value }))
              }
              className="h-10 w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-3 text-sm"
              required
              disabled={submitting}
            >
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
          </div>

          <Button type="submit" loading={submitting} disabled={submitting || !addForm.roleId}>
            {submitting ? "Creating…" : "Add user"}
          </Button>
        </form>

        {createdPassword ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            User created. Temporary password:{" "}
            <span className="font-mono font-medium">{createdPassword}</span>
          </p>
        ) : null}
      </section>

      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
          Team members ({members.length})
        </h3>
        <TeamMembersTable
          members={members}
          roles={roles}
          loading={loading}
          onRefresh={loadUsers}
          currentMemberId={session?.user?.memberId ?? null}
        />
      </section>
    </div>
  );
}
