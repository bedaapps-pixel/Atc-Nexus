import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Link, useLocation } from "react-router";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { LogoMark } from "./Logo";
import { findNav, type NavItem } from "./nav";

interface Props {
  items: NavItem[];
  collapsed: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
}

export function Sidebar({ items, collapsed, onToggle, onNavigate }: Props) {
  const { pathname, search } = useLocation();
  const current = findNav(pathname, search);
  const sections = [...new Set(items.map((i) => i.section))];
  return (
    <nav aria-label="Main" className="flex h-full flex-col bg-frame text-frame-fg">
      <div className={cn("flex h-12 shrink-0 items-center gap-2.5 px-4", collapsed && "justify-center px-0")}>
        <LogoMark className="h-[20px] text-text" />
        {!collapsed && <span className="font-display text-[17px] font-semibold tracking-[-0.02em] text-text">Nexus</span>}
      </div>
      <div className="flex-1 overflow-y-auto pb-3 pt-1">
        {sections.map((section, i) => (
          <div key={section} className={cn(i > 0 && (collapsed ? "mx-3 mt-2 border-t border-border pt-2" : "mt-3.5"))}>
            {!collapsed && <p className="px-4 pb-1 text-xs">{section}</p>}
            <ul className={cn("space-y-px", !collapsed && "px-2")}>
              {items
                .filter((item) => item.section === section)
                .map((item) => {
                  const active = item === current;
                  const link = (
                    <Link
                      to={item.to}
                      onClick={onNavigate}
                      aria-label={collapsed ? item.label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors hover:bg-frame-hover hover:text-text pointer-coarse:h-10",
                        active && "bg-brand font-medium text-brand-fg hover:bg-brand hover:text-brand-fg",
                        collapsed && "justify-center px-0",
                      )}
                    >
                      <item.icon className="size-4 shrink-0" aria-hidden />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                  return <li key={item.to}>{collapsed ? <Tooltip content={item.label} side="right">{link}</Tooltip> : link}</li>;
                })}
            </ul>
          </div>
        ))}
      </div>
      {onToggle && (
        <button
          type="button"
          onClick={onToggle}
          className={cn("m-2 flex h-8 shrink-0 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors hover:bg-frame-hover hover:text-text", collapsed && "justify-center px-0")}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <><PanelLeftClose className="size-4" /> Collapse menu</>}
        </button>
      )}
    </nav>
  );
}
