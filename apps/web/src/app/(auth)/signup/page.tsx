"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { SignupClosedNotice } from "@/components/auth/signup-closed-notice";
import { Button, buttonClasses } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { FormError } from "@/components/ui/state";
import { authErrorMessage, validateResetEmail } from "@/lib/account";
import { focusFirstInvalid } from "@/lib/forms";
import { isSignupDisabledError, SIGNUP_CLOSED_TITLE } from "@/lib/signupStatus";
import { supabase } from "@/lib/supabase";
import { useApiWarmup } from "@/lib/useApiWarmup";
import { useSignupStatus } from "@/lib/useSignupStatus";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkInbox, setCheckInbox] = useState(false);
  const [closedByError, setClosedByError] = useState(false);
  const signupStatus = useSignupStatus();

  useApiWarmup();

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (data.session) {
          router.replace("/businesses");
        }
      })
      .catch(() => undefined);
  }, [router]);

  async function handleSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;

    const nextErrors: { email?: string; password?: string } = {
      ...validateResetEmail(email),
    };
    if (!password) {
      nextErrors.password = "Choose a password.";
    } else if (password.length < 6) {
      nextErrors.password = "Use at least 6 characters.";
    }
    setErrors(nextErrors);
    setFormError(null);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalid(form);
      return;
    }

    setSubmitting(true);
    let data: { session: unknown } | null = null;
    let error: { message?: string; code?: string } | null = null;
    try {
      ({ data, error } = await supabase.auth.signUp({ email: email.trim(), password }));
    } catch {
      setFormError("Could not create your account. Check your connection and try again.");
      return;
    } finally {
      setSubmitting(false);
    }

    if (error) {
      if (isSignupDisabledError(error)) {
        setClosedByError(true);
        return;
      }
      setFormError(authErrorMessage(error, "Could not create your account. Try again."));
      return;
    }

    // With email confirmation off, Supabase signs the user in straight away.
    if (data?.session) {
      router.replace("/businesses");
      return;
    }

    setCheckInbox(true);
  }

  if (checkInbox) {
    return (
      <AuthCard
        title="Check your inbox"
        subtitle={`We sent a confirmation link to ${email.trim()}. Confirm your email before sending campaigns.`}
      >
        <Link href="/login" className={buttonClasses({ variant: "primary", className: "w-full" })}>
          Go to log in
        </Link>
      </AuthCard>
    );
  }

  if (!closedByError && signupStatus === "checking") {
    return (
      <AuthCard title="Create account">
        <p role="status" className="text-sm text-muted">
          Checking whether sign-up is open…
        </p>
      </AuthCard>
    );
  }

  if (signupStatus === "closed" || closedByError) {
    return (
      <AuthCard title={SIGNUP_CLOSED_TITLE}>
        <div className="space-y-4">
          <SignupClosedNotice focusOnMount={closedByError} />
          <Link href="/login" className={buttonClasses({ variant: "primary", className: "w-full" })}>
            Go to log in
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create account"
      subtitle="Start managing your businesses and customer promotions."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-accent hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSignup} noValidate className="space-y-4">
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
          autoComplete="new-password"
          placeholder="Choose a password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={errors.password}
        />

        {formError ? <FormError message={formError} /> : null}

        <Button type="submit" variant="primary" loading={submitting} className="w-full">
          Create account
        </Button>
      </form>
    </AuthCard>
  );
}
