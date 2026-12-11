"use client";

import { useState } from "react";

import {
  InviteStatusBadge,
  MemberRoleBadge,
  MemberStatusBadge,
} from "@/components/settings/member-badges";
import { useActionFeedback } from "@/components/providers/action-feedback-provider";
import { useRackCentreVisual } from "@/components/rack-centre/visual";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ApiError } from "@/lib/api/client";
import type { OrganizationMemberSummary } from "@/lib/api/invites";
import {
  disableMember,
  enableMember,
  removeMember,
  resetMemberPassword,
  updateMember,
  type OrganizationRoleSummary,
} from "@/lib/api/members";

interface EditState {
  memberId: string;
  name: string;
  roleId: string;
}

export function TeamMembersTable({
  members,
  roles,
  loading = false,
  actionMemberId = null,
  onRefresh,
  onActionStart,
  onActionEnd,
  showActions = true,
  currentMemberId,
}: {
  members: OrganizationMemberSummary[];
  roles: OrganizationRoleSummary[];
  loading?: boolean;
  actionMemberId?: string | null;
  onRefresh: () => Promise<void>;
  onActionStart?: (memberId: string) => void;
  onActionEnd?: () => void;
  showActions?: boolean;
  currentMemberId?: string | null;
}) {
  const { showSuccess, showError } = useActionFeedback();
  const rackCentre = useRackCentreVisual();
  const [edit, setEdit] = useState<EditState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<OrganizationMemberSummary | null>(
    null,
  );

  async function runAction(
    memberId: string,
    action: () => Promise<void>,
    successMessage: string,
  ) {
    onActionStart?.(memberId);
    setSubmitting(true);

    try {
      await action();
      showSuccess(successMessage);
      await onRefresh();
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Something went wrong. Please try again.";
      showError(message);
    } finally {
      setSubmitting(false);
      onActionEnd?.();
    }
  }

  async function handleSaveEdit() {
    if (!edit) {
      return;
    }

    await runAction(
      edit.memberId,
      async () => {
        await updateMember(edit.memberId, {
          name: edit.name.trim(),
          roleId: edit.roleId,
        });
        setEdit(null);
      },
      "Member updated.",
    );
  }

  async function handleDisable(memberId: string) {
    if (
      !window.confirm("Disable this user? They will lose access immediately.")
    ) {
      return;
    }

    await runAction(
      memberId,
      async () => {
        await disableMember(memberId);
      },
      "Member disabled.",
    );
  }

  async function handleEnable(memberId: string) {
    await runAction(
      memberId,
      async () => {
        await enableMember(memberId);
      },
      "Member enabled.",
    );
  }

  async function handleResetPassword(memberId: string) {
    if (
      !window.confirm(
        "Send a password reset email to this user? They will receive a secure link valid for one hour.",
      )
    ) {
      return;
    }

    await runAction(
      memberId,
      async () => {
        await resetMemberPassword(memberId);
      },
      "Password reset email sent.",
    );
  }

  async function handleRemove() {
    if (!removeTarget) {
      return;
    }

    const memberId = removeTarget.id;
    setRemoveTarget(null);

    await runAction(
      memberId,
      async () => {
        await removeMember(memberId);
      },
      "Member removed from organization.",
    );
  }

  if (loading) {
    return <p className="text-sm text-[var(--muted)]">Loading team members…</p>;
  }

  return (
    <>
      <div className="overflow-hidden rounded-lg border border-[var(--border)]">
        <table className="min-w-full divide-y divide-[var(--border)] text-sm">
          <thead className="bg-[var(--surface-muted)] text-left text-[var(--muted)]">
            <tr>
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Email</th>
              <th className="px-4 py-2 font-medium">Role</th>
              <th className="px-4 py-2 font-medium">Status</th>
              {showActions ? (
                <th className="px-4 py-2 font-medium text-right">Actions</th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] bg-[var(--card)]">
            {members.length === 0 ? (
              <tr>
                <td
                  colSpan={showActions ? 5 : 4}
                  className="px-4 py-8 text-center text-[var(--muted)]"
                >
                  No team members yet
                </td>
              </tr>
            ) : (
              members.map((member) => {
                const isEditing = edit?.memberId === member.id;
                const isDisabled =
                  !member.isActive || member.status === "DISABLED";
                const isSelf = currentMemberId === member.id;
                const isBusy = submitting || actionMemberId === member.id;

                return (
                  <tr key={member.id}>
                    <td className="px-4 py-3 text-[var(--foreground)]">
                      {isEditing ? (
                        <Input
                          value={edit.name}
                          onChange={(event) =>
                            setEdit((prev) =>
                              prev ? { ...prev, name: event.target.value } : prev,
                            )
                          }
                          disabled={isBusy}
                        />
                      ) : (
                        member.name ?? "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-[var(--muted)]">{member.email}</td>
                    <td className="px-4 py-3">
                      {isEditing ? (
                        <select
                          value={edit.roleId}
                          onChange={(event) =>
                            setEdit((prev) =>
                              prev
                                ? { ...prev, roleId: event.target.value }
                                : prev,
                            )
                          }
                          className="h-9 w-full rounded-md border border-[var(--border)] bg-[var(--card)] px-2 text-sm"
                          disabled={isBusy}
                        >
                          {roles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <MemberRoleBadge
                          slug={member.role.slug}
                          name={member.role.name}
                        />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <MemberStatusBadge
                        status={member.status}
                        isActive={member.isActive}
                      />
                    </td>
                    {showActions ? (
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          {isEditing ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => void handleSaveEdit()}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() => setEdit(null)}
                              >
                                Cancel
                              </Button>
                            </>
                          ) : rackCentre ? (
                            <details className="row-menu">
                              <summary>Actions</summary>
                              <div>
                                <button
                                  type="button"
                                  disabled={isBusy || isDisabled}
                                  onClick={() =>
                                    setEdit({
                                      memberId: member.id,
                                      name: member.name ?? "",
                                      roleId: member.role.id,
                                    })
                                  }
                                >
                                  Edit role
                                </button>
                                {isDisabled ? (
                                  <button
                                    type="button"
                                    disabled={isBusy || isSelf}
                                    onClick={() => void handleEnable(member.id)}
                                  >
                                    Enable
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy || isSelf}
                                    onClick={() => void handleDisable(member.id)}
                                  >
                                    Disable
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy || isDisabled || isSelf}
                                  onClick={() => void handleResetPassword(member.id)}
                                >
                                  Reset password
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || isSelf}
                                  onClick={() => setRemoveTarget(member)}
                                >
                                  Remove
                                </button>
                              </div>
                            </details>
                          ) : (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={isBusy || isDisabled}
                                onClick={() =>
                                  setEdit({
                                    memberId: member.id,
                                    name: member.name ?? "",
                                    roleId: member.role.id,
                                  })
                                }
                              >
                                Edit role
                              </Button>
                              {isDisabled ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  disabled={isBusy || isSelf}
                                  onClick={() => void handleEnable(member.id)}
                                >
                                  Enable
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={isBusy || isSelf}
                                  onClick={() => void handleDisable(member.id)}
                                >
                                  Disable
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={isBusy || isDisabled || isSelf}
                                onClick={() => void handleResetPassword(member.id)}
                              >
                                Reset password
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={isBusy || isSelf}
                                onClick={() => setRemoveTarget(member)}
                              >
                                Remove
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={removeTarget !== null}
        onClose={() => setRemoveTarget(null)}
        title="Remove member"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--muted)]">
            Are you sure you want to remove{" "}
            <strong className="text-[var(--foreground)]">
              {removeTarget?.name ?? removeTarget?.email}
            </strong>{" "}
            from your organization? Their global account will be preserved, but
            they will lose access to this organization.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setRemoveTarget(null)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              loading={submitting}
              disabled={submitting}
              onClick={() => void handleRemove()}
            >
              Remove member
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export { InviteStatusBadge, MemberRoleBadge };
