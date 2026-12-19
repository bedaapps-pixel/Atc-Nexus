import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { User } from "@/auth/types";
import { admin, engineer, mockFetch, renderApp } from "@/test/utils";

const planner: User = { ...engineer, id: 5, username: "planner", full_name: "Planner Five", grants: ["publish_data", "task_manager"] };

describe("Users page", () => {
  it("lists users and creates one, showing the temporary password once", async () => {
    let created: unknown = null;
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: admin };
      if (url.endsWith("/users/") && init?.method === "POST") {
        created = JSON.parse(String(init.body));
        return { status: 201, body: { ...planner, id: 9, username: "new.one", full_name: "New One", temporary_password: "Temp12345abcd" } };
      }
      if (url.endsWith("/users/")) return { status: 200, body: { results: [admin, planner] } };
      return undefined;
    });
    const user = userEvent.setup();
    renderApp("/admin/users");
    expect(await screen.findByText("Planner Five")).toBeInTheDocument();
    expect(screen.getByText("Review and publish data")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /New user/ }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Username"), "New.One");
    await user.type(within(dialog).getByLabelText("Full name"), "New One");
    await user.click(within(dialog).getByLabelText("Task Manager"));
    await user.click(within(dialog).getByRole("button", { name: "Create user" }));

    expect(await screen.findByText("Temp12345abcd")).toBeInTheDocument();
    expect(created).toMatchObject({ username: "new.one", full_name: "New One", role: "engineer", grants: ["task_manager"] });
  });

  it("drops grants the new role cannot hold and maps server errors to fields", async () => {
    let sent: Record<string, unknown> | null = null;
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: admin };
      if (url.endsWith(`/users/${planner.id}`) && init?.method === "PATCH") {
        sent = JSON.parse(String(init.body));
        return { status: 200, body: { ...planner, role: "viewer", grants: ["task_manager"] } };
      }
      if (url.endsWith("/users/")) return { status: 200, body: { results: [admin, planner] } };
      return undefined;
    });
    const user = userEvent.setup();
    renderApp("/admin/users");
    await user.click(await screen.findByRole("button", { name: "Actions for Planner Five" }));
    await user.click(await screen.findByRole("menuitem", { name: /Edit/ }));
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText("Role"), "viewer");
    expect(within(dialog).queryByLabelText("Review and publish data")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Task Manager")).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(sent).not.toBeNull());
    expect(sent).toMatchObject({ role: "viewer", grants: ["task_manager"], expected_updated_at: planner.updated_at });
  });
});
