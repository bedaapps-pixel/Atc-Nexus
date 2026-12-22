import { type ComponentType, lazy, type ReactNode, Suspense } from "react";
import { createBrowserRouter, Navigate } from "react-router";
import { useMe } from "@/auth/session";
import { GuestOnly, RequireAuth, RequireCapability } from "@/auth/guards";
import { Spinner } from "@/components/ui/states";
import { DataCenterLayout } from "@/features/datacenter/DataCenterLayout";
import { PlanningLayout } from "@/features/planning/PlanningLayout";
import { AppShell } from "@/layout/AppShell";
import { ErrorPage } from "@/pages/ErrorPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

/** Each screen is a file of its own, read when it is first opened. */
function screen<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): ReactNode {
  // Nothing arrives when the file belongs to an earlier version of the site: the page is then reloading.
  const Screen = lazy(() => load().then((file: Record<K, ComponentType> | undefined) => (file ? { default: file[name] as ComponentType } : new Promise<never>(() => undefined))));
  return <Screen />;
}

const changePasswordPage = <Suspense fallback={<Spinner className="h-full" />}>{screen(() => import("@/auth/ChangePasswordPage"), "ChangePasswordPage")}</Suspense>;
const loginPage = <Suspense fallback={<Spinner className="h-full" />}>{screen(() => import("@/auth/LoginPage"), "LoginPage")}</Suspense>;
const activityPage = screen(() => import("@/features/admin/ActivityPage"), "ActivityPage");
const usersPage = screen(() => import("@/features/admin/UsersPage"), "UsersPage");
const historyPage = screen(() => import("@/features/datacenter/HistoryPage"), "HistoryPage");
const importPage = screen(() => import("@/features/datacenter/ImportPage"), "ImportPage");
const qualityPage = screen(() => import("@/features/datacenter/QualityPage"), "QualityPage");
const overviewPage = screen(() => import("@/features/overview/OverviewPage"), "OverviewPage");
const exclusionsPage = screen(() => import("@/features/planning/ExclusionsPage"), "ExclusionsPage");
const explorerPage = screen(() => import("@/features/planning/ExplorerPage"), "ExplorerPage");
const materialPage = screen(() => import("@/features/planning/ExplorerPage"), "MaterialPage");
const materialPlanPage = screen(() => import("@/features/planning/MaterialPlanPage"), "MaterialPlanPage");
const overlapPage = screen(() => import("@/features/planning/OverlapPage"), "OverlapPage");
const procurementPage = screen(() => import("@/features/planning/ProcurementPage"), "ProcurementPage");
const readinessPage = screen(() => import("@/features/planning/ReadinessPage"), "ReadinessPage");
const shortagesPage = screen(() => import("@/features/planning/ShortagesPage"), "ShortagesPage");
const reportsPage = screen(() => import("@/features/reports/ReportsPage"), "ReportsPage");
const settingsPage = screen(() => import("@/features/settings/SettingsPage"), "SettingsPage");
const tasksPage = screen(() => import("@/features/tasks/TasksPage"), "TasksPage");
const errorsPage = screen(() => import("@/features/settings/ErrorsPage"), "ErrorsPage");

/** Uploading needs the publish permission; everyone else starts on Data Quality. */
function DataCenterHome() {
  const { data: me } = useMe();
  return me?.capabilities.includes("publish_data") ? importPage : <Navigate to="/data-center/quality" replace />;
}

export const routes = [
  {
    errorElement: <ErrorPage />,
    children: [
      { path: "/login", element: <GuestOnly>{loginPage}</GuestOnly> },
      {
        element: <RequireAuth />,
        children: [
          { path: "/account/password", element: changePasswordPage },
          {
            element: <AppShell />,
            children: [
              {
                // Only the screen is replaced when one fails; the menu stays.
                errorElement: <ErrorPage />,
                children: [
                  {
                    element: <RequireCapability capability="view_plan"><PlanningLayout /></RequireCapability>,
                    children: [
                      { path: "/", element: overviewPage },
                      { path: "/material-plan", element: materialPlanPage },
                      { path: "/explorer", element: explorerPage },
                      { path: "/explorer/material", element: materialPage },
                      { path: "/mo-readiness", element: readinessPage },
                      { path: "/overlap-review", element: overlapPage },
                      { path: "/shortages", element: shortagesPage },
                      { path: "/procurement", element: procurementPage },
                      { path: "/reports", element: <RequireCapability capability="export_reports">{reportsPage}</RequireCapability> },
                    ],
                  },
                  { path: "/tasks", element: <RequireCapability capability="participate_tasks">{tasksPage}</RequireCapability> },
                  { path: "/exclusions", element: <RequireCapability capability="view_plan">{exclusionsPage}</RequireCapability> },
                  {
                    path: "/data-center",
                    element: <RequireCapability capability="view_plan"><DataCenterLayout /></RequireCapability>,
                    children: [
                      { index: true, element: <DataCenterHome /> },
                      { path: "quality", element: qualityPage },
                      { path: "history", element: historyPage },
                    ],
                  },
                  { path: "/admin/users", element: <RequireCapability capability="manage_users">{usersPage}</RequireCapability> },
                  { path: "/admin/activity", element: <RequireCapability capability="view_audit">{activityPage}</RequireCapability> },
                  { path: "/settings", element: settingsPage },
                  { path: "/settings/errors", element: <RequireCapability capability="manage_settings">{errorsPage}</RequireCapability> },
                  { path: "*", element: <NotFoundPage /> },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
