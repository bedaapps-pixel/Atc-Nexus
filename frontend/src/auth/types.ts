export type Role = "super_admin" | "engineer" | "viewer";
export type GrantName = "publish_data" | "manage_exclusions" | "approve_overlap" | "export_reports" | "task_manager";
export type Capability =
  | "view_plan"
  | "participate_tasks"
  | "export_reports"
  | "publish_data"
  | "manage_exclusions"
  | "approve_overlap"
  | "restore_snapshots"
  | "manage_users"
  | "manage_settings"
  | "view_audit"
  | "task_manager";

export type Theme = "light" | "dark" | "system";

export interface User {
  id: number;
  username: string;
  full_name: string;
  /** Address of the photo; it changes with the picture. */
  photo: string | null;
  role: Role;
  role_label: string;
  is_active: boolean;
  must_change_password: boolean;
  position: string;
  department: string;
  email: string;
  last_login: string | null;
  date_joined: string;
  updated_at: string;
  grants: GrantName[];
  capabilities: Capability[];
}

export interface Me extends User {
  preferences: { theme?: Theme; sidebar_collapsed?: boolean };
}

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  engineer: "Engineer",
  viewer: "Viewer",
};

export const GRANT_LABEL: Record<GrantName, string> = {
  publish_data: "Review and publish data",
  manage_exclusions: "Manage Global exclusions",
  approve_overlap: "Approve demand overlap",
  export_reports: "Export Excel",
  task_manager: "Task Manager",
};

/** Mirrors backend capabilities.GRANTABLE for the form; the server is the authority. */
export const GRANTABLE: Record<Role, GrantName[]> = {
  super_admin: [],
  engineer: ["publish_data", "manage_exclusions", "approve_overlap", "task_manager"],
  viewer: ["export_reports", "task_manager"],
};
