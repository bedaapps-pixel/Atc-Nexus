import { PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { Freshness } from "@/features/datacenter/Freshness";
import { NotificationsMenu } from "@/features/notifications/NotificationsMenu";
import { cn } from "@/lib/utils";
import { useUi } from "@/theme/theme";
import { LogoMark } from "./Logo";
import { findNav, groupBy, type NavItem } from "./nav";
import { UserMenu } from "./UserMenu";

interface Props {
  items: NavItem[];
  collapsed: boolean;
  /** Given on a desktop, where the menu also holds search, notifications, the data on screen and the account. */
  onToggle?: () => void;
  onNavigate?: () => void;
}

const idle = "text-muted hover:bg-surface-2 hover:text-text";
const chosen = "bg-chosen font-semibold text-primary";

export function Sidebar({ items, collapsed, onToggle, onNavigate }: Props) {
  const { pathname, search } = useLocation();
  const current = findNav(pathname, search);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  return (
    <nav aria-label="Main" className="flex h-full flex-col border-r border-border bg-surface">
      <div className={cn("flex shrink-0 items-center", collapsed ? "flex-col pb-1 pt-4" : "h-14 pl-5 pr-2")}>
        <LogoMark className="h-[22px]" />
        {!collapsed && <span className="ml-2.5 flex-1 text-[17px] font-semibold tracking-[-0.02em]">Nexus</span>}
        {onToggle && (
          <div className={cn("flex items-center", collapsed && "mt-2")}>
            <Tooltip content="Search (Ctrl K)" side="bottom">
              <Button variant="ghost" size="icon" className="text-muted" onClick={() => setPaletteOpen(true)} aria-label="Search" aria-keyshortcuts="Control+K"><Search /></Button>
            </Tooltip>
            <NotificationsMenu />
            {!collapsed && <Button variant="ghost" size="icon" className="text-muted" onClick={onToggle} aria-label="Collapse sidebar"><PanelLeftClose /></Button>}
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto pb-3">
        {collapsed ? <Rail items={items} current={current} /> : (
          groupBy(items, (i) => i.section).map(([section, entries]) => (
            <div key={section} className="mt-3 first:mt-0">
              <p className="px-5 pb-1 text-xs text-muted">{section}</p>
              <ul className="px-2">
                {entries.map((item) => (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      onClick={onNavigate}
                      aria-current={item === current ? "page" : undefined}
                      className={cn("flex h-[30px] items-center gap-2.5 rounded-md px-3 text-[13px] transition-colors pointer-coarse:h-10", item === current ? chosen : idle)}
                    >
                      <item.icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
      {onToggle && (
        <div className={cn("flex shrink-0 flex-col gap-1 border-t border-border py-2", collapsed ? "items-center" : "px-2")}>
          <Freshness narrow={collapsed} className={collapsed ? "py-1" : "px-3 py-1"} />
          <UserMenu named={!collapsed} className={collapsed ? undefined : "w-full px-2"} />
          {collapsed && <Button variant="ghost" size="icon" className="text-muted" onClick={onToggle} aria-label="Expand sidebar"><PanelLeftOpen /></Button>}
        </div>
      )}
    </nav>
  );
}

/** The collapsed menu: named icons, with related entries behind one icon so every page stays reachable. */
function Rail({ items, current }: { items: NavItem[]; current?: NavItem }) {
  return (
    <ul className="space-y-0.5 px-1.5">
      {groupBy(items, (i) => i.rail).map(([rail, entries]) => {
        const first = entries[0]!;
        const on = !!current && entries.includes(current);
        const look = cn("flex w-full flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] leading-4 transition-colors", on ? chosen : cn(idle, "data-[state=open]:bg-surface-2 data-[state=open]:text-text"));
        const face = <><first.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />{rail}</>;
        return (
          <li key={rail}>
            {entries.length === 1 ? (
              <Link to={first.to} aria-label={first.label} aria-current={on ? "page" : undefined} className={look}>{face}</Link>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger className={look} aria-label={`${rail}: ${entries.map((e) => e.label).join(", ")}`}>{face}</DropdownMenuTrigger>
                <DropdownMenuContent side="right" align="start">
                  <DropdownMenuLabel>{rail}</DropdownMenuLabel>
                  {entries.map((item) => (
                    <DropdownMenuItem key={item.to} asChild>
                      <Link to={item.to} aria-current={item === current ? "page" : undefined} className={cn(item === current && "font-medium")}><item.icon aria-hidden /> {item.label}</Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </li>
        );
      })}
    </ul>
  );
}
