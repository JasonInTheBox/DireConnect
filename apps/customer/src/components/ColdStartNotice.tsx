"use client";

import { useEffect, useState } from "react";

/**
 * Appears only if a loading state persists past 3 seconds (e.g., Render Free cold start).
 */
export function ColdStartNotice({ loading }: { loading: boolean }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!loading) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, [loading]);

  if (!slow) return null;

  return (
    <div
      role="status"
      className="mt-4 rounded-[var(--radius-control)] border border-line-strong bg-sunken px-4 py-3 text-xs text-muted"
    >
      Waking up the DireConnect server — free-tier instances can take a few seconds on
      first request. Thanks for waiting…
    </div>
  );
}
