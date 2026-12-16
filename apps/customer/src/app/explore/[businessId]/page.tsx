"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";
import {
  enrollInBusiness,
  fetchDirectoryBusinessDetail,
  fetchEnrollments,
  formatPoints,
  PortalApiError,
  type DirectoryBusinessDetail,
} from "@/lib/portalApi";
import { PortalHeader } from "@/components/PortalHeader";

export default function ExploreBusinessDetailPage() {
  const router = useRouter();
  const params = useParams<{ businessId: string }>();
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";

  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [alreadyEnrolled, setAlreadyEnrolled] = useState(false);
  const [enrolledPoints, setEnrolledPoints] = useState<number | null>(null);

  const [detail, setDetail] = useState<DirectoryBusinessDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [emailOptIn, setEmailOptIn] = useState(false);
  const [enrolling, setEnrolling] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!businessId) {
        setError("Invalid business ID.");
        setLoading(false);
        return;
      }

      try {
        const [bizData, sessionRes] = await Promise.all([
          fetchDirectoryBusinessDetail(businessId),
          getSupabaseClient().auth.getSession(),
        ]);

        if (!active) return;
        setDetail(bizData);

        const session = sessionRes.data.session;
        if (session) {
          setToken(session.access_token);
          setUserEmail(session.user.email ?? null);
          try {
            const enrollments = await fetchEnrollments(session.access_token);
            if (!active) return;
            const match = enrollments.find((e) => e.businessId === businessId);
            setAlreadyEnrolled(Boolean(match));
            setEnrolledPoints(match ? match.pointsBalance : null);
          } catch {
            // Unverified email or transient error; still allow viewing storefront.
          }
        }
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof PortalApiError
            ? err.message
            : "Could not load this business right now.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [businessId]);

  async function handleEnroll() {
    if (!token || !detail) return;
    setEnrolling(true);
    setError(null);

    try {
      await enrollInBusiness(token, detail.business.id, { emailOptIn });
      router.push(`/businesses/${detail.business.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not complete enrollment. Please try again.",
      );
      setEnrolling(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      <PortalHeader userEmail={userEmail} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <Link
          href="/explore"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition"
        >
          <span aria-hidden="true">←</span>
          <span>Back to Explore</span>
        </Link>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-control)] border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-6 space-y-5">
            <div className="h-44 animate-pulse rounded-[var(--radius-container)] border border-line bg-surface" />
            <div className="h-52 animate-pulse rounded-[var(--radius-container)] border border-line bg-surface" />
          </div>
        ) : detail ? (
          <div className="mt-5 space-y-6">
            {/* Business Header Card */}
            <section className="animate-[rise_380ms_ease-out_both] rounded-[var(--radius-container)] border border-line bg-surface p-6 sm:p-8 shadow-[var(--shadow-card)]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {detail.business.category && (
                      <span className="rounded-full bg-sunken px-3 py-0.5 text-xs font-medium text-ink">
                        {detail.business.category}
                      </span>
                    )}
                    {detail.business.location && (
                      <span className="text-xs text-muted">
                        {detail.business.location}
                      </span>
                    )}
                  </div>
                  <h1 className="display mt-2 text-3xl sm:text-4xl text-ink">
                    {detail.business.name}
                  </h1>
                  {detail.business.description && (
                    <p className="mt-3 max-w-2xl text-sm text-muted">
                      {detail.business.description}
                    </p>
                  )}
                  {detail.business.website && (
                    <a
                      href={detail.business.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-block text-xs font-medium text-pop underline underline-offset-4 hover:text-pop-strong"
                    >
                      Visit website ↗
                    </a>
                  )}
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Public Rewards Preview */}
              <section
                aria-label="Rewards offered"
                className="lg:col-span-2 rounded-[var(--radius-container)] border border-line bg-surface p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="display text-xl text-ink">Point Rewards Offered</h2>
                  <span className="text-xs text-muted">
                    {detail.rewards.length}{" "}
                    {detail.rewards.length === 1 ? "reward" : "rewards"}
                  </span>
                </div>

                {detail.rewards.length === 0 ? (
                  <p className="mt-4 rounded-[var(--radius-control)] bg-sunken px-4 py-6 text-center text-sm text-muted">
                    {detail.business.name} hasn&apos;t published any point rewards yet.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-3">
                    {detail.rewards.map((reward) => (
                      <li
                        key={reward.id}
                        className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-canvas/60 p-4"
                      >
                        <div>
                          <h3 className="font-semibold text-ink">{reward.title}</h3>
                          {reward.description && (
                            <p className="mt-0.5 text-sm text-muted">
                              {reward.description}
                            </p>
                          )}
                          {(reward.expiresAt ||
                            reward.maxRedemptionsPerCustomer ||
                            reward.exclusions ||
                            reward.terms) && (
                            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                              {reward.expiresAt && (
                                <span>
                                  Ends {new Date(reward.expiresAt).toLocaleDateString()}
                                </span>
                              )}
                              {reward.maxRedemptionsPerCustomer && (
                                <span>
                                  Limit {reward.maxRedemptionsPerCustomer} per customer
                                </span>
                              )}
                              {reward.exclusions && (
                                <span>Exclusions: {reward.exclusions}</span>
                              )}
                              {reward.terms && <span>Terms: {reward.terms}</span>}
                            </div>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full bg-reward px-3 py-1 font-mono text-xs font-semibold text-pop-ink">
                          {formatPoints(reward.pointsRequired)} pts
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Enrollment Box */}
              <aside className="rounded-[var(--radius-container)] border border-line bg-surface p-6 shadow-[var(--shadow-card)] h-fit">
                <h2 className="display text-xl text-ink">Membership</h2>

                {alreadyEnrolled ? (
                  <div className="mt-3 space-y-4">
                    <p className="text-sm text-muted">
                      You&apos;re already enrolled with {detail.business.name}.
                    </p>
                    {enrolledPoints !== null && (
                      <div className="rounded-[var(--radius-control)] bg-reward px-4 py-3 text-pop-ink">
                        <span className="block text-[10px] uppercase tracking-wider opacity-85">
                          Your Balance
                        </span>
                        <span className="font-mono text-2xl font-semibold">
                          {formatPoints(enrolledPoints)} pts
                        </span>
                      </div>
                    )}
                    <Link
                      href={`/businesses/${detail.business.id}`}
                      className="inline-flex w-full items-center justify-center rounded-[var(--radius-control)] bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:bg-accent-hover"
                    >
                      Open your loyalty card &amp; claim →
                    </Link>
                  </div>
                ) : token ? (
                  <div className="mt-3 space-y-4">
                    <p className="text-sm text-muted">
                      Enroll to track your loyalty points and manage email preferences for{" "}
                      {detail.business.name}. You&apos;ll start at 0 points until your
                      first qualifying action, and the business will be notified of your
                      enrollment.
                    </p>

                    <label className="flex items-start gap-2.5 text-xs text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={emailOptIn}
                        onChange={(e) => setEmailOptIn(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-line-strong"
                      />
                      <span>
                        Also subscribe to promotional email campaigns from{" "}
                        {detail.business.name} (you can cancel anytime).
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={enrolling}
                      onClick={handleEnroll}
                      className="w-full rounded-[var(--radius-control)] bg-reward px-4 py-2.5 text-sm font-medium text-pop-ink transition hover:bg-reward-deep disabled:opacity-50 cursor-pointer"
                    >
                      {enrolling ? "Enrolling..." : `Enroll in ${detail.business.name}`}
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 space-y-3">
                    <p className="text-sm text-muted">
                      Sign in or create a free customer account to enroll in{" "}
                      {detail.business.name} and start earning points.
                    </p>
                    <Link
                      href={`/login?next=/explore/${detail.business.id}`}
                      className="inline-flex w-full items-center justify-center rounded-[var(--radius-control)] bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition hover:bg-accent-hover"
                    >
                      Sign in to enroll
                    </Link>
                    <Link
                      href="/signup"
                      className="inline-flex w-full items-center justify-center rounded-[var(--radius-control)] border border-line bg-sunken px-4 py-2.5 text-sm font-medium text-ink transition hover:border-line-strong"
                    >
                      Create customer account
                    </Link>
                  </div>
                )}
              </aside>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
