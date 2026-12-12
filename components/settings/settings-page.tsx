"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useState } from "react";

import { IdentitySettingsPanel } from "@/components/rack-centre/identity/identity-settings-panel";
import { HseSettingsPanel } from "@/components/rack-centre/hse/hse-settings-panel";
import { RackCentreScreen } from "@/components/rack-centre/screen";
import { useRackCentreVisual } from "@/components/rack-centre/visual";
import { AccountSecurityPanel } from "@/components/settings/account-security-panel";
import { BranchSettingsIndex } from "@/components/settings/branch-settings-index";
import { FeatureFlagsPanel } from "@/components/settings/feature-flags-panel";
import { OrgSettingsForm } from "@/components/settings/org-settings-form";
import { TeamPanel } from "@/components/settings/team-panel";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { cn } from "@/lib/utils/cn";

type SettingsTab = "account" | "organization" | "team" | "branches" | "features";

export function SettingsPage() {
  const rackCentre = useRackCentreVisual();
  const { data: session } = useSession();
  const permissions = session?.user?.permissions ?? [];

  const canEditOrg = permissions.includes(PERMISSIONS.USER_MANAGE);
  const canManageTeam = permissions.includes(PERMISSIONS.USER_MANAGE);
  const canManageBranches = permissions.includes(PERMISSIONS.BRANCH_MANAGE);
  const canManageFlags = permissions.includes(PERMISSIONS.USER_MANAGE);

  const tabs: Array<{ id: SettingsTab; label: string; visible: boolean }> = [
    { id: "account", label: "Account", visible: true },
    { id: "organization", label: "Organization", visible: true },
    { id: "team", label: "Team", visible: canManageTeam },
    { id: "branches", label: "Branches", visible: canManageBranches },
    { id: "features", label: "Feature flags", visible: canManageFlags },
  ];

  const visibleTabs = tabs.filter((tab) => tab.visible);
  const [activeTab, setActiveTab] = useState<SettingsTab>(
    visibleTabs[0]?.id ?? "organization",
  );
  const [rackSection, setRackSection] = useState<
    "account" | "organization" | "people" | "locations" | "arrival" | "system"
  >("account");

  const detail = (
    <>
      {activeTab === "account" ? <AccountSecurityPanel /> : null}

      {activeTab === "organization" ? (
        <OrgSettingsForm canEdit={canEditOrg} />
      ) : null}

      {activeTab === "team" && canManageTeam ? <TeamPanel /> : null}

      {activeTab === "branches" && canManageBranches ? (
        <BranchSettingsIndex />
      ) : null}

      {activeTab === "features" && canManageFlags ? (
        <FeatureFlagsPanel />
      ) : null}
    </>
  );

  if (rackCentre) {
    const sections: Array<{
      id: typeof rackSection;
      label: string;
      hint: string;
      visible: boolean;
    }> = [
      { id: "account", label: "Account", hint: "Sign-in and security", visible: true },
      { id: "organization", label: "Organization", hint: "Workspace name and details", visible: true },
      { id: "people", label: "People", hint: "Who can use this workspace", visible: canManageTeam },
      { id: "locations", label: "Locations", hint: "Sites used for visits", visible: canManageBranches },
      {
        id: "arrival",
        label: "Arrival requirements",
        hint: "Induction and identity before entry",
        visible: true,
      },
      { id: "system", label: "System", hint: "Feature flags", visible: canManageFlags },
    ];
    return (
      <RackCentreScreen
        section="Settings"
        title="Settings"
        description="Account, workspace, people, and the checks required before a visitor arrives."
      >
        <div className="rc-library">
          <nav aria-label="Settings sections">
            <p className="section-label">Workspace</p>
            {sections
              .filter((section) => section.visible)
              .map((section) => (
                <button
                  key={section.id}
                  type="button"
                  className={rackSection === section.id ? "catalog-item is-active" : "catalog-item"}
                  onClick={() => setRackSection(section.id)}
                >
                  <span>
                    <strong>{section.label}</strong>
                    <small>{section.hint}</small>
                  </span>
                </button>
              ))}
          </nav>
          <section id="settings-detail" className="panel settings-detail">
            <div key={rackSection} className="rc-panel-swap">
            {rackSection === "account" ? <AccountSecurityPanel /> : null}
            {rackSection === "organization" ? <OrgSettingsForm canEdit={canEditOrg} /> : null}
            {rackSection === "people" && canManageTeam ? <TeamPanel /> : null}
            {rackSection === "locations" && canManageBranches ? <BranchSettingsIndex /> : null}
            {rackSection === "arrival" ? (
              <div className="arrival-policy">
                <h2>Visitor arrival policy</h2>
                <p>What must be true before a visitor can be issued a QR and checked in.</p>
                <IdentitySettingsPanel canEdit={canEditOrg} />
                <HseSettingsPanel canEdit={canEditOrg} />
              </div>
            ) : null}
            {rackSection === "system" && canManageFlags ? <FeatureFlagsPanel /> : null}
            </div>
          </section>
        </div>
      </RackCentreScreen>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Configure organization policies, branch overrides, and feature flags
        </p>
        {canManageTeam ? (
          <p className="mt-2 text-sm">
            <Link
              href="/settings/invites"
              className="font-medium text-[var(--foreground)] underline-offset-2 hover:underline"
            >
              Manage team invitations
            </Link>
            {" · "}
            <Link
              href="/settings/users"
              className="font-medium text-[var(--foreground)] underline-offset-2 hover:underline"
            >
              Manage organization users
            </Link>
          </p>
        ) : null}
      </div>

      {visibleTabs.length > 1 ? (
        <nav
          className="flex gap-1 border-b border-[var(--border)]"
          aria-label="Settings sections"
        >
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
                activeTab === tab.id
                  ? "border-[var(--foreground)] text-[var(--foreground)]"
                  : "border-transparent text-[var(--muted)] hover:text-[var(--foreground)]",
              )}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      ) : null}

      {detail}
    </div>
  );
}
