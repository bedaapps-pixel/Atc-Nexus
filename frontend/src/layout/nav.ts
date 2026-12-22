import {
  CircleSlash,
  ClipboardCheck,
  CopyCheck,
  Database,
  DatabaseBackup,
  FileSpreadsheet,
  Gauge,
  History,
  LayoutList,
  ListChecks,
  type LucideIcon,
  PackageSearch,
  Settings,
  ShieldCheck,
  Star,
  TrendingDown,
  Truck,
  Users,
  UsersRound,
} from "lucide-react";
import type { Capability } from "@/auth/types";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  section: string;
  /** Name under the icon when the menu is collapsed. Entries that share one open from the same icon. */
  rail: string;
  capability?: Capability;
  keywords?: string;
}

export const NAV: NavItem[] = [
  { to: "/", label: "Overview", icon: Gauge, section: "Workspace", rail: "Overview", capability: "view_plan", keywords: "dashboard kpi" },
  { to: "/tasks", label: "My Tasks", icon: ListChecks, section: "Workspace", rail: "Tasks", capability: "participate_tasks", keywords: "to do" },
  { to: "/material-plan", label: "Material Plan", icon: LayoutList, section: "Material planning", rail: "Plan", capability: "view_plan" },
  { to: "/explorer", label: "Material Explorer", icon: PackageSearch, section: "Material planning", rail: "Explorer", capability: "view_plan", keywords: "ledger fifo" },
  { to: "/mo-readiness", label: "MO Readiness", icon: ClipboardCheck, section: "Material planning", rail: "Orders", capability: "view_plan", keywords: "orders manufacturing" },
  { to: "/overlap-review", label: "Overlap Review", icon: CopyCheck, section: "Material planning", rail: "Orders", capability: "view_plan", keywords: "mo pcon duplicate demand approve" },
  { to: "/shortages", label: "Shortage Analysis", icon: TrendingDown, section: "Material planning", rail: "Shortages", capability: "view_plan" },
  { to: "/procurement", label: "Procurement Follow-up", icon: Truck, section: "Procurement", rail: "Procurement", capability: "view_plan", keywords: "supplier po purchase expedite late qc hold verify" },
  { to: "/reports", label: "Reports", icon: FileSpreadsheet, section: "Reporting", rail: "Reports", capability: "export_reports", keywords: "excel export" },
  { to: "/reports?view=saved", label: "Saved Reports", icon: Star, section: "Reporting", rail: "Reports", capability: "export_reports", keywords: "excel export personal" },
  { to: "/data-center", label: "Data Center", icon: Database, section: "Data management", rail: "Data", keywords: "upload import snapshot publish" },
  { to: "/data-center/quality", label: "Data Quality", icon: ShieldCheck, section: "Data management", rail: "Data", capability: "view_plan", keywords: "issues validation" },
  { to: "/exclusions", label: "Global Exclusions", icon: CircleSlash, section: "Data management", rail: "Data", capability: "view_plan", keywords: "exclude ignore materials" },
  { to: "/data-center/history", label: "Snapshot History", icon: DatabaseBackup, section: "Data management", rail: "Data", capability: "view_plan", keywords: "publications restore" },
  { to: "/tasks?view=team", label: "Team Tasks", icon: UsersRound, section: "Administration", rail: "Tasks", capability: "participate_tasks", keywords: "to do" },
  { to: "/admin/users", label: "Users & Permissions", icon: Users, section: "Administration", rail: "Admin", capability: "manage_users", keywords: "accounts grants" },
  { to: "/admin/activity", label: "Activity Log", icon: History, section: "Administration", rail: "Admin", capability: "view_audit", keywords: "audit history" },
  { to: "/settings", label: "Settings", icon: Settings, section: "Administration", rail: "Admin", keywords: "theme appearance density rules" },
];

export function visibleNav(capabilities: readonly string[]): NavItem[] {
  return NAV.filter((item) => !item.capability || capabilities.includes(item.capability));
}

/** Entries by section or by icon, in menu order. */
export function groupBy(items: NavItem[], name: (item: NavItem) => string): [string, NavItem[]][] {
  return [...new Set(items.map(name))].map((n) => [n, items.filter((i) => name(i) === n)]);
}

/** The menu entry of an address: the most exact one whose path it starts with and whose query it has. */
export function findNav(pathname: string, search = ""): NavItem | undefined {
  const query = new URLSearchParams(search);
  return NAV.filter((item) => {
    const [path, wanted] = item.to.split("?") as [string, string?];
    const within = pathname === path || (path !== "/" && pathname.startsWith(`${path}/`));
    return within && [...new URLSearchParams(wanted)].every(([k, v]) => query.get(k) === v);
  }).sort((a, b) => b.to.length - a.to.length)[0];
}
