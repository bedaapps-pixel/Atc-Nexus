import { NavLink, Outlet } from "react-router";
import { useMe } from "@/auth/session";
import { tabClass } from "@/components/ui/tabs";
import { PageBody, PageHeader } from "@/layout/Page";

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
      <PageHeader
        title="Data Center"
        description="Upload the Odoo exports, review the calculated preview, publish it, and track data quality."
        tabs={
          <nav aria-label="Data Center sections" className="flex gap-5 overflow-x-auto">
            {tabs.map((t) => <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => tabClass(isActive)}>{t.label}</NavLink>)}
          </nav>
        }
      />
      <PageBody><Outlet /></PageBody>
    </>
  );
}
