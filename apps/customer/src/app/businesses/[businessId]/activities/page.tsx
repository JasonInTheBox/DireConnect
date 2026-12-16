"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";
import {
  fetchEnrollmentDetail,
  formatPoints,
  PortalApiError,
  type PortalEnrollmentDetail,
} from "@/lib/portalApi";
import { PortalHeader } from "@/components/PortalHeader";
import { ColdStartNotice } from "@/components/ColdStartNotice";

export default function CustomerAllActivitiesPage() {
  const router = useRouter();
  const params = useParams<{ businessId: string }>();
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";

  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [detail, setDetail] = useState<PortalEnrollmentDetail | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (accessToken: string, id: string) => {
      setError(null);
      try {
        const data = await fetchEnrollmentDetail(accessToken, id);
        setDetail(data);
      } catch (err) {
        if (err instanceof PortalApiError && err.status === 401) {
          router.replace(`/login?next=/businesses/${id}/activities`);
          return;
        }
        setError(err instanceof Error ? err.message : "Could not load points activity.");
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
        router.replace(`/login?next=/businesses/${businessId}/activities`);
        return;
      }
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

  const transactions = detail?.transactions ?? [];
  const total = transactions.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, pageCount);
  const start = (safePage - 1) * pageSize;
  const items = transactions.slice(start, start + pageSize);
  const from = total === 0 ? 0 : start + 1;
  const to = Math.min(total, start + pageSize);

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
                  All Points Activity ({total})
                </h1>
              </div>
              <div className="rounded-[var(--radius-control)] bg-reward px-3.5 py-2 text-right text-pop-ink">
                <span className="block text-[10px] uppercase tracking-wider opacity-85">
                  Total Balance
                </span>
                <span className="font-mono text-lg font-semibold">
                  {formatPoints(detail.pointsBalance)} pts
                </span>
              </div>
            </div>

            {items.length === 0 ? (
              <p className="mt-6 rounded-[var(--radius-control)] bg-sunken px-4 py-6 text-center text-sm text-muted">
                No points activity yet.
              </p>
            ) : (
              <>
                <ul className="mt-6 divide-y divide-line">
                  {items.map((tx) => (
                    <li
                      key={tx.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">{tx.reason}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {new Date(tx.createdAt).toLocaleString()} ·{" "}
                          {tx.type.toLowerCase()}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-sm font-semibold ${
                          tx.points >= 0 ? "text-success" : "text-danger"
                        }`}
                      >
                        {tx.points >= 0
                          ? `+${formatPoints(tx.points)}`
                          : formatPoints(tx.points)}{" "}
                        pts
                      </span>
                    </li>
                  ))}
                </ul>

                <nav
                  aria-label="Activity pagination"
                  className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-xs text-muted">
                      Showing {from}–{to} of {total}
                    </p>
                    <select
                      aria-label="Activities per page"
                      value={String(pageSize)}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value) || 10);
                        setPage(1);
                      }}
                      className="h-8 rounded-[var(--radius-control)] border border-line-strong bg-canvas px-2 text-xs font-medium text-ink"
                    >
                      <option value="10">10 per page</option>
                      <option value="25">25 per page</option>
                      <option value="50">50 per page</option>
                    </select>
                  </div>
                  {pageCount > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="rounded-[var(--radius-control)] border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-sunken disabled:opacity-50 cursor-pointer"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= pageCount}
                        onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                        className="rounded-[var(--radius-control)] border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-sunken disabled:opacity-50 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </nav>
              </>
            )}
          </section>
        ) : null}
      </main>
    </div>
  );
}
