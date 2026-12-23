import { Suspense } from "react";
import { createBrowserRouter, Navigate, type RouteObject, useLocation } from "react-router";
import { useMe } from "@/auth/session";
import { GuestOnly, RequireAuth, RequireCapability } from "@/auth/guards";
import { Loading } from "@/components/ui/states";
import { DataCenterLayout } from "@/features/datacenter/DataCenterLayout";
import { PlanningLayout } from "@/features/planning/PlanningLayout";
import { AppShell } from "@/layout/AppShell";
import { ErrorPage } from "@/pages/ErrorPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { screen } from "./screens";

const changePasswordPage = screen(() => import("@/auth/ChangePasswordPage"), "ChangePasswordPage");
const loginPage = screen(() => import("@/auth/LoginPage"), "LoginPage");
const activityPage = screen(() => import("@/features/admin/ActivityPage"), "ActivityPage");
const usersPage = screen(() => import("@/features/admin/UsersPage"), "UsersPage");
const historyPage = screen(() => import("@/features/datacenter/HistoryPage"), "HistoryPage");
const importPage = screen(() => import("@/features/datacenter/ImportPage"), "ImportPage");
const qualityPage = screen(() => import("@/features/datacenter/QualityPage"), "QualityPage");
const overviewPage = screen(() => import("@/features/overview/OverviewPage"), "OverviewPage");
const exclusionsPage = screen(() => import("@/features/planning/ExclusionsPage"), "ExclusionsPage");
const materialPage = screen(() => import("@/features/planning/MaterialPage"), "MaterialPage");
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
  return me?.capabilities.includes("publish_data") ? importPage.element : <Navigate to="/data-center/quality" replace />;
}

/** The list of the former Material Explorer is part of the Material Plan. Its search, scope and order still apply there. */
function ExplorerMoved() {
  const query = new URLSearchParams(useLocation().search);
  query.delete("page");
  return <Navigate to={{ pathname: "/material-plan", search: query.toString() }} replace />;
}

/** `handle` reads the file of the screen ahead of time; see start.ts. */
export const routes: RouteObject[] = [
  {
    errorElement: <ErrorPage />,
    children: [
      { path: "/login", element: <GuestOnly><Suspense fallback={<Loading className="h-full" />}>{loginPage.element}</Suspense></GuestOnly>, handle: loginPage.prepare },
      {
        element: <RequireAuth />,
        children: [
          { path: "/account/password", element: <Suspense fallback={<Loading className="h-full" />}>{changePasswordPage.element}</Suspense>, handle: changePasswordPage.prepare },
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
                      { path: "/", element: overviewPage.element, handle: overviewPage.prepare },
                      { path: "/material-plan", element: materialPlanPage.element, handle: materialPlanPage.prepare },
                      { path: "/explorer", element: <ExplorerMoved />, handle: materialPlanPage.prepare },
                      { path: "/explorer/material", element: materialPage.element, handle: materialPage.prepare },
                      { path: "/mo-readiness", element: readinessPage.element, handle: readinessPage.prepare },
                      { path: "/overlap-review", element: overlapPage.element, handle: overlapPage.prepare },
                      { path: "/shortages", element: shortagesPage.element, handle: shortagesPage.prepare },
                      { path: "/procurement", element: procurementPage.element, handle: procurementPage.prepare },
                      { path: "/reports", element: <RequireCapability capability="export_reports">{reportsPage.element}</RequireCapability>, handle: reportsPage.prepare },
                    ],
                  },
                  { path: "/tasks", element: <RequireCapability capability="participate_tasks">{tasksPage.element}</RequireCapability>, handle: tasksPage.prepare },
                  { path: "/exclusions", element: <RequireCapability capability="view_plan">{exclusionsPage.element}</RequireCapability>, handle: exclusionsPage.prepare },
                  {
                    path: "/data-center",
                    element: <RequireCapability capability="view_plan"><DataCenterLayout /></RequireCapability>,
                    children: [
                      { index: true, element: <DataCenterHome />, handle: importPage.prepare },
                      { path: "quality", element: qualityPage.element, handle: qualityPage.prepare },
                      { path: "history", element: historyPage.element, handle: historyPage.prepare },
                    ],
                  },
                  { path: "/admin/users", element: <RequireCapability capability="manage_users">{usersPage.element}</RequireCapability>, handle: usersPage.prepare },
                  { path: "/admin/activity", element: <RequireCapability capability="view_audit">{activityPage.element}</RequireCapability>, handle: activityPage.prepare },
                  { path: "/settings", element: settingsPage.element, handle: settingsPage.prepare },
                  { path: "/settings/errors", element: <RequireCapability capability="manage_settings">{errorsPage.element}</RequireCapability>, handle: errorsPage.prepare },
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
