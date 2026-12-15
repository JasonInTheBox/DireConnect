"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { FormError } from "@/components/ui/state";
import { authErrorMessage, isWrongPassword } from "@/lib/account";
import { focusFirstInvalid } from "@/lib/forms";
import { safeNextPath } from "@/lib/navigation";
import { INVITE_MAILTO } from "@/lib/signupStatus";
import { supabase } from "@/lib/supabase";
import { useApiWarmup } from "@/lib/useApiWarmup";
import { useSignupStatus } from "@/lib/useSignupStatus";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const signupStatus = useSignupStatus();

  useApiWarmup();

  function postLoginTarget() {
    if (typeof window === "undefined") {
      return "/businesses";
    }
    return safeNextPath(new URLSearchParams(window.location.search).get("next"));
  }

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (data.session) {
          router.replace(postLoginTarget());
        }
      })
      .catch(() => undefined);
  }, [router]);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;

    const nextErrors: { email?: string; password?: string } = {};
    if (!email.trim()) nextErrors.email = "Enter your email address.";
    if (!password) nextErrors.password = "Enter your password.";
    setErrors(nextErrors);
    setFormError(null);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalid(form);
      return;
    }

    setSubmitting(true);
    let error: unknown = null;
    try {
      ({ error } = await supabase.auth.signInWithPassword({ email: email.trim(), password }));
    } catch {
      setSubmitting(false);
      setFormError("Could not log in. Check your connection and try again.");
      return;
    }

    if (error) {
      setSubmitting(false);
      setFormError(
        isWrongPassword(error)
          ? "That email and password don’t match an account. Check both and try again."
          : authErrorMessage(error, "Could not log in. Try again."),
      );
      return;
    }

    router.replace(postLoginTarget());
  }

  return (
    <AuthCard
      title="Log in"
      subtitle="Log in to your businesses and campaigns."
      footer={
        <div className="space-y-2">
          {signupStatus === "closed" ? (
            <p>
              No account yet?{" "}
              <a
                href={INVITE_MAILTO}
                className="font-medium text-accent underline underline-offset-4"
              >
                Ask for an invite
              </a>
            </p>
          ) : signupStatus === "open" ? (
            <p>
              Don’t have an account?{" "}
              <Link href="/signup" className="font-medium text-accent hover:underline">
                Sign up
              </Link>
            </p>
          ) : null}
          <p>
            Are you a customer?{" "}
            <a
              href="/customer/login"
              className="font-medium text-accent underline underline-offset-4 hover:text-pop"
            >
              Log in here
            </a>
          </p>
        </div>
      }
    >
      <form onSubmit={handleLogin} noValidate className="space-y-4">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={errors.email}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />
        <Link
          href="/forgot-password"
          className="inline-flex min-h-10 items-center text-sm font-medium text-accent hover:underline"
        >
          Forgot password?
        </Link>

        {formError ? <FormError message={formError} /> : null}

        <Button type="submit" variant="primary" loading={submitting} className="w-full">
          Log in
        </Button>
      </form>
    </AuthCard>
  );
}
