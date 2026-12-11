"use client";

import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { BrandMark } from "@/components/ui/brand";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/field";
import { FormError } from "@/components/ui/state";
import { apiUrl } from "@/lib/api";
import { pageTitle } from "@/lib/pageTitle";

type PublicBusiness = {
  id: string;
  name: string;
  description?: string | null;
};

export default function PublicSubscribePage() {
  const { businessId } = useParams<{ businessId: string }>();
  const [business, setBusiness] = useState<PublicBusiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [emailOptIn, setEmailOptIn] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setNotFound(false);

    fetch(apiUrl(`/api/public/businesses/${businessId}/subscribe`))
      .then(async (response) => {
        if (!active) return;
        if (response.status === 404) {
          setNotFound(true);
          return;
        }
        if (!response.ok) {
          setLoadError("Could not load this signup form. Try again in a moment.");
          return;
        }
        const data = (await response.json()) as PublicBusiness;
        setBusiness(data);
      })
      .catch(() => {
        if (active) {
          setLoadError("Could not reach the server. Check your connection and try again.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [businessId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: Record<string, string> = {};
    if (!firstName.trim()) nextErrors.firstName = "Enter your first name.";
    if (!email.trim()) {
      nextErrors.email = "Enter your email address.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!emailOptIn) {
      nextErrors.emailOptIn = "Check the box to confirm you want promotional emails.";
    }
    setErrors(nextErrors);
    setFormError(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(apiUrl(`/api/public/businesses/${businessId}/subscribe`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          emailOptIn: true,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setFormError(body?.error ?? "Could not complete signup. Try again.");
        return;
      }
      setSubscribed(true);
    } catch {
      setFormError("Could not reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12">
      <title>{pageTitle(business ? `Subscribe to ${business.name}` : "Subscribe")}</title>
      <main className="w-full max-w-md space-y-6 rounded-container border border-line bg-surface p-6 shadow-card sm:p-8">
        <div className="flex justify-center">
          <BrandMark />
        </div>

        {loading ? (
          <p role="status" className="text-center text-sm text-muted">
            Loading signup form…
          </p>
        ) : notFound ? (
          <div className="space-y-2 text-center">
            <h1 className="text-xl font-semibold text-ink">Signup link not found</h1>
            <p className="text-sm text-muted">
              This link may be outdated or the business is no longer available.
            </p>
          </div>
        ) : loadError ? (
          <FormError message={loadError} />
        ) : subscribed && business ? (
          <div className="space-y-2 text-center">
            <h1 className="text-xl font-semibold text-ink">You’re on the list!</h1>
            <p className="text-sm text-muted">
              Thanks, {firstName.trim()}. You’ll receive promotional emails from{" "}
              <span className="font-medium text-ink">{business.name}</span>. Every email includes a
              one-click unsubscribe link.
            </p>
          </div>
        ) : business ? (
          <>
            <div className="space-y-1 text-center">
              <h1 className="text-xl font-semibold text-ink">{business.name}</h1>
              {business.description ? (
                <p className="text-sm text-muted">{business.description}</p>
              ) : (
                <p className="text-sm text-muted">
                  Join our list for occasional updates and specials.
                </p>
              )}
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="First name"
                  required
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  error={errors.firstName}
                />
                <TextField
                  label="Last name"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  error={errors.lastName}
                />
              </div>
              <TextField
                label="Email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                error={errors.email}
              />
              <div>
                <CheckboxField
                  label={`Yes, I agree to receive promotional emails from ${business.name}.`}
                  hint="You can unsubscribe with one click at any time."
                  checked={emailOptIn}
                  onChange={(event) => setEmailOptIn(event.target.checked)}
                />
                {errors.emailOptIn ? (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    {errors.emailOptIn}
                  </p>
                ) : null}
              </div>

              {formError ? <FormError message={formError} /> : null}

              <Button type="submit" variant="primary" loading={submitting} className="w-full">
                Join email list
              </Button>
            </form>
          </>
        ) : null}
      </main>
    </div>
  );
}
