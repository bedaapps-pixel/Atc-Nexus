import { createBrowserRouter } from "react-router";
import { ChangePasswordPage } from "@/auth/ChangePasswordPage";
import { GuestOnly, RequireAuth, RequireCapability } from "@/auth/guards";
import { LoginPage } from "@/auth/LoginPage";
import { ActivityPage } from "@/features/admin/ActivityPage";
import { UsersPage } from "@/features/admin/UsersPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { AppShell } from "@/layout/AppShell";
import { NAV } from "@/layout/nav";
import { ModulePage, NotFoundPage } from "@/pages/ModulePage";

const pending = NAV.filter((n) => n.phase !== undefined);

export const routes = [
  { path: "/login", element: <GuestOnly><LoginPage /></GuestOnly> },
  {
    element: <RequireAuth />,
    children: [
      { path: "/account/password", element: <ChangePasswordPage /> },
      {
        element: <AppShell />,
        children: [
          ...pending.map((n) => ({ path: n.to, element: <ModulePage /> })),
          { path: "/admin/users", element: <RequireCapability capability="manage_users"><UsersPage /></RequireCapability> },
          { path: "/admin/activity", element: <RequireCapability capability="view_audit"><ActivityPage /></RequireCapability> },
          { path: "/settings", element: <SettingsPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
