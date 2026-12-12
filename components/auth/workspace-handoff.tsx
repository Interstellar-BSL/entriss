"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

import { LoadingState } from "@/components/shared/loading-state";
import { resolvePostLoginPath } from "@/lib/auth/post-login-path";

/**
 * Shown when the login page already has a session.
 * A server redirect() during a client refresh unmounts this page and leaves
 * the auth background in place. Replacing the route from the client keeps a
 * visible state until the workspace renders.
 */
export function WorkspaceHandoff() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const started = useRef(false);
  const callbackUrl = resolvePostLoginPath(searchParams.get("callbackUrl"));

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    router.replace(callbackUrl);
  }, [callbackUrl, router]);

  return <LoadingState label="Opening your workspace…" />;
}
