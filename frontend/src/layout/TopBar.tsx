import { Menu, Search } from "lucide-react";
import { useLocation } from "react-router";
import { SnapshotChip } from "@/features/datacenter/Freshness";
import { NotificationsMenu } from "@/features/notifications/NotificationsMenu";
import { useUi } from "@/theme/theme";
import { findNav } from "./nav";
import { UserMenu } from "./UserMenu";

export function TopBar() {
  const { pathname, search } = useLocation();
  const current = findNav(pathname, search);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const setMobileNavOpen = useUi((s) => s.setMobileNavOpen);

  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 bg-frame px-2 text-frame-fg md:gap-3 md:pl-6 md:pr-4">
      <button
        type="button"
        className="rounded-md p-2 hover:bg-frame-hover hover:text-text lg:hidden"
        onClick={() => setMobileNavOpen(true)}
        aria-label="Open navigation"
      >
        <Menu className="size-5" />
      </button>
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex items-center gap-2 truncate text-[13px]">
          {current && <li className="hidden sm:block">{current.section}</li>}
          {current && <li className="hidden opacity-60 sm:block" aria-hidden>/</li>}
          <li className="truncate font-medium text-text" aria-current="page">{current?.label ?? "Nexus"}</li>
        </ol>
      </nav>

      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="hidden h-8 w-72 items-center gap-2 rounded-md border border-border-strong bg-frame-active px-2.5 text-[13px] transition-colors hover:text-text md:flex xl:w-96"
      >
        <Search className="size-4" aria-hidden />
        <span className="flex-1 truncate text-left">Search materials, orders, POs</span>
        <kbd className="font-sans text-xs">Ctrl K</kbd>
      </button>
      <button type="button" onClick={() => setPaletteOpen(true)} className="rounded-md p-2 hover:bg-frame-hover hover:text-text md:hidden" aria-label="Search">
        <Search className="size-5" />
      </button>

      <SnapshotChip />

      <NotificationsMenu />

      <UserMenu />
    </header>
  );
}
