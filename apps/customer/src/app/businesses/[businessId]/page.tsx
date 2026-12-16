"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";
import {
  cancelRewardClaim,
  claimReward,
  computeRewardProgress,
  fetchEnrollmentDetail,
  formatPoints,
  PortalApiError,
  updateEnrollmentSubscription,
  type PortalEnrollmentDetail,
} from "@/lib/portalApi";
import { PortalHeader } from "@/components/PortalHeader";
import { ColdStartNotice } from "@/components/ColdStartNotice";
import { SubscriptionToggle } from "@/components/SubscriptionToggle";
import { ToastNotice } from "@/components/ToastNotice";

export default function BusinessDetailPage() {
  const router = useRouter();
  const params = useParams<{ businessId: string }>();
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";

  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [detail, setDetail] = useState<PortalEnrollmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [subBusy, setSubBusy] = useState(false);
  const [claimBusyId, setClaimBusyId] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (accessToken: string, targetBusinessId: string) => {
      setError(null);
      try {
        const data = await fetchEnrollmentDetail(accessToken, targetBusinessId);
        setDetail(data);
      } catch (err) {
        if (err instanceof PortalApiError) {
          if (err.status === 401) {
            router.replace(`/login?next=/businesses/${targetBusinessId}`);
            return;
          }
          setError(err.message);
        } else {
          setError("Could not load this business right now. Please try again.");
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
        router.replace(`/login?next=/businesses/${businessId}`);
        return;
      }

      setToken(session.access_token);
      setUserEmail(session.user.email ?? null);
      if (businessId) {
        await loadDetail(session.access_token, businessId);
      } else {
        setError("Invalid business ID.");
        setLoading(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [businessId, loadDetail, router]);

  async function handleToggleSubscription(nextOptIn: boolean) {
    if (!token || !detail) return;
    setSubBusy(true);
    setError(null);
    setFeedback(null);

    try {
      const updated = await updateEnrollmentSubscription(
        token,
        detail.business.id,
        nextOptIn,
      );
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              enrollment: {
                ...prev.enrollment,
                emailOptIn: updated.emailOptIn,
                unsubscribedAt: updated.unsubscribedAt,
              },
            }
          : prev,
      );
      setFeedback(
        updated.emailOptIn
          ? `Re-subscribed to email campaigns from ${detail.business.name}.`
          : `Cancelled email campaigns from ${detail.business.name}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update your email subscription.",
      );
    } finally {
      setSubBusy(false);
    }
  }

  async function handleClaimReward(rewardId: string, rewardTitle: string) {
    if (!token || !detail) return;
    setClaimBusyId(rewardId);
    setError(null);
    setFeedback(null);

    try {
      const result = await claimReward(token, detail.business.id, rewardId);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              availablePoints: result.availablePoints,
              pendingRedemptions: [result.redemption, ...prev.pendingRedemptions],
            }
          : prev,
      );
      setFeedback(
        `Claimed "${rewardTitle}" — show code ${result.redemption.claimCode} at checkout.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not claim this reward.");
    } finally {
      setClaimBusyId(null);
    }
  }

  async function handleCancelClaim(redemptionId: string, pointsCost: number) {
    if (!token || !detail) return;
    setClaimBusyId(redemptionId);
    setError(null);
    setFeedback(null);

    try {
      await cancelRewardClaim(token, detail.business.id, redemptionId);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              availablePoints: Math.min(
                prev.pointsBalance,
                prev.availablePoints + pointsCost,
              ),
              pendingRedemptions: prev.pendingRedemptions.filter(
                (r) => r.id !== redemptionId,
              ),
            }
          : prev,
      );
      setFeedback("Cancelled claim code and released your reserved points.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel this claim.");
    } finally {
      setClaimBusyId(null);
    }
  }

  async function handleCopyCode(claimId: string, claimCode: string) {
    try {
      await navigator.clipboard.writeText(claimCode);
      setCopiedCodeId(claimId);
      setTimeout(() => setCopiedCodeId((curr) => (curr === claimId ? null : curr)), 2000);
    } catch {
      setError("Could not copy claim code.");
    }
  }

  const nextReward = detail?.rewards.find((r) => r.pointsRequired > detail.pointsBalance);

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      <PortalHeader userEmail={userEmail} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition"
        >
          <span aria-hidden="true">←</span>
          <span>All enrolled businesses</span>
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
          <>
            <ColdStartNotice loading={loading} />
            <div className="mt-6 space-y-5">
              <div className="h-44 animate-pulse rounded-[var(--radius-container)] bg-sunken" />
              <div className="h-60 animate-pulse rounded-[var(--radius-container)] bg-surface border border-line" />
            </div>
          </>
        ) : detail ? (
          <div className="mt-5 space-y-6">
            {/* Postmark Loyalty Card */}
            <section
              aria-label="Loyalty card"
              className="overflow-hidden rounded-[var(--radius-container)] bg-gradient-to-br from-reward to-reward-deep p-6 sm:p-8 text-pop-ink shadow-[var(--shadow-float)]"
            >
              <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest opacity-85">
                    Loyalty Membership
                  </p>
                  <h1 className="display mt-1 text-3xl sm:text-4xl text-pop-ink">
                    {detail.business.name}
                  </h1>
                  {detail.business.description && (
                    <p className="mt-2 max-w-xl text-sm opacity-90">
                      {detail.business.description}
                    </p>
                  )}
                  <p className="mt-4 text-xs opacity-80">
                    Member:{" "}
                    {[detail.enrollment.firstName, detail.enrollment.lastName]
                      .filter(Boolean)
                      .join(" ")}{" "}
                    · Since{" "}
                    {new Date(detail.enrollment.enrolledAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="rounded-[var(--radius-control)] bg-black/15 px-5 py-4 backdrop-blur-xs sm:text-right">
                  <span className="block text-xs uppercase tracking-wider opacity-85">
                    Your Points
                  </span>
                  <span className="mt-1 block font-mono text-4xl font-semibold leading-none">
                    {formatPoints(detail.pointsBalance)}
                  </span>
                  <span className="mt-2 block text-xs opacity-90">
                    {nextReward
                      ? `${formatPoints(
                          nextReward.pointsRequired - detail.pointsBalance,
                        )} pts to ${nextReward.title}`
                      : detail.rewards.length > 0
                        ? "All current rewards unlocked"
                        : "Points earned after qualifying actions"}
                  </span>
                </div>
              </div>
            </section>

            {/* Email Campaign Subscription Control */}
            <section
              aria-label="Email campaign subscription"
              className="rounded-[var(--radius-container)] border border-line bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Email campaign subscription
                  </h2>
                  <p className="mt-1 text-sm text-muted">
                    {detail.enrollment.emailOptIn
                      ? `You are currently subscribed to promotional emails from ${detail.business.name}. You can cancel anytime.`
                      : `You have cancelled promotional emails from ${detail.business.name}.${
                          detail.enrollment.unsubscribedAt
                            ? ` Unsubscribed on ${new Date(
                                detail.enrollment.unsubscribedAt,
                              ).toLocaleDateString()}.`
                            : ""
                        }`}
                  </p>
                </div>

                <SubscriptionToggle
                  businessName={detail.business.name}
                  emailOptIn={detail.enrollment.emailOptIn}
                  busy={subBusy}
                  onToggle={handleToggleSubscription}
                />
              </div>
            </section>

            {/* Active Claim Codes */}
            {detail.pendingRedemptions.length > 0 && (
              <section
                aria-label="Active reward claim codes"
                className="rounded-[var(--radius-container)] border border-pop/30 bg-pop-soft/60 p-5 sm:p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="display text-xl text-ink">Ready to Redeem</h2>
                    <p className="text-xs text-muted">
                      Show a code below at checkout. Points are deducted when the
                      business confirms it.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-muted">
                    {formatPoints(detail.availablePoints)} pts still available
                  </span>
                </div>

                <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {detail.pendingRedemptions.map((claim) => (
                    <li
                      key={claim.id}
                      className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-surface p-4"
                    >
                      <div>
                        <p className="text-xs font-medium text-muted">
                          {claim.rewardTitle} ({formatPoints(claim.pointsCost)} pts)
                        </p>
                        <p className="mt-1 font-mono text-xl font-bold tracking-wider text-pop">
                          {claim.claimCode}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyCode(claim.id, claim.claimCode)}
                          className="rounded-[var(--radius-control)] border border-line-strong bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-sunken cursor-pointer"
                        >
                          {copiedCodeId === claim.id ? "Copied!" : "Copy"}
                        </button>
                        <button
                          type="button"
                          disabled={claimBusyId === claim.id}
                          onClick={() => handleCancelClaim(claim.id, claim.pointsCost)}
                          className="rounded-[var(--radius-control)] border border-line px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-sunken hover:text-ink disabled:opacity-50 cursor-pointer"
                        >
                          {claimBusyId === claim.id ? "..." : "Cancel"}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Rewards Catalog */}
              <section
                aria-label="Point rewards"
                className="lg:col-span-2 rounded-[var(--radius-container)] border border-line bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="display text-xl text-ink">Point Rewards</h2>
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
                  <ul className="mt-4 space-y-4">
                    {detail.rewards.slice(0, 5).map((reward) => {
                      const progress = computeRewardProgress(
                        detail.availablePoints,
                        reward.pointsRequired,
                      );
                      return (
                        <li
                          key={reward.id}
                          className="rounded-[var(--radius-control)] border border-line bg-canvas/60 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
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
                                      Ends{" "}
                                      {new Date(reward.expiresAt).toLocaleDateString()}
                                    </span>
                                  )}
                                  {reward.maxRedemptionsPerCustomer && (
                                    <span>
                                      Limit {reward.maxRedemptionsPerCustomer} per
                                      customer
                                    </span>
                                  )}
                                  {reward.exclusions && (
                                    <span>Exclusions: {reward.exclusions}</span>
                                  )}
                                  {reward.terms && <span>Terms: {reward.terms}</span>}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-medium ${
                                  progress.unlocked
                                    ? "bg-success-soft text-success"
                                    : "bg-accent-soft text-ink"
                                }`}
                              >
                                {formatPoints(reward.pointsRequired)} pts
                              </span>
                              {progress.unlocked && (
                                <button
                                  type="button"
                                  disabled={claimBusyId === reward.id}
                                  onClick={() =>
                                    handleClaimReward(reward.id, reward.title)
                                  }
                                  className="rounded-[var(--radius-control)] bg-reward px-3 py-1 text-xs font-medium text-pop-ink transition hover:bg-reward-deep disabled:opacity-50 cursor-pointer"
                                >
                                  {claimBusyId === reward.id
                                    ? "Claiming..."
                                    : "Claim reward"}
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="mt-3">
                            <div className="flex items-center justify-between text-xs text-muted">
                              <span>
                                {progress.unlocked
                                  ? "Ready to claim"
                                  : `${formatPoints(progress.remaining)} pts to go`}
                              </span>
                              <span className="font-mono">{progress.percent}%</span>
                            </div>
                            <div
                              className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-sunken"
                              role="progressbar"
                              aria-valuenow={progress.percent}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`${reward.title} progress`}
                            >
                              <div
                                className={`animate-[fill_600ms_ease-out_both] origin-left h-full rounded-full transition-all ${
                                  progress.unlocked ? "bg-success" : "bg-reward"
                                }`}
                                style={{ width: `${progress.percent}%` }}
                              />
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {detail.rewards.length > 5 && (
                  <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                    <span className="text-xs text-muted">
                      Showing 5 of {detail.rewards.length} rewards
                    </span>
                    <Link
                      href={`/businesses/${detail.business.id}/rewards`}
                      className="rounded-[var(--radius-control)] border border-line bg-sunken px-3 py-1.5 text-xs font-medium text-ink transition hover:border-line-strong hover:bg-accent-soft"
                    >
                      See all rewards →
                    </Link>
                  </div>
                )}
              </section>

              {/* Recent Points Activity */}
              <section
                aria-label="Points activity"
                className="rounded-[var(--radius-container)] border border-line bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]"
              >
                <h2 className="display text-xl text-ink">Points Activity</h2>

                {detail.transactions.length === 0 ? (
                  <p className="mt-4 rounded-[var(--radius-control)] bg-sunken px-4 py-6 text-center text-sm text-muted">
                    No points activity yet. Points are earned after your first qualifying
                    action with this business.
                  </p>
                ) : (
                  <>
                    <ul className="mt-4 divide-y divide-line">
                      {detail.transactions.slice(0, 5).map((tx) => (
                        <li
                          key={tx.id}
                          className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-ink">{tx.reason}</p>
                            <p className="mt-0.5 text-xs text-muted">
                              {new Date(tx.createdAt).toLocaleDateString()} ·{" "}
                              {tx.type.toLowerCase()}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 font-mono text-sm font-semibold ${
                              tx.points >= 0 ? "text-success" : "text-danger"
                            }`}
                          >
                            {tx.points >= 0 ? `+${formatPoints(tx.points)}` : formatPoints(tx.points)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {detail.transactions.length > 5 && (
                      <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                        <span className="text-xs text-muted">
                          Latest 5 of {detail.transactions.length}
                        </span>
                        <Link
                          href={`/businesses/${detail.business.id}/activities`}
                          className="rounded-[var(--radius-control)] border border-line bg-sunken px-3 py-1.5 text-xs font-medium text-ink transition hover:border-line-strong hover:bg-accent-soft"
                        >
                          See all activities →
                        </Link>
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          </div>
        ) : null}
      </main>

      <ToastNotice message={feedback} onDismiss={() => setFeedback(null)} />
    </div>
  );
}
