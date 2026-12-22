import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { admin, engineer, mockFetch, renderApp } from "@/test/utils";

const system = { version: "1.0.0", rule_version: "1.0", database: "ok", cache: "ok", worker: "unavailable", last_backup: { at: new Date(Date.now() - 48 * 3_600_000).toISOString(), name: "nexus-1", bytes: 5_242_880 } };

function serve(me: object, over: object = {}) {
  return mockFetch((url) => {
    const bodies: Record<string, unknown> = {
      "/auth/me": me, "/rules": { rule_version: "1.0", rules: [] }, "/system": { ...system, ...over },
      "/notifications/": { unread: 0, results: [] }, "/favorites/": { results: [] },
      "/snapshots/active": { revision: 0, batch: null, exclusions: { applied: 0, wanted: 0 } },
    };
    const path = url.replace("/api/v1", "").split("?")[0]!;
    return path in bodies ? { status: 200, body: bodies[path] } : undefined;
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

const card = async (name: string) => (await screen.findByRole("heading", { name })).parentElement!;

describe("Settings", () => {
  it("warns an administrator about a stopped worker and a late backup", async () => {
    serve(admin);
    renderApp("/settings");
    const box = within(await card("System"));
    expect(await box.findByText("1.0.0")).toBeInTheDocument();
    expect(box.getByText("Not available")).toBeInTheDocument();
    expect(box.getByText("(5 MB)")).toBeInTheDocument();
    expect(box.getByText("Older than expected")).toBeInTheDocument();
  });

  it("says when no backup was ever recorded", async () => {
    serve(admin, { last_backup: null });
    renderApp("/settings");
    expect(await within(await card("System")).findByText("None recorded")).toBeInTheDocument();
  });

  it("shows others their profile only", async () => {
    const calls = serve({ ...engineer, position: "Planner", grants: ["publish_data"] });
    renderApp("/settings");
    const box = within(await card("Profile"));
    expect(box.getByText("Planner")).toBeInTheDocument();
    expect(box.getByText("Review and publish data")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "System" })).toBeNull();
    expect(calls.some((c) => c.url.endsWith("/system"))).toBe(false);
  });
});
