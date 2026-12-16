"use client";

import { useEffect } from "react";

interface ToastNoticeProps {
  message: string | null;
  onDismiss: () => void;
  durationMs?: number;
}

/**
 * Bottom-right floating toast that auto-dismisses after a few seconds.
 */
export function ToastNotice({
  message,
  onDismiss,
  durationMs = 4500,
}: ToastNoticeProps) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [message, durationMs, onDismiss]);

  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 max-w-sm animate-[rise_240ms_ease-out_both] rounded-[var(--radius-container)] border border-success/40 bg-surface px-4 py-3 text-sm text-ink shadow-[var(--shadow-float)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-success"
          />
          <p className="leading-snug">{message}</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="shrink-0 text-xs text-muted hover:text-ink cursor-pointer"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
