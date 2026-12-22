import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Link, useLocation } from "react-router";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { LogoMark } from "./Logo";
import { findNav, groupBy, type NavItem } from "./nav";

interface Props {
  items: NavItem[];
  collapsed: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
}

const idle = "text-muted hover:bg-surface-2 hover:text-text";
const chosen = "bg-brand font-medium text-brand-fg";

export function Sidebar({ items, collapsed, onToggle, onNavigate }: Props) {
  const { pathname, search } = useLocation();
  const current = findNav(pathname, search);
  return (
    <nav aria-label="Main" className="flex h-full flex-col border-r border-border bg-surface">
      <div className={cn("flex h-14 shrink-0 items-center gap-2.5 pl-5 pr-3", collapsed && "justify-center px-0")}>
        <LogoMark className="h-[22px]" />
        {!collapsed && <span className="flex-1 text-[17px] font-semibold tracking-[-0.02em]">Nexus</span>}
        {!collapsed && onToggle && (
          <button type="button" onClick={onToggle} aria-label="Collapse sidebar" className={cn("rounded-md p-1.5", idle)}>
            <PanelLeftClose className="size-4" />
          </button>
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
      {collapsed && onToggle && (
        <button type="button" onClick={onToggle} aria-label="Expand sidebar" className={cn("mx-auto mb-3 mt-1 rounded-md p-2", idle)}>
          <PanelLeftOpen className="size-4" />
        </button>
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
