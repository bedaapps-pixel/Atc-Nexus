import { Menu, Search } from "lucide-react";
import { useLocation } from "react-router";
import { SnapshotChip } from "@/features/datacenter/Freshness";
import { NotificationsMenu } from "@/features/notifications/NotificationsMenu";
import { useUi } from "@/theme/theme";
import { findNav } from "./nav";
import { UserMenu } from "./UserMenu";

export function TopBar() {
  const { pathname } = useLocation();
  const current = findNav(pathname);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const setMobileNavOpen = useUi((s) => s.setMobileNavOpen);

  return (
    <header className="shrink-0 sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface/95 px-3 backdrop-blur md:px-5">
      <button
        type="button"
        className="rounded-md p-2 hover:bg-surface-2 lg:hidden"
        onClick={() => setMobileNavOpen(true)}
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </button>
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex items-center gap-1.5 truncate text-sm">
          {current && <li className="hidden text-muted sm:block">{current.section}</li>}
          {current && <li className="hidden text-muted sm:block" aria-hidden>/</li>}
          <li className="truncate font-medium" aria-current="page">{current?.label ?? "ATC Nexus"}</li>
        </ol>
      </nav>

      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="hidden h-9 w-64 items-center gap-2 rounded-md border border-border bg-bg px-3 text-sm text-muted hover:border-muted md:flex"
      >
        <Search className="size-4" aria-hidden />
        <span className="flex-1 text-left">Search…</span>
        <kbd className="rounded border border-border bg-surface px-1.5 text-[11px] font-sans">Ctrl K</kbd>
      </button>
      <button type="button" onClick={() => setPaletteOpen(true)} className="rounded-md p-2 hover:bg-surface-2 md:hidden" aria-label="Search">
        <Search className="size-5" />
      </button>

      <SnapshotChip />

      <NotificationsMenu />

      <UserMenu />
    </header>
  );
}
