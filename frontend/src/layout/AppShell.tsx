import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { Outlet, useLocation, useNavigationType } from "react-router";
import { useMe } from "@/auth/session";
import { Spinner } from "@/components/ui/states";
import { ToolbarScope } from "@/components/ui/toolbar";
import { StaleBanner } from "@/features/datacenter/Freshness";
import { SidePanel } from "@/features/planning/SidePanel";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useUi } from "@/theme/theme";
import { CommandPalette } from "./CommandPalette";
import { visibleNav } from "./nav";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

/** The page scrolls inside main, so the browser's own restoration does not apply: Back returns to where the reader was, a new page starts at its top. */
function usePageScroll() {
  const ref = useRef<HTMLElement>(null);
  const kept = useRef(new Map<string, number>());
  const { key, pathname } = useLocation();
  const type = useNavigationType();
  const place = useRef({ key, pathname });
  useLayoutEffect(() => {
    const from = place.current;
    place.current = { key, pathname };
    if (!ref.current || from.key === key) return;
    if (type === "POP") ref.current.scrollTop = kept.current.get(key) ?? 0;
    else if (from.pathname !== pathname) ref.current.scrollTop = 0;
  }, [key, pathname, type]);
  return { ref, onScroll: () => ref.current && kept.current.set(place.current.key, ref.current.scrollTop) };
}

export function AppShell() {
  const { data: me } = useMe();
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const setCollapsed = useUi((s) => s.setSidebarCollapsed);
  const mobileOpen = useUi((s) => s.mobileNavOpen);
  const setMobileOpen = useUi((s) => s.setMobileNavOpen);
  const { pathname } = useLocation();
  const scroll = usePageScroll();
  const items = visibleNav(me?.capabilities ?? []);

  useEffect(() => setMobileOpen(false), [pathname, setMobileOpen]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    api("/auth/me/preferences", { method: "PATCH", body: { sidebar_collapsed: next } }).catch(() => undefined);
  };

  return (
    <div className="flex min-h-full bg-bg lg:h-dvh lg:overflow-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:p-2">
        Skip to content
      </a>
      <aside className={cn("hidden shrink-0 transition-[width] duration-200 lg:block", collapsed ? "w-20" : "w-56")}>
        <Sidebar items={items} collapsed={collapsed} onToggle={toggle} />
      </aside>

      <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-scrim lg:hidden" />
          <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 w-64 lg:hidden">
            <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">Main navigation</DialogPrimitive.Description>
            <Sidebar items={items} collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <div className="flex flex-1 lg:min-h-0">
          <main id="main" {...scroll} tabIndex={-1} className="flex min-w-0 flex-1 flex-col outline-none lg:min-h-0 lg:overflow-y-auto">
            <StaleBanner />
            <ToolbarScope><Suspense fallback={<Spinner />}><Outlet /></Suspense></ToolbarScope>
          </main>
          <SidePanel />
        </div>
      </div>
      <CommandPalette />
    </div>
  );
}
