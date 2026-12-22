import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUi } from "@/theme/theme";
import { admin, mockFetch, renderApp } from "@/test/utils";
import { findNav, NAV, visibleNav } from "./nav";

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  useUi.setState({ density: "compact" });
});

describe("Menu", () => {
  it("marks the entry of every address, the most exact one first", () => {
    for (const item of NAV) {
      const [path, search] = item.to.split("?") as [string, string?];
      expect(findNav(path, search ? `?${search}` : "")).toBe(item);
    }
    expect(findNav("/tasks", "?view=completed")?.label).toBe("My Tasks");
    expect(findNav("/data-center/quality/9")?.label).toBe("Data Quality");
    expect(findNav("/data-centered")).toBeUndefined();
    expect(findNav("/explorer/material")?.label).toBe("Material Plan"); // its list moved, its address did not
  });

  it("shows only what the user may open", () => {
    expect(visibleNav(["participate_tasks"]).map((i) => i.label)).toEqual(["My Tasks", "Data Center", "Team Tasks", "Settings"]);
  });
});

describe("Settings", () => {
  it("keeps the chosen table row height", async () => {
    mockFetch((url) => (url.endsWith("/auth/me") ? { status: 200, body: admin } : url.endsWith("/rules") ? { status: 200, body: { rule_version: "1", rules: [] } } : undefined));
    renderApp("/settings");
    const rows = within(await screen.findByRole("radiogroup", { name: "Table rows" }));
    expect(rows.getByRole("radio", { name: "Compact" })).toBeChecked();
    await userEvent.setup().click(rows.getByRole("radio", { name: "Comfortable" }));
    expect(rows.getByRole("radio", { name: "Comfortable" })).toBeChecked();
    expect(localStorage.getItem("nexus-density")).toBe("comfortable");
  });
});
