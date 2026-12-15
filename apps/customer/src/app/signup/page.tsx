"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase";
import { BrandMark } from "@/components/BrandMark";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function SignupPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const normalizedEmail = email.trim();
      const { error: signUpError } = await getSupabaseClient().auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            account_role: "customer",
          },
          emailRedirectTo:
            typeof window !== "undefined" ? `${window.location.origin}/customer` : undefined,
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      setSubmittedEmail(normalizedEmail);
    } catch {
      setError("Could not create your account right now. Please try again.");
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
          {submittedEmail ? (
            <div>
              <span className="inline-flex rounded-full bg-success-soft px-3 py-1 text-xs font-medium text-success">
                Check your inbox
              </span>
              <h1 className="display mt-3 text-2xl text-ink">Verify your email</h1>
              <p className="mt-2 text-sm text-muted">
                We sent a confirmation link to{" "}
                <strong className="font-medium text-ink">{submittedEmail}</strong>. Once
                verified, any businesses where you&apos;ve signed up with this email will
                automatically appear in your portal.
              </p>
              <Link
                href="/login"
                className="mt-6 inline-flex w-full items-center justify-center rounded-[var(--radius-control)] bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:bg-accent-hover"
              >
                Back to sign in
              </Link>
            </div>
          ) : (
            <>
              <p className="text-xs font-semibold uppercase tracking-wider text-pop">
                Customer Portal
              </p>
              <h1 className="display mt-1 text-2xl text-ink">Create your account</h1>
              <p className="mt-2 text-sm text-muted">
                Use the same email address you share with local businesses to see your
                memberships, email preferences, and loyalty points.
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
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="firstName"
                      className="block text-xs font-medium text-ink"
                    >
                      First name
                    </label>
                    <input
                      id="firstName"
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Alex"
                      className="mt-1.5 block w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-accent"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lastName"
                      className="block text-xs font-medium text-ink"
                    >
                      Last name
                    </label>
                    <input
                      id="lastName"
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Rivera"
                      className="mt-1.5 block w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-accent"
                    />
                  </div>
                </div>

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
                    minLength={6}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="mt-1.5 block w-full rounded-[var(--radius-control)] border border-line-strong bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-accent"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-[var(--radius-control)] bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  {loading ? "Creating account..." : "Create customer account"}
                </button>
              </form>

              <p className="mt-6 text-center text-sm text-muted">
                Already have an account?{" "}
                <Link
                  href="/login"
                  className="font-medium text-ink underline decoration-line-strong underline-offset-4 hover:text-pop"
                >
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
