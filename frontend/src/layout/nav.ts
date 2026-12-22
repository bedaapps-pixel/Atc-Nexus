import {
  Boxes,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  Gauge,
  History,
  LayoutList,
  ListChecks,
  type LucideIcon,
  PackageSearch,
  Settings,
  TrendingDown,
  Truck,
  Users,
} from "lucide-react";
import type { Capability } from "@/auth/types";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  section: string;
  capability?: Capability;
  /** Phase in docs/IMPLEMENTATION_PLAN.md that delivers the screen; absent when live. */
  phase?: number;
  keywords?: string;
}

export const NAV: NavItem[] = [
  { to: "/", label: "Overview", icon: Gauge, section: "Planning", phase: 7, keywords: "dashboard kpi" },
  { to: "/material-plan", label: "Material Plan", icon: LayoutList, section: "Planning", phase: 4 },
  { to: "/explorer", label: "Material Explorer", icon: PackageSearch, section: "Planning", phase: 4, keywords: "ledger fifo" },
  { to: "/mo-readiness", label: "MO Readiness", icon: ClipboardCheck, section: "Planning", phase: 4, keywords: "orders manufacturing" },
  { to: "/shortages", label: "Shortage Analysis", icon: TrendingDown, section: "Planning", phase: 4 },
  { to: "/procurement", label: "Procurement Follow-up", icon: Truck, section: "Procurement", phase: 5, keywords: "supplier po purchase expedite" },
  { to: "/tasks", label: "Team Tasks", icon: ListChecks, section: "Work", phase: 7, keywords: "to do" },
  { to: "/reports", label: "Reports", icon: FileSpreadsheet, section: "Work", phase: 6, keywords: "excel export" },
  { to: "/data-center", label: "Data Center", icon: Database, section: "Data", keywords: "upload import snapshot publish quality history restore" },
  { to: "/admin/users", label: "Users", icon: Users, section: "Administration", capability: "manage_users", keywords: "accounts grants" },
  { to: "/admin/activity", label: "Activity Log", icon: History, section: "Administration", capability: "view_audit", keywords: "audit history" },
  { to: "/settings", label: "Settings", icon: Settings, section: "Administration", keywords: "theme appearance rules" },
];

export const PLACEHOLDER_ICON = Boxes;

export function visibleNav(capabilities: readonly string[]): NavItem[] {
  return NAV.filter((item) => !item.capability || capabilities.includes(item.capability));
}

export function findNav(pathname: string): NavItem | undefined {
  return NAV.find((item) => (item.to === "/" ? pathname === "/" : pathname.startsWith(item.to)));
}
