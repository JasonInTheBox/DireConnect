export function BrandMark({
  size = "md",
  subtitle,
}: {
  size?: "sm" | "md";
  subtitle?: string;
}) {
  const tile = size === "sm" ? "h-7 w-7 [&_svg]:h-4 [&_svg]:w-4" : "h-9 w-9 [&_svg]:h-[18px] [&_svg]:w-[18px]";
  return (
    <span className="flex items-center gap-2.5 font-semibold tracking-tight text-ink">
      <span
        aria-hidden="true"
        className={`flex ${tile} items-center justify-center rounded-[6px] bg-pop text-pop-ink shadow-[var(--shadow-card)] outline-2 outline-offset-2 outline-dashed outline-pop/40`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />
        </svg>
      </span>
      <span className="leading-tight">
        <span className={size === "sm" ? "block text-[15px]" : "block text-lg"}>
          DireConnect
        </span>
        {subtitle ? (
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted">
            {subtitle}
          </span>
        ) : null}
      </span>
    </span>
  );
}
