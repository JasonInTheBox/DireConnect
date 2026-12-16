"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/ui/brand";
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

  const portal = (process.env.NEXT_PUBLIC_CUSTOMER_PORTAL_URL || "/customer").replace(/\/+$/, "");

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

            <div className="space-y-3 text-center">
              <h2 className="font-semibold text-ink">Verify your email to subscribe</h2>
              <p className="text-sm text-muted">
                Sign in or create an account in the customer portal. Confirm your email,
                then select promotional emails when you join. Already a member? You can
                turn on emails in your subscription settings.
              </p>
              <a
                className="inline-block font-medium text-ink underline underline-offset-4"
                href={`${portal}/explore/${encodeURIComponent(business.id)}`}
              >
                Continue to the customer portal
              </a>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
