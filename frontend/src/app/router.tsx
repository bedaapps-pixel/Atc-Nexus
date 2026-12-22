import { createBrowserRouter, Navigate } from "react-router";
import { useMe } from "@/auth/session";
import { ChangePasswordPage } from "@/auth/ChangePasswordPage";
import { GuestOnly, RequireAuth, RequireCapability } from "@/auth/guards";
import { LoginPage } from "@/auth/LoginPage";
import { ActivityPage } from "@/features/admin/ActivityPage";
import { UsersPage } from "@/features/admin/UsersPage";
import { DataCenterLayout } from "@/features/datacenter/DataCenterLayout";
import { HistoryPage } from "@/features/datacenter/HistoryPage";
import { ImportPage } from "@/features/datacenter/ImportPage";
import { QualityPage } from "@/features/datacenter/QualityPage";
import { OverviewPage } from "@/features/overview/OverviewPage";
import { ExclusionsPage } from "@/features/planning/ExclusionsPage";
import { ExplorerPage, MaterialPage } from "@/features/planning/ExplorerPage";
import { MaterialPlanPage } from "@/features/planning/MaterialPlanPage";
import { OverlapPage } from "@/features/planning/OverlapPage";
import { PlanningLayout } from "@/features/planning/PlanningLayout";
import { ProcurementPage } from "@/features/planning/ProcurementPage";
import { ReadinessPage } from "@/features/planning/ReadinessPage";
import { ShortagesPage } from "@/features/planning/ShortagesPage";
import { ReportsPage } from "@/features/reports/ReportsPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { TasksPage } from "@/features/tasks/TasksPage";
import { AppShell } from "@/layout/AppShell";
import { NotFoundPage } from "@/pages/NotFoundPage";

/** Uploading needs the publish permission; everyone else starts on Data Quality. */
function DataCenterHome() {
  const { data: me } = useMe();
  return me?.capabilities.includes("publish_data") ? <ImportPage /> : <Navigate to="/data-center/quality" replace />;
}

export const routes = [
  { path: "/login", element: <GuestOnly><LoginPage /></GuestOnly> },
  {
    element: <RequireAuth />,
    children: [
      { path: "/account/password", element: <ChangePasswordPage /> },
      {
        element: <AppShell />,
        children: [
          {
            element: <RequireCapability capability="view_plan"><PlanningLayout /></RequireCapability>,
            children: [
              { path: "/", element: <OverviewPage /> },
              { path: "/material-plan", element: <MaterialPlanPage /> },
              { path: "/explorer", element: <ExplorerPage /> },
              { path: "/explorer/material", element: <MaterialPage /> },
              { path: "/mo-readiness", element: <ReadinessPage /> },
              { path: "/overlap-review", element: <OverlapPage /> },
              { path: "/shortages", element: <ShortagesPage /> },
              { path: "/procurement", element: <ProcurementPage /> },
              { path: "/reports", element: <RequireCapability capability="export_reports"><ReportsPage /></RequireCapability> },
            ],
          },
          { path: "/tasks", element: <RequireCapability capability="participate_tasks"><TasksPage /></RequireCapability> },
          { path: "/exclusions", element: <RequireCapability capability="view_plan"><ExclusionsPage /></RequireCapability> },
          {
            path: "/data-center",
            element: <RequireCapability capability="view_plan"><DataCenterLayout /></RequireCapability>,
            children: [
              { index: true, element: <DataCenterHome /> },
              { path: "quality", element: <QualityPage /> },
              { path: "history", element: <HistoryPage /> },
            ],
          },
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
