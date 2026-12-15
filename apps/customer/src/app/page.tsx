"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";
import {
  fetchEnrollments,
  formatPoints,
  PortalApiError,
  updateEnrollmentSubscription,
  type PortalEnrollmentSummary,
} from "@/lib/portalApi";
import { PortalHeader } from "@/components/PortalHeader";
import { ColdStartNotice } from "@/components/ColdStartNotice";
import { SubscriptionToggle } from "@/components/SubscriptionToggle";

export default function EnrolledBusinessesPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [enrollments, setEnrollments] = useState<PortalEnrollmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [busyBusinessId, setBusyBusinessId] = useState<string | null>(null);
  const [bulkUnsubBusy, setBulkUnsubBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadEnrollments = useCallback(
    async (accessToken: string) => {
      setError(null);
      setNeedsVerification(false);
      try {
        const list = await fetchEnrollments(accessToken);
        setEnrollments(list);
      } catch (err) {
        if (err instanceof PortalApiError) {
          if (err.status === 401) {
            router.replace("/login");
            return;
          }
          if (err.status === 403) {
            setNeedsVerification(true);
            return;
          }
          setError(err.message);
        } else {
          setError("Could not load your enrolled businesses. Please try again.");
        }
      } finally {
        setLoading(false);
      }
    },
    [router],
  );

  useEffect(() => {
    let active = true;

    async function init() {
      const {
        data: { session },
      } = await getSupabaseClient().auth.getSession();

      if (!active) return;

      if (!session) {
        router.replace("/login");
        return;
      }

      setToken(session.access_token);
      setUserEmail(session.user.email ?? null);
      await loadEnrollments(session.access_token);
    }

    init();
    return () => {
      active = false;
    };
  }, [loadEnrollments, router]);

  async function handleToggleSubscription(
    businessId: string,
    businessName: string,
    nextOptIn: boolean,
  ) {
    if (!token) return;
    setBusyBusinessId(businessId);
    setError(null);
    setFeedback(null);

    try {
      const updated = await updateEnrollmentSubscription(token, businessId, nextOptIn);
      setEnrollments((prev) =>
        prev.map((item) =>
          item.businessId === businessId
            ? {
                ...item,
                emailOptIn: updated.emailOptIn,
                unsubscribedAt: updated.unsubscribedAt,
              }
            : item,
        ),
      );
      setFeedback(
        updated.emailOptIn
          ? `Re-subscribed to email campaigns from ${businessName}.`
          : `Cancelled email campaigns from ${businessName}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update your email subscription.",
      );
    } finally {
      setBusyBusinessId(null);
    }
  }

  async function handleUnsubscribeAll() {
    if (!token) return;
    const activeSubs = enrollments.filter((e) => e.emailOptIn);
    if (activeSubs.length === 0) return;

    setBulkUnsubBusy(true);
    setError(null);
    setFeedback(null);

    try {
      const results = await Promise.all(
        activeSubs.map((e) => updateEnrollmentSubscription(token, e.businessId, false)),
      );
      const byId = new Map(results.map((r) => [r.businessId, r]));
      setEnrollments((prev) =>
        prev.map((item) => {
          const updated = byId.get(item.businessId);
          return updated
            ? {
                ...item,
                emailOptIn: updated.emailOptIn,
                unsubscribedAt: updated.unsubscribedAt,
              }
            : item;
        }),
      );
      setFeedback(
        `Cancelled promotional emails from all ${activeSubs.length} subscribed businesses.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not unsubscribe from all businesses.",
      );
    } finally {
      setBulkUnsubBusy(false);
    }
  }

  const totalPoints = enrollments.reduce((sum, e) => sum + e.pointsBalance, 0);
  const activeEmailCount = enrollments.filter((e) => e.emailOptIn).length;

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      <PortalHeader userEmail={userEmail} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-pop">
              Your Memberships
            </p>
            <h1 className="display mt-1 text-3xl text-ink">Enrolled Businesses</h1>
            <p className="mt-1 text-sm text-muted">
              Manage your email campaign subscriptions and check your loyalty points and
              rewards at each business.
            </p>
          </div>
        </div>

        {!loading && !needsVerification && enrollments.length > 0 && (
          <section
            aria-label="Membership summary"
            className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3"
          >
            <div className="rounded-[var(--radius-container)] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
              <p className="text-xs font-medium text-muted">Enrolled businesses</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-ink">
                {enrollments.length}
              </p>
            </div>
            <div className="rounded-[var(--radius-container)] border border-line bg-surface p-4 shadow-[var(--shadow-card)]">
              <p className="text-xs font-medium text-muted">Total loyalty points</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-ink">
                {formatPoints(totalPoints)}
              </p>
            </div>
            <div className="rounded-[var(--radius-container)] border border-line bg-surface p-4 shadow-[var(--shadow-card)] flex items-end justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-muted">Active email subscriptions</p>
                <p className="mt-1 font-mono text-2xl font-semibold text-ink">
                  {activeEmailCount}{" "}
                  <span className="text-sm font-normal text-muted">
                    of {enrollments.length}
                  </span>
                </p>
              </div>
              {activeEmailCount >= 2 && (
                <button
                  type="button"
                  disabled={bulkUnsubBusy}
                  onClick={handleUnsubscribeAll}
                  className="rounded-[var(--radius-control)] border border-line-strong px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger-soft disabled:opacity-50 cursor-pointer"
                >
                  {bulkUnsubBusy ? "Updating..." : "Unsubscribe all"}
                </button>
              )}
            </div>
          </section>
        )}

        {feedback && (
          <div
            role="status"
            className="mt-6 rounded-[var(--radius-control)] border border-success/30 bg-success-soft px-4 py-3 text-sm text-success"
          >
            {feedback}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-[var(--radius-control)] border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {error}
          </div>
        )}

        {loading ? (
          <>
            <ColdStartNotice loading={loading} />
            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-48 animate-pulse rounded-[var(--radius-container)] border border-line bg-surface p-5"
                />
              ))}
            </div>
          </>
        ) : needsVerification ? (
          <div className="mt-8 rounded-[var(--radius-container)] border border-warning/40 bg-warning-soft p-6">
            <h2 className="display text-xl text-ink">Verify your email address</h2>
            <p className="mt-2 text-sm text-ink/90">
              Please click the verification link we sent to{" "}
              <strong>{userEmail ?? "your inbox"}</strong>. Once verified, refresh this
              page to see all businesses linked to your email.
            </p>
          </div>
        ) : enrollments.length === 0 ? (
          <div className="mt-8 rounded-[var(--radius-container)] border border-line bg-surface p-8 text-center shadow-[var(--shadow-card)]">
            <h2 className="display text-xl text-ink">No business memberships yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              When you sign up with a business on DireConnect using{" "}
              <strong className="font-medium text-ink">{userEmail}</strong>, it will
              appear here automatically so you can manage your emails and track loyalty
              points.
            </p>
            <Link
              href="/explore"
              className="mt-5 inline-flex items-center justify-center rounded-[var(--radius-control)] bg-accent px-4 py-2 text-xs font-medium text-accent-ink transition hover:bg-accent-hover"
            >
              Explore businesses →
            </Link>
          </div>
        ) : (
          <section
            aria-label="Enrolled businesses list"
            className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2"
          >
            {enrollments.map((item) => (
              <article
                key={item.customerId}
                className="animate-[rise_380ms_ease-out_both] flex flex-col justify-between rounded-[var(--radius-container)] border border-line bg-surface p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-float)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="display text-xl text-ink">
                        <Link
                          href={`/businesses/${item.businessId}`}
                          className="hover:text-pop transition"
                        >
                          {item.business.name}
                        </Link>
                      </h2>
                      {item.business.description && (
                        <p className="mt-1 line-clamp-2 text-sm text-muted">
                          {item.business.description}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 rounded-[var(--radius-control)] bg-reward px-3 py-1.5 text-right text-pop-ink">
                      <span className="block font-mono text-lg font-semibold leading-none">
                        {formatPoints(item.pointsBalance)}
                      </span>
                      <span className="mt-0.5 block text-[10px] uppercase tracking-wider opacity-90">
                        pts
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-muted">
                    <span>
                      {item.activeRewardsCount === 1
                        ? "1 reward available"
                        : `${item.activeRewardsCount} rewards available`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Enrolled {new Date(item.enrolledAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="mt-5 space-y-3 border-t border-line pt-4">
                  <SubscriptionToggle
                    businessName={item.business.name}
                    emailOptIn={item.emailOptIn}
                    busy={busyBusinessId === item.businessId}
                    compact
                    onToggle={(nextOptIn) =>
                      handleToggleSubscription(
                        item.businessId,
                        item.business.name,
                        nextOptIn,
                      )
                    }
                  />

                  <Link
                    href={`/businesses/${item.businessId}`}
                    className="inline-flex w-full items-center justify-center rounded-[var(--radius-control)] border border-line bg-sunken px-3.5 py-2 text-xs font-medium text-ink transition hover:border-line-strong hover:bg-accent-soft"
                  >
                    View points &amp; rewards →
                  </Link>
                </div>
              </article>
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
