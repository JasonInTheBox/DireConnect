"use client";

interface SubscriptionToggleProps {
  businessName: string;
  emailOptIn: boolean;
  busy: boolean;
  onToggle: (nextOptIn: boolean) => void;
  compact?: boolean;
}

export function SubscriptionToggle({
  businessName,
  emailOptIn,
  busy,
  onToggle,
  compact = false,
}: SubscriptionToggleProps) {
  return (
    <div className={compact ? "flex items-center justify-between gap-3" : "flex flex-wrap items-center justify-between gap-4"}>
      <div className="flex items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
            emailOptIn
              ? "bg-success-soft text-success"
              : "bg-sunken text-muted"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              emailOptIn ? "bg-success" : "bg-muted"
            }`}
            aria-hidden="true"
          />
          {emailOptIn ? "Emails active" : "Unsubscribed"}
        </span>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => onToggle(!emailOptIn)}
        aria-label={
          emailOptIn
            ? `Cancel email campaigns from ${businessName}`
            : `Re-subscribe to email campaigns from ${businessName}`
        }
        className={`rounded-[var(--radius-control)] px-3 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          emailOptIn
            ? "border border-line-strong bg-surface text-danger hover:bg-danger-soft hover:border-danger/40"
            : "bg-accent text-accent-ink hover:bg-accent-hover"
        }`}
      >
        {busy
          ? "Updating..."
          : emailOptIn
            ? "Cancel emails"
            : "Re-subscribe"}
      </button>
    </div>
  );
}
