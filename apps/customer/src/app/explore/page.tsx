"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { getSupabaseClient } from "@/lib/supabase";
import {
  fetchDirectoryBusinesses,
  fetchEnrollments,
  formatPoints,
  type DirectoryBusinessSummary,
} from "@/lib/portalApi";
import { PortalHeader } from "@/components/PortalHeader";
import { ColdStartNotice } from "@/components/ColdStartNotice";

export default function ExploreBusinessesPage() {
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());

  const [businesses, setBusinesses] = useState<DirectoryBusinessSummary[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDirectory = useCallback(async (q: string, category: string) => {
    setError(null);
    try {
      const data = await fetchDirectoryBusinesses({ q, category });
      setBusinesses(data.businesses);
      setCategories(data.categories);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load businesses right now. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function initSession() {
      const {
        data: { session },
      } = await getSupabaseClient().auth.getSession();

      if (!active || !session) return;
      setUserEmail(session.user.email ?? null);

      try {
        const list = await fetchEnrollments(session.access_token);
        if (!active) return;
        setEnrolledIds(new Set(list.map((e) => e.businessId)));
      } catch {
        // Ignore if email isn't verified yet; directory browsing still works publicly.
      }
    }

    initSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    loadDirectory(activeQuery, selectedCategory);
  }, [activeQuery, selectedCategory, loadDirectory]);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setActiveQuery(searchInput.trim());
  }

  function handleSelectCategory(cat: string) {
    setLoading(true);
    setSelectedCategory(cat);
  }

  return (
    <div className="paper-hero min-h-screen flex flex-col bg-canvas">
      <PortalHeader userEmail={userEmail} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-pop">
            Business Directory
          </p>
          <h1 className="display mt-1 text-3xl sm:text-4xl text-ink">
            Explore Local Businesses
          </h1>
          <p className="mt-2 text-sm text-muted">
            Discover businesses on DireConnect, browse their loyalty point rewards, and
            enroll to track your points and email preferences in one place.
          </p>
        </div>

        {/* Search & Category Filters */}
        <section aria-label="Search and filter businesses" className="mt-6 space-y-3">
          <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by business name, category, or city..."
              aria-label="Search businesses"
              className="flex-1 rounded-[var(--radius-control)] border border-line-strong bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-accent"
            />
            <button
              type="submit"
              className="rounded-[var(--radius-control)] bg-accent px-5 py-2.5 text-sm font-medium text-accent-ink transition hover:bg-accent-hover cursor-pointer"
            >
              Search
            </button>
            {(activeQuery || selectedCategory) && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setActiveQuery("");
                  setSelectedCategory("");
                  setLoading(true);
                }}
                className="rounded-[var(--radius-control)] border border-line bg-surface px-4 py-2.5 text-sm font-medium text-muted hover:text-ink hover:bg-sunken cursor-pointer"
              >
                Clear
              </button>
            )}
          </form>

          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSelectCategory("")}
                className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  selectedCategory === ""
                    ? "bg-accent text-accent-ink"
                    : "border border-line bg-surface text-muted hover:border-line-strong hover:text-ink"
                }`}
              >
                All
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleSelectCategory(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-accent text-accent-ink"
                      : "border border-line bg-surface text-muted hover:border-line-strong hover:text-ink"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </section>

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
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-44 animate-pulse rounded-[var(--radius-container)] border border-line bg-surface p-5"
                />
              ))}
            </div>
          </>
        ) : businesses.length === 0 ? (
          <div className="mt-8 rounded-[var(--radius-container)] border border-line bg-surface p-8 text-center shadow-[var(--shadow-card)]">
            <h2 className="display text-xl text-ink">No matching businesses found</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              Try a different search term or clear your category filter to see all
              businesses on DireConnect.
            </p>
          </div>
        ) : (
          <section
            aria-label="Business directory results"
            className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2"
          >
            {businesses.map((biz) => {
              const isEnrolled = enrolledIds.has(biz.id);
              return (
                <article
                  key={biz.id}
                  className="animate-[rise_380ms_ease-out_both] flex flex-col justify-between rounded-[var(--radius-container)] border border-line bg-surface p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-float)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="display text-xl text-ink">
                          <Link
                            href={`/explore/${biz.id}`}
                            className="hover:text-pop transition"
                          >
                            {biz.name}
                          </Link>
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-ink">
                            ✓ Verified
                          </span>
                          {biz.category && (
                            <span className="rounded-full bg-sunken px-2.5 py-0.5 font-medium text-ink">
                              {biz.category}
                            </span>
                          )}
                          {biz.location && <span>{biz.location}</span>}
                        </div>
                      </div>

                      {isEnrolled && (
                        <span className="shrink-0 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">
                          Enrolled
                        </span>
                      )}
                    </div>

                    {biz.description && (
                      <p className="mt-3 line-clamp-2 text-sm text-muted">
                        {biz.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                    <div className="text-xs font-medium text-muted">
                      {biz.featuredReward ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-pop-soft px-2.5 py-0.5 text-pop-strong">
                          <span>{biz.featuredReward.title}</span>
                          <span className="font-mono">
                            · {formatPoints(biz.featuredReward.pointsRequired)} pts
                          </span>
                        </span>
                      ) : biz.activeRewardsCount === 0 ? (
                        "Loyalty program coming soon"
                      ) : biz.activeRewardsCount === 1 ? (
                        "1 point reward offered"
                      ) : (
                        `${biz.activeRewardsCount} point rewards offered`
                      )}
                    </div>

                    <Link
                      href={isEnrolled ? `/businesses/${biz.id}` : `/explore/${biz.id}`}
                      className="rounded-[var(--radius-control)] border border-line bg-sunken px-3 py-1.5 text-xs font-medium text-ink transition hover:border-line-strong hover:bg-accent-soft"
                    >
                      {isEnrolled ? "Open loyalty card →" : "View & Enroll →"}
                    </Link>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
