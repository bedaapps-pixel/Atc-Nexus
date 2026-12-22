import { Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Freshness } from "@/features/datacenter/Freshness";
import { NotificationsMenu } from "@/features/notifications/NotificationsMenu";
import { useUi } from "@/theme/theme";
import { useCurrentPage } from "./page-info";
import { UserMenu } from "./UserMenu";

/** Below desktop width the menu is hidden, so a slim bar opens it and names the page. A desktop has no bar at all. */
export function MobileBar() {
  const { title } = useCurrentPage();
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const setMobileNavOpen = useUi((s) => s.setMobileNavOpen);
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-1 border-b border-border bg-surface px-2">
      <Button variant="ghost" size="icon" className="text-muted [&_svg]:size-5" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu /></Button>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold leading-6" title={title}>{title}</h1>
        <Freshness />
      </div>
      <Button variant="ghost" size="icon" className="text-muted [&_svg]:size-5" onClick={() => setPaletteOpen(true)} aria-label="Search"><Search /></Button>
      <NotificationsMenu />
      <UserMenu />
    </header>
  );
}
