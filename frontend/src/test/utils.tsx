import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { makeQueryClient, Providers } from "@/app/Providers";
import { routes } from "@/app/router";
import type { Me } from "@/auth/types";

export const engineer: Me = {
  id: 2,
  username: "eng1",
  full_name: "Eng One",
  photo: null,
  role: "engineer",
  role_label: "Engineer",
  is_active: true,
  must_change_password: false,
  position: "",
  department: "Planning",
  email: "",
  last_login: null,
  date_joined: "2026-12-01T08:00:00Z",
  updated_at: "2026-12-01T08:00:00Z",
  grants: [],
  capabilities: ["participate_tasks", "export_reports", "view_plan"],
  preferences: {},
};

export const admin: Me = {
  ...engineer,
  id: 1,
  username: "owner",
  full_name: "Plant Owner",
  role: "super_admin",
  role_label: "Super Admin",
  capabilities: ["approve_overlap", "export_reports", "manage_exclusions", "manage_settings", "manage_users", "participate_tasks", "publish_data", "restore_snapshots", "task_manager", "view_audit", "view_plan"],
};

type Handler = (url: string, init?: RequestInit) => { status: number; body?: unknown } | undefined;

export function mockFetch(handler: Handler) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init });
    if (url.endsWith("/auth/csrf")) {
      document.cookie = "nexus_csrf=token123";
      return new Response("{}", { status: 200 });
    }
    const r = handler(url, init) ?? { status: 404, body: { code: "not_found", message: "Not found" } };
    return new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), {
      status: r.status,
      headers: { "Content-Type": "application/json" },
    });
  });
  return calls;
}

export function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = makeQueryClient();
  const utils = render(
    <Providers client={client}>
      <RouterProvider router={router} />
    </Providers>,
  );
  return { router, client, ...utils };
}
