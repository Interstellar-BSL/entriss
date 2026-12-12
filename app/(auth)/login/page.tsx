import { Suspense } from "react";

import { AuthGlassCard, AuthPageHeader } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { WorkspaceHandoff } from "@/components/auth/workspace-handoff";
import { LoadingState } from "@/components/shared/loading-state";
import { getSessionUser } from "@/lib/auth/session";

export default async function LoginPage() {
  const user = await getSessionUser();

  if (user) {
    return (
      <div className="mx-auto w-full max-w-sm">
        <AuthGlassCard>
          <Suspense fallback={<LoadingState label="Opening your workspace…" />}>
            <WorkspaceHandoff />
          </Suspense>
        </AuthGlassCard>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      <AuthPageHeader
        title="Sign in to Entriss"
        subtitle="Visitor management for your organization"
      />

      <AuthGlassCard>
        <Suspense fallback={<LoadingState label="Loading sign in…" />}>
          <LoginForm />
        </Suspense>
      </AuthGlassCard>
    </div>
  );
}
