import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { NavLink } from "react-router";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav";

interface Props {
  items: NavItem[];
  collapsed: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
}

export function Sidebar({ items, collapsed, onToggle, onNavigate }: Props) {
  const sections = [...new Set(items.map((i) => i.section))];
  return (
    <nav aria-label="Main" className="flex h-full flex-col bg-sidebar text-sidebar-fg">
      <div className={cn("flex h-14 items-center gap-2.5 border-b border-white/10 px-4", collapsed && "justify-center px-0")}>
        <img src="/favicon.svg" alt="" className="size-7" />
        {!collapsed && <span className="text-[15px] font-semibold tracking-tight text-white">ATC Nexus</span>}
      </div>
      <div className="flex-1 overflow-y-auto py-3">
        {sections.map((section) => (
          <div key={section} className="mb-3">
            {!collapsed && <p className="px-4 pb-1 text-[11px] font-medium uppercase tracking-wider text-sidebar-fg/70">{section}</p>}
            <ul className="space-y-0.5 px-2">
              {items
                .filter((i) => i.section === section)
                .map((item) => {
                  const link = (
                    <NavLink
                      to={item.to}
                      end={item.to === "/"}
                      onClick={onNavigate}
                      aria-label={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          "flex h-9 items-center gap-3 rounded-md px-2.5 text-[13px] transition-colors hover:bg-sidebar-active hover:text-white",
                          isActive && "bg-sidebar-active font-medium text-white shadow-[inset_3px_0_0_var(--accent)]",
                          collapsed && "justify-center px-0",
                        )
                      }
                    >
                      <item.icon className="size-[18px] shrink-0" aria-hidden />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </NavLink>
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
          className="flex h-11 items-center justify-center gap-2 border-t border-white/10 text-xs hover:text-white"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> Collapse</>}
        </button>
      )}
    </nav>
  );
}
