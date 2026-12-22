import * as Popover from "@radix-ui/react-popover";
import { Info, Menu, Search } from "lucide-react";
import { Link, useLocation } from "react-router";
import { Freshness } from "@/features/datacenter/Freshness";
import { NotificationsMenu } from "@/features/notifications/NotificationsMenu";
import { useMediaQuery } from "@/lib/media";
import { useUi } from "@/theme/theme";
import { findNav } from "./nav";
import { useCurrentPage } from "./page-info";
import { UserMenu } from "./UserMenu";

const iconButton = "rounded-md p-2 text-muted hover:bg-surface-2 hover:text-text";

export function TopBar() {
  const { pathname, search } = useLocation();
  const current = findNav(pathname, search);
  const page = useCurrentPage();
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const setMobileNavOpen = useUi((s) => s.setMobileNavOpen);
  const wide = useMediaQuery("(min-width: 640px)");
  const title = page?.title ?? current?.label ?? "Nexus";
  // A record inside a section, such as one material, leads back to its list.
  const inside = current && pathname !== current.to.split("?")[0];

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1 border-b border-border bg-surface px-2 md:gap-3 md:pl-5 md:pr-4">
      <button type="button" className={`${iconButton} lg:hidden`} onClick={() => setMobileNavOpen(true)} aria-label="Open navigation">
        <Menu className="size-5" />
      </button>
      <div className="min-w-0 flex-1 lg:w-56 lg:flex-none xl:w-64">
        {current && (
          <nav aria-label="Breadcrumb" className="max-sm:hidden">
            <ol className="flex gap-1.5 truncate text-xs leading-4 text-muted">
              <li>{current.section}</li>
              {inside && <li><span aria-hidden>/ </span><Link to={current.to} className="hover:text-text hover:underline">{current.label}</Link></li>}
            </ol>
          </nav>
        )}
        <div className="flex items-center gap-1">
          <h1 className="truncate text-[17px] font-semibold leading-6 tracking-[-0.015em]" title={title}>{title}</h1>
          {page?.about && <About title={title} text={page.about} />}
        </div>
        {!wide && <Freshness />}
      </div>

      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="hidden h-9 w-64 min-w-0 shrink items-center gap-2 rounded-md border border-border-strong px-3 text-[13px] text-muted transition-colors hover:bg-surface-2 hover:text-text md:flex xl:w-80"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="flex-1 truncate text-left">Search materials, orders, POs</span>
        <kbd className="shrink-0 font-sans text-xs">Ctrl K</kbd>
      </button>
      <button type="button" onClick={() => setPaletteOpen(true)} className={`${iconButton} md:hidden`} aria-label="Search">
        <Search className="size-5" />
      </button>

      <div className="flex shrink-0 items-center gap-1 md:ml-auto md:gap-2">
        {wide && <Freshness className="pr-2 md:border-r md:border-border md:pr-4" />}
        <NotificationsMenu />
        <UserMenu />
      </div>
    </header>
  );
}

function About({ title, text }: { title: string; text: string }) {
  return (
    <Popover.Root>
      <Popover.Trigger aria-label={`About ${title}`} className="shrink-0 rounded p-[5px] text-muted hover:bg-surface-2 hover:text-text">
        <Info className="size-3.5" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="z-50 max-w-80 rounded-lg border border-border bg-surface px-3 py-2 text-[13px] shadow-pop">{text}</Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
