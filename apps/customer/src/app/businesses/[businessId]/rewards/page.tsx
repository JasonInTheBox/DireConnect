"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";
import {
  claimReward,
  computeRewardProgress,
  fetchEnrollmentDetail,
  formatPoints,
  PortalApiError,
  type PortalEnrollmentDetail,
} from "@/lib/portalApi";
import { PortalHeader } from "@/components/PortalHeader";
import { ColdStartNotice } from "@/components/ColdStartNotice";
import { ToastNotice } from "@/components/ToastNotice";

export default function CustomerAllRewardsPage() {
  const router = useRouter();
  const params = useParams<{ businessId: string }>();
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";

  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [detail, setDetail] = useState<PortalEnrollmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [claimBusyId, setClaimBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (accessToken: string, id: string) => {
      setError(null);
      try {
        const data = await fetchEnrollmentDetail(accessToken, id);
        setDetail(data);
      } catch (err) {
        if (err instanceof PortalApiError && err.status === 401) {
          router.replace(`/login?next=/businesses/${id}/rewards`);
          return;
        }
        setError(err instanceof Error ? err.message : "Could not load rewards.");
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
        router.replace(`/login?next=/businesses/${businessId}/rewards`);
        return;
      }
      setToken(session.access_token);
      setUserEmail(session.user.email ?? null);
      if (businessId) {
        await loadDetail(session.access_token, businessId);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [businessId, loadDetail, router]);

  async function handleClaimReward(rewardId: string, rewardTitle: string) {
    if (!token || !detail) return;
    setClaimBusyId(rewardId);
    setError(null);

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

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      <PortalHeader userEmail={userEmail} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <Link
          href={`/businesses/${businessId}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition"
        >
          <span aria-hidden="true">←</span>
          <span>Back to {detail?.business.name ?? "loyalty card"}</span>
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
            <div className="mt-6 h-56 animate-pulse rounded-[var(--radius-container)] border border-line bg-surface" />
          </>
        ) : detail ? (
          <section className="mt-5 rounded-[var(--radius-container)] border border-line bg-surface p-5 sm:p-6 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-pop">
                  {detail.business.name}
                </p>
                <h1 className="display mt-1 text-2xl sm:text-3xl text-ink">
                  All Point Rewards ({detail.rewards.length})
                </h1>
              </div>
              <div className="rounded-[var(--radius-control)] bg-reward px-3.5 py-2 text-right text-pop-ink">
                <span className="block text-[10px] uppercase tracking-wider opacity-85">
                  Available
                </span>
                <span className="font-mono text-lg font-semibold">
                  {formatPoints(detail.availablePoints)} pts
                </span>
              </div>
            </div>

            {detail.rewards.length === 0 ? (
              <p className="mt-6 rounded-[var(--radius-control)] bg-sunken px-4 py-6 text-center text-sm text-muted">
                No active rewards right now.
              </p>
            ) : (
              <ul className="mt-6 space-y-4">
                {detail.rewards.map((reward) => {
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
                          <h2 className="font-semibold text-ink">{reward.title}</h2>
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
                              onClick={() => handleClaimReward(reward.id, reward.title)}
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
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-sunken">
                          <div
                            className={`h-full rounded-full ${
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
          </section>
        ) : null}
      </main>

      <ToastNotice message={feedback} onDismiss={() => setFeedback(null)} />
    </div>
  );
}
