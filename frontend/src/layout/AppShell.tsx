import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { useMe } from "@/auth/session";
import { StaleBanner } from "@/features/datacenter/Freshness";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useUi } from "@/theme/theme";
import { CommandPalette } from "./CommandPalette";
import { visibleNav } from "./nav";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

export function AppShell() {
  const { data: me } = useMe();
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const setCollapsed = useUi((s) => s.setSidebarCollapsed);
  const mobileOpen = useUi((s) => s.mobileNavOpen);
  const setMobileOpen = useUi((s) => s.setMobileNavOpen);
  const { pathname } = useLocation();
  const items = visibleNav(me?.capabilities ?? []);

  useEffect(() => setMobileOpen(false), [pathname, setMobileOpen]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    api("/auth/me/preferences", { method: "PATCH", body: { sidebar_collapsed: next } }).catch(() => undefined);
  };

  return (
    <div className="flex h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-surface focus:p-2">
        Skip to content
      </a>
      <aside className={cn("hidden shrink-0 transition-[width] duration-200 lg:block", collapsed ? "w-16" : "w-60")}>
        <div className={cn("fixed inset-y-0 left-0", collapsed ? "w-16" : "w-60")}>
          <Sidebar items={items} collapsed={collapsed} onToggle={toggle} />
        </div>
      </aside>

      <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/40 lg:hidden" />
          <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 w-64 lg:hidden">
            <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
            <DialogPrimitive.Description className="sr-only">Main navigation</DialogPrimitive.Description>
            <Sidebar items={items} collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main id="main" tabIndex={-1} className="flex-1 p-3 outline-none md:p-5">
          <StaleBanner />
          <Outlet />
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
