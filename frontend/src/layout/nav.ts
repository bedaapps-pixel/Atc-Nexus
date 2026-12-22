import {
  CircleSlash,
  ClipboardCheck,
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
  capability?: Capability;
  keywords?: string;
}

export const NAV: NavItem[] = [
  { to: "/", label: "Overview", icon: Gauge, section: "Workspace", capability: "view_plan", keywords: "dashboard kpi" },
  { to: "/tasks", label: "My Tasks", icon: ListChecks, section: "Workspace", capability: "participate_tasks", keywords: "to do" },
  { to: "/tasks?view=team", label: "Team Tasks", icon: UsersRound, section: "Workspace", capability: "participate_tasks", keywords: "to do" },
  { to: "/material-plan", label: "Material Plan", icon: LayoutList, section: "Planning", capability: "view_plan" },
  { to: "/explorer", label: "Material Explorer", icon: PackageSearch, section: "Planning", capability: "view_plan", keywords: "ledger fifo" },
  { to: "/mo-readiness", label: "MO Readiness", icon: ClipboardCheck, section: "Planning", capability: "view_plan", keywords: "orders manufacturing" },
  { to: "/shortages", label: "Shortage Analysis", icon: TrendingDown, section: "Planning", capability: "view_plan" },
  { to: "/procurement", label: "Procurement Follow-up", icon: Truck, section: "Procurement and reports", capability: "view_plan", keywords: "supplier po purchase expedite" },
  { to: "/reports", label: "Reports", icon: FileSpreadsheet, section: "Procurement and reports", capability: "export_reports", keywords: "excel export saved" },
  { to: "/data-center", label: "Data Center", icon: Database, section: "Data", keywords: "upload import snapshot publish" },
  { to: "/data-center/quality", label: "Data Quality", icon: ShieldCheck, section: "Data", capability: "view_plan", keywords: "issues validation" },
  { to: "/data-center/history", label: "Snapshot History", icon: DatabaseBackup, section: "Data", capability: "view_plan", keywords: "publications restore" },
  { to: "/exclusions", label: "Global Exclusions", icon: CircleSlash, section: "Data", capability: "view_plan", keywords: "exclude ignore materials" },
  { to: "/admin/users", label: "Users", icon: Users, section: "Administration", capability: "manage_users", keywords: "accounts grants" },
  { to: "/admin/activity", label: "Activity Log", icon: History, section: "Administration", capability: "view_audit", keywords: "audit history" },
  { to: "/settings", label: "Settings", icon: Settings, section: "Administration", keywords: "theme appearance density rules" },
];

export function visibleNav(capabilities: readonly string[]): NavItem[] {
  return NAV.filter((item) => !item.capability || capabilities.includes(item.capability));
}

/** The menu entry of an address: the longest path it starts with. */
export function findNav(pathname: string, search = ""): NavItem | undefined {
  if (pathname === "/tasks" && new URLSearchParams(search).get("view") === "team") return NAV.find((item) => item.to === "/tasks?view=team");
  return NAV.filter((item) => (item.to === "/" ? pathname === "/" : pathname === item.to || pathname.startsWith(`${item.to}/`))).sort((a, b) => b.to.length - a.to.length)[0];
}
