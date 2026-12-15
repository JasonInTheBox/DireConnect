"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { getSupabaseClient } from "@/lib/supabase";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";

interface PortalHeaderProps {
  userEmail?: string | null;
}

export function PortalHeader({ userEmail }: PortalHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();

  async function handleSignOut() {
    await getSupabaseClient().auth.signOut();
    router.replace("/login");
  }

  const isExplore = pathname === "/explore" || pathname.startsWith("/explore/");
  const isMyBusinesses = !isExplore;

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur-sm">
      <div className="airmail-edge h-1 w-full" aria-hidden="true" />
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-5">
          <Link href="/explore" className="group">
            <BrandMark size="sm" subtitle="Customer Portal" />
          </Link>

          <nav aria-label="Customer portal navigation" className="flex items-center gap-1">
            <Link
              href="/explore"
              aria-current={isExplore ? "page" : undefined}
              className={`rounded-[var(--radius-control)] px-3 py-1.5 text-xs font-medium transition ${
                isExplore
                  ? "bg-accent-soft text-ink font-semibold"
                  : "text-muted hover:bg-sunken hover:text-ink"
              }`}
            >
              Explore
            </Link>
            <Link
              href="/"
              aria-current={isMyBusinesses ? "page" : undefined}
              className={`rounded-[var(--radius-control)] px-3 py-1.5 text-xs font-medium transition ${
                isMyBusinesses
                  ? "bg-accent-soft text-ink font-semibold"
                  : "text-muted hover:bg-sunken hover:text-ink"
              }`}
            >
              My Businesses
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {userEmail && (
            <span className="hidden md:inline-block max-w-[200px] truncate text-xs text-muted">
              {userEmail}
            </span>
          )}
          <ThemeToggle />
          {userEmail ? (
            <button
              type="button"
              onClick={handleSignOut}
              className="rounded-[var(--radius-control)] border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink transition hover:border-line-strong hover:bg-sunken cursor-pointer"
            >
              Sign out
            </button>
          ) : (
            <Link
              href="/login"
              className="rounded-[var(--radius-control)] bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition hover:bg-accent-hover"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
