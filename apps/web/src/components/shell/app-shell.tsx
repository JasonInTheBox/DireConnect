"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { readPreference, writePreference } from "@/lib/preferences";
import { SIDEBAR_KEY } from "@/lib/theme";
import { Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icons";
import { Sidebar } from "./sidebar";
import { BrandMark } from "@/components/ui/brand";


export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Safe to read localStorage here: SessionProvider renders only its fallback on the server, so AppShell is never server-rendered.
  const [collapsed, setCollapsed] = useState(() => readPreference(SIDEBAR_KEY) === "collapsed");
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    writePreference(SIDEBAR_KEY, next ? "collapsed" : "expanded");
    // Keeps the reload skeleton (shell-skeleton.tsx) the same width as the real sidebar.
    if (next) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
  }

  return (
    <div className="min-h-screen lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-control focus:bg-surface focus:px-3 focus:py-2 focus:shadow-float"
      >
        Skip to content
      </a>

      <aside
        className={cn(
          "sticky top-0 z-20 hidden h-screen shrink-0 border-r border-line bg-sunken transition-[width] duration-150 lg:block print:hidden",
          collapsed ? "w-16" : "w-64",
        )}
      >
        <Sidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/90 px-3 backdrop-blur lg:hidden print:hidden">
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setDrawerOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-control text-ink transition-colors hover:bg-sunken"
          >
            <Icon name="menu" className="h-5 w-5" />
          </button>
          <BrandMark size="sm" />
        </header>

        <main id="main-content" tabIndex={-1} className="min-w-0 focus:outline-none">
          {children}
        </main>
      </div>

      <Dialog
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Navigation"
        placement="left"
        hideTitle
      >
        <Sidebar collapsed={false} onNavigate={() => setDrawerOpen(false)} />
      </Dialog>
    </div>
  );
}
