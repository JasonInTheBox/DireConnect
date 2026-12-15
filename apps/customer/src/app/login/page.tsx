"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { error: signInError } = await getSupabaseClient().auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      const safeNext =
        nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/";
      router.replace(safeNext);
    } catch {
      setError("Could not sign in right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="paper-auth min-h-screen flex flex-col bg-canvas">
      <div className="airmail-edge h-1.5 w-full" aria-hidden="true" />
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/explore">
          <BrandMark size="sm" />
        </Link>
        <ThemeToggle />
      </div>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="animate-[rise_380ms_ease-out_both] w-full max-w-md rounded-[var(--radius-container)] border border-line bg-surface p-6 sm:p-8 shadow-[var(--shadow-float)]">
          <p className="text-xs font-semibold uppercase tracking-wider text-pop">
            Customer Portal
          </p>
          <h1 className="display mt-1 text-2xl text-ink">Sign in to your account</h1>
          <p className="mt-2 text-sm text-muted">
            View the businesses you&apos;re enrolled in, manage email subscriptions, and
            track your loyalty points.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-[var(--radius-control)] border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-ink">
                Email address
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 block w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-ink">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                className="mt-1.5 block w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-accent"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-[var(--radius-control)] bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            New to DireConnect?{" "}
            <Link
              href="/signup"
              className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:text-pop"
            >
              Create a customer account
            </Link>
          </p>
          <p className="mt-3 text-center text-xs text-muted">
            <Link
              href="/explore"
              className="font-medium text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
            >
              Browse the public business directory →
            </Link>
          </p>
          <p className="mt-2 text-center text-xs text-muted">
            Are you a business owner?{" "}
            <a
              href="/business/login"
              className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:text-pop"
            >
              Log in here
            </a>
          </p>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas text-sm text-muted">
          Loading...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
