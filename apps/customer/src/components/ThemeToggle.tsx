"use client";

import { useEffect, useState } from "react";
import { THEME_KEY } from "@/lib/theme";

type Theme = "light" | "dark";
export type ThemePreference = Theme | "system";

const CHANGE_EVENT = "direconnect-theme-change";

function systemTheme(): Theme {
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {}
  return "system";
}

/**
 * Saves the preference and applies it. With an origin, the new theme grows as a circle from
 * that point; reduced motion and browsers without view transitions switch instantly.
 */
export function setThemePreference(
  preference: ThemePreference,
  origin?: { x: number; y: number },
) {
  try {
    if (preference === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, preference);
  } catch {}

  const next = preference === "system" ? systemTheme() : preference;
  const apply = () => {
    document.documentElement.dataset.theme = next;
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };

  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const startViewTransition = (
    document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    }
  ).startViewTransition;

  if (next === currentTheme() || reduced || !startViewTransition) {
    apply();
    return;
  }

  const { x, y } = origin ?? { x: innerWidth / 2, y: innerHeight / 2 };
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const transition = startViewTransition.call(document, apply);
  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${radius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 1100,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => undefined);
}

/** Switches light and dark with a circle that grows from the button. */
export function ThemeToggle({
  showLabel = false,
  className = "",
}: {
  showLabel?: boolean;
  className?: string;
}) {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const sync = () => setTheme(currentTheme());
    sync();
    window.addEventListener(CHANGE_EVENT, sync);

    const media = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => {
      if (readPreference() === "system") setThemePreference("system");
    };
    media.addEventListener("change", follow);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      media.removeEventListener("change", follow);
    };
  }, []);

  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    setThemePreference(currentTheme() === "dark" ? "light" : "dark", {
      x: left + width / 2,
      y: top + height / 2,
    });
  }

  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={showLabel ? undefined : label}
      title={label}
      className={`inline-flex h-9 items-center rounded-[var(--radius-control)] text-ink transition-colors hover:bg-sunken cursor-pointer ${
        showLabel ? "gap-2 px-2.5 text-xs font-medium" : "w-9 justify-center"
      } ${className}`}
    >
      {/* Moon (light mode -> switch to dark) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[18px] w-[18px] dark:hidden"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
      {/* Sun (dark mode -> switch to light) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="hidden h-[18px] w-[18px] dark:block"
      >
        <path d="M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
      </svg>
      {showLabel ? (
        <>
          <span className="dark:hidden">Dark mode</span>
          <span className="hidden dark:inline">Light mode</span>
        </>
      ) : null}
    </button>
  );
}
