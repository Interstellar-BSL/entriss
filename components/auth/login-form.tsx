"use client";

import Link from "next/link";
import { getSession, signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolvePostLoginPath } from "@/lib/auth/post-login-path";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = resolvePostLoginPath(searchParams.get("callbackUrl"));
  const resetSuccess = searchParams.get("reset") === "success";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submitLockRef = useRef(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitLockRef.current || loading) {
      return;
    }

    setError(null);
    submitLockRef.current = true;
    setLoading(true);

    let leaving = false;

    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (!result?.ok || result.error) {
        setError(
          !result?.error || result.error === "CredentialsSignin"
            ? "Invalid email or password. Please try again."
            : result.error,
        );
        return;
      }

      const session = await getSession();
      if (!session?.user?.id) {
        setError("Sign-in could not start your session. Please try again.");
        return;
      }

      // The session cookie and the client session are both ready.
      // router.refresh() on this page used to throw a server redirect and
      // leave only the login background. Replace the route once the session exists.
      leaving = true;
      router.replace(callbackUrl);
    } catch {
      setError("Sign in failed. Please try again.");
    } finally {
      if (!leaving) {
        submitLockRef.current = false;
        setLoading(false);
      }
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm font-medium text-[var(--foreground)]">
          Email
        </label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          required
          disabled={loading}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@company.com"
          className="transition-shadow duration-200"
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="password" className="text-sm font-medium text-[var(--foreground)]">
          Password
        </label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          disabled={loading}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter your password"
          className="transition-shadow duration-200"
        />
      </div>

      {resetSuccess ? (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Your password was reset successfully. Sign in with your new password.
        </p>
      ) : null}

      {error ? (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-200">
          {error}
        </p>
      ) : null}

      <Button type="submit" className="w-full" size="lg" loading={loading} disabled={loading}>
        {loading ? "Signing in…" : "Sign in"}
      </Button>

      <p className="text-center text-sm">
        <Link
          href="/forgot-password"
          className="font-medium text-[var(--foreground)] hover:underline"
        >
          Forgot password?
        </Link>
      </p>

      <p className="text-center text-sm text-[var(--muted)]">
        New organization?{" "}
        <a href="/request-access" className="font-medium text-[var(--foreground)] hover:underline">
          Request access
        </a>
      </p>
    </form>
  );
}
