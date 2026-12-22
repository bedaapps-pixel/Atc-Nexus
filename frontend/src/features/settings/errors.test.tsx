import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { reloadForUpdate, reportError } from "@/lib/monitor";
import { admin, engineer, mockFetch, renderApp } from "@/test/utils";

const row = {
  id: 7, source: "worker", source_label: "Background work", kind: "ValueError", message: "Bad file", location: "apps/x.py, run", count: 3,
  first_seen: "2026-12-21T08:00:00Z", last_seen: "2026-12-22T08:00:00Z", status: "open", resolved_by: null, resolved_at: null,
};
const detail = { ...row, trace: "Traceback: line 1", version: "1.0.0", context: { job: "reports.build", user: "" } };

const inbox = { unread: 1, results: [{ id: 1, kind: "error", title: "A new error was recorded", body: "ValueError: Bad file", task_id: null, revision: null, created_at: row.last_seen, read: true }] };

function serve(me: object) {
  return mockFetch((url, init) => {
    if (url.endsWith("/auth/me")) return { status: 200, body: me };
    if (url.includes("/errors/browser")) return { status: 204 };
    if (url.includes("/errors/7")) return { status: 200, body: init?.method === "PATCH" ? { ...detail, status: "resolved" } : detail };
    if (url.includes("/errors/")) return { status: 200, body: { count: 1, next: null, previous: null, results: [row], open: 1 } };
    if (url.includes("/notifications/")) return { status: 200, body: inbox };
    return undefined;
  });
}

afterEach(() => vi.restoreAllMocks());

describe("Errors page", () => {
  it("opens from the notification, shows the trace and resolves", async () => {
    const calls = serve(admin);
    renderApp("/no-such-page");
    await userEvent.click(await screen.findByRole("button", { name: /Notifications/ }));
    await userEvent.click(await screen.findByRole("button", { name: /A new error was recorded/ }));
    await userEvent.click(await screen.findByRole("button", { name: "ValueError" }));
    expect(await screen.findByText("Traceback: line 1")).toBeInTheDocument();
    expect(screen.getByText("reports.build")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mark as resolved" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(JSON.parse(String(calls.find((c) => c.init?.method === "PATCH")!.init!.body))).toEqual({ status: "resolved" });
  });

  it("is closed to others", async () => {
    serve(engineer);
    renderApp("/settings/errors");
    expect(await screen.findByText("You do not have access to this page")).toBeInTheDocument();
  });
});

describe("reportError", () => {
  it("sends an unexpected failure once, without the search terms of the page", async () => {
    const calls = serve(admin);
    window.history.replaceState(null, "", "/shortages?search=secret");
    const failure = new TypeError("x is undefined");
    reportError(failure);
    reportError(failure);
    await waitFor(() => expect(calls.some((c) => c.url.includes("/errors/browser"))).toBe(true));
    const sent = calls.filter((c) => c.url.includes("/errors/browser"));
    expect(sent).toHaveLength(1);
    expect(JSON.parse(String(sent[0]!.init!.body))).toMatchObject({ kind: "TypeError", message: "x is undefined", path: "/shortages" });
    expect(String(sent[0]!.init!.body)).not.toContain("secret");
  });

  it("leaves out answers of the server and browser extensions", () => {
    const calls = serve(admin);
    reportError(new ApiError(500, "error", "Request failed"));
    const foreign = new Error("foreign");
    foreign.stack = "at chrome-extension://abc/x.js:1:1";
    reportError(foreign);
    reportError(undefined);
    expect(calls).toHaveLength(0);
  });
});

it("reloads once after an update of the site", () => {
  sessionStorage.setItem("nexus.reloaded", String(1_000_000));
  expect(reloadForUpdate(1_030_000)).toBe(false);
});
