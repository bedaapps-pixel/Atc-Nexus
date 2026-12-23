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
  /** Name under the icon when the menu is collapsed. Entries that share one belong together: the first one the user may open leads. */
  rail: string;
  /** Below the line in the menu: preparing the data and running the application, not the day's work. */
  manage?: boolean;
  capability?: Capability;
  keywords?: string;
  /** Other paths that belong to this entry. */
  also?: string[];
}

/** In the order of the day: what needs attention, what is short, which orders wait, whom to chase. */
export const NAV: NavItem[] = [
  { to: "/", label: "Overview", icon: Gauge, rail: "Overview", capability: "view_plan", keywords: "dashboard kpi" },
  { to: "/material-plan", label: "Material Plan", icon: LayoutList, rail: "Plan", capability: "view_plan", keywords: "material explorer stock only ledger fifo", also: ["/explorer"] },
  { to: "/shortages", label: "Shortage Analysis", icon: TrendingDown, rail: "Shortages", capability: "view_plan" },
  { to: "/mo-readiness", label: "MO Readiness", icon: ClipboardCheck, rail: "Orders", capability: "view_plan", keywords: "orders manufacturing" },
  { to: "/overlap-review", label: "Overlap Review", icon: CopyCheck, rail: "Orders", capability: "view_plan", keywords: "mo pcon duplicate demand approve" },
  { to: "/procurement", label: "Procurement Follow-up", icon: Truck, rail: "Procurement", capability: "view_plan", keywords: "supplier po purchase expedite late qc hold verify" },
  { to: "/tasks", label: "My Tasks", icon: ListChecks, rail: "Tasks", capability: "participate_tasks", keywords: "to do" },
  { to: "/tasks?view=team", label: "Team Tasks", icon: UsersRound, rail: "Tasks", capability: "participate_tasks", keywords: "to do" },
  { to: "/reports", label: "Reports", icon: FileSpreadsheet, rail: "Reports", capability: "export_reports", keywords: "excel export" },
  { to: "/reports?view=saved", label: "Saved Reports", icon: Star, rail: "Reports", capability: "export_reports", keywords: "excel export personal" },
  { to: "/data-center", label: "Data Center", icon: Database, rail: "Data", manage: true, keywords: "upload import snapshot publish" },
  { to: "/data-center/quality", label: "Data Quality", icon: ShieldCheck, rail: "Data", manage: true, capability: "view_plan", keywords: "issues validation" },
  { to: "/exclusions", label: "Global Exclusions", icon: CircleSlash, rail: "Data", manage: true, capability: "view_plan", keywords: "exclude ignore materials" },
  { to: "/data-center/history", label: "Snapshot History", icon: DatabaseBackup, rail: "Data", manage: true, capability: "view_plan", keywords: "publications restore" },
  { to: "/admin/users", label: "Users & Permissions", icon: Users, rail: "Admin", manage: true, capability: "manage_users", keywords: "administration accounts grants" },
  { to: "/admin/activity", label: "Activity Log", icon: History, rail: "Admin", manage: true, capability: "view_audit", keywords: "administration audit history" },
  { to: "/settings", label: "Settings", icon: Settings, rail: "Settings", manage: true, keywords: "administration theme appearance density rules" },
];

export function visibleNav(capabilities: readonly string[]): NavItem[] {
  return NAV.filter((item) => !item.capability || capabilities.includes(item.capability));
}

export interface NavGroup {
  rail: string;
  /** What stands in the menu; the others open under it. */
  head: NavItem;
  rest: NavItem[];
  /** The first group below the line. */
  line: boolean;
}

export function navGroups(items: NavItem[]): NavGroup[] {
  const firstManaged = items.find((i) => i.manage)?.rail;
  return [...new Set(items.map((i) => i.rail))].map((rail) => {
    const [head, ...rest] = items.filter((i) => i.rail === rail);
    return { rail, head: head!, rest, line: rail === firstManaged };
  });
}

/** The menu entry of an address: the most exact one whose path it starts with and whose query it has. */
export function findNav(pathname: string, search = ""): NavItem | undefined {
  const query = new URLSearchParams(search);
  return NAV.filter((item) => {
    const [path, wanted] = item.to.split("?") as [string, string?];
    const within = [path, ...(item.also ?? [])].some((p) => pathname === p || (p !== "/" && pathname.startsWith(`${p}/`)));
    return within && [...new URLSearchParams(wanted)].every(([k, v]) => query.get(k) === v);
  }).sort((a, b) => b.to.length - a.to.length)[0];
}
