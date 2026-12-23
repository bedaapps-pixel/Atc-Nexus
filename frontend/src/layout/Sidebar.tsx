import { ChevronRight, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { Freshness } from "@/features/datacenter/Freshness";
import { NotificationsMenu } from "@/features/notifications/NotificationsMenu";
import { cn } from "@/lib/utils";
import { useUi } from "@/theme/theme";
import { LogoMark } from "./Logo";
import { findNav, type NavGroup, navGroups, type NavItem } from "./nav";
import { UserMenu } from "./UserMenu";

interface Props {
  items: NavItem[];
  collapsed: boolean;
  /** Given on a desktop, where the menu also holds search, notifications, the data on screen and the account. */
  onToggle?: () => void;
  onNavigate?: () => void;
}

/** The menu stands on the page's ground, and the open page is raised (Hadi). */
const idle = "text-muted hover:bg-text/6 hover:text-text";
const chosen = "bg-surface font-semibold text-primary shadow-[0_0_0_1px_var(--border),var(--m-low)]";
const LINE = "mt-2 border-t border-border pt-2";

export function Sidebar({ items, collapsed, onToggle, onNavigate }: Props) {
  const { pathname, search } = useLocation();
  const current = findNav(pathname, search);
  const groups = navGroups(items);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  return (
    <nav aria-label="Main" className="flex h-full flex-col border-r border-border bg-bg">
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
        {collapsed ? <Rail groups={groups} current={current} /> : <Menu groups={groups} current={current} onNavigate={onNavigate} />}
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

/** The full menu. The pages that belong to an entry stand under it while one of them is open, or after the arrow. */
function Menu({ groups, current, onNavigate }: { groups: NavGroup[]; current?: NavItem; onNavigate?: () => void }) {
  const [unfolded, setUnfolded] = useState<string>();
  const link = (item: NavItem, nested: boolean) => (
    <Link
      to={item.to}
      onClick={onNavigate}
      aria-current={item === current ? "page" : undefined}
      className={cn("flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-md px-3 text-[13px] transition-colors pointer-coarse:h-11", nested && "h-7 pl-[38px]", item === current ? chosen : idle)}
    >
      {!nested && <item.icon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />}
      <span className="truncate">{item.label}</span>
    </Link>
  );
  return (
    <ul className="space-y-0.5 px-2">
      {groups.map(({ rail, head, rest, line }) => {
        const here = head === current || rest.some((i) => i === current);
        const open = here || unfolded === rail;
        const names = rest.map((i) => i.label).join(", ");
        return (
          <li key={rail} className={cn(line && LINE)}>
            <div className="flex items-center gap-0.5">
              {link(head, false)}
              {rest.length > 0 && !here && (
                <button type="button" aria-expanded={open} aria-label={names} title={names} onClick={() => setUnfolded(open ? undefined : rail)} className={cn("flex size-7 shrink-0 items-center justify-center rounded-md pointer-coarse:size-11", idle)}>
                  <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} aria-hidden />
                </button>
              )}
            </div>
            {open && rest.length > 0 && <ul aria-label={head.label} className="mt-0.5 space-y-0.5">{rest.map((i) => <li key={i.to} className="flex">{link(i, true)}</li>)}</ul>}
          </li>
        );
      })}
    </ul>
  );
}

/** The collapsed menu: named icons, with related entries behind one icon so every page stays reachable. */
function Rail({ groups, current }: { groups: NavGroup[]; current?: NavItem }) {
  return (
    <ul className="space-y-0.5 px-1.5">
      {groups.map(({ rail, head: first, rest, line }) => {
        const entries = [first, ...rest];
        const on = !!current && entries.includes(current);
        const look = cn("flex w-full flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] leading-4 transition-colors", on ? chosen : cn(idle, "data-[state=open]:bg-text/6 data-[state=open]:text-text"));
        const face = <><first.icon className="size-[18px]" strokeWidth={1.75} aria-hidden />{rail}</>;
        return (
          <li key={rail} className={cn(line && LINE)}>
            {rest.length === 0 ? (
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
