import { NavLink, Outlet } from "react-router";
import { useMe } from "@/auth/session";
import { PageHeader } from "@/layout/AppShell";
import { cn } from "@/lib/utils";

const TABS = [
  { to: "/data-center", label: "Import", end: true, capability: "publish_data" },
  { to: "/data-center/quality", label: "Data Quality", end: false },
  { to: "/data-center/history", label: "Snapshot History", end: false },
] as const;

export function DataCenterLayout() {
  const { data: me } = useMe();
  const tabs = TABS.filter((t) => !("capability" in t) || me?.capabilities.includes(t.capability));
  return (
    <>
      <PageHeader title="Data Center" description="Upload the Odoo exports, review the calculated preview, publish it, and track data quality." />
      <nav aria-label="Data Center sections" className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              cn(
                "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                isActive ? "border-primary text-primary" : "border-transparent text-muted hover:text-text",
              )
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </>
  );
}
