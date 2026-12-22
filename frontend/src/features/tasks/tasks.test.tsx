import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FollowUp } from "@/features/planning/api";
import { usePanel } from "@/features/planning/panel";
import { forgetViewedRevision } from "@/lib/revision";
import { engineer, mockFetch, renderApp } from "@/test/utils";
import type { TaskDetail } from "./api";

const me = { id: engineer.id, full_name: engineer.full_name, photo: null };
const anna = { id: 7, full_name: "Anna Ali", photo: null };
const task: TaskDetail = {
  id: 5, title: "Confirm delivery date OIL (PO-9)", description: "", status: "open", created_by: anna, created_at: "2026-12-10T08:00:00Z", assignee: me, assigned_at: "2026-12-18T08:00:00Z", completed_by: null, completed_at: null,
  updated_at: "2026-12-18T08:00:00Z", material_code: "OIL", material_uom: "L", order_ref: "", po: "PO-9", action: "late", pending_days: 4, total_age: 12, can_manage: true,
  history: [{ kind: "created", at: "2026-12-10T08:00:00Z", by: anna }, { kind: "assigned", at: "2026-12-18T08:00:00Z", by: anna, to: me, text: "Your vendor" }],
};
const line: FollowUp = {
  id: "late|OIL|L|tr:3", action: "late", code: "OIL", uom: "L", name: "Oil", category: "", quantity: "4", open_qty: "12", supplier: "Gulf Oils", origin: "Local", po: "PO-9", transfer: "IN/9", scheduled: "2026-11-20", usable: null, target_date: null,
  target_passed: false, days: 26, earliest_need: "2026-12-10", affected_count: 1, affected_orders: ["P/MO/2"], what: "12 L on PO-9 was due 20 Nov 2026, 26 days ago.", next_step: "Get a confirmed delivery date from Gulf Oils.", source_key: "late|OIL|L|PO-9|IN/9", task: null,
};
const active = { revision: 4, changed_at: null, exclusions: { applied: 1, wanted: 1 }, batch: { id: 9, publication: 3, snapshot_date: "2026-12-16", published_at: "2026-12-16T08:00:00Z", published_by: null, rule_version: "1", files: [], summary: {} } };

function serve(over: Partial<TaskDetail> = {}, post?: (url: string) => { status: number; body?: unknown }) {
  return mockFetch((url, init) => {
    if (init?.method === "POST") return post?.(url) ?? { status: 200, body: { ...task, ...over } };
    const path = url.split("?")[0]!.replace("/api/v1", "");
    const body: Record<string, unknown> = {
      "/auth/me": engineer, "/snapshots/active": active, "/tasks/people": { results: [anna, me] }, "/tasks/5": { ...task, ...over }, "/tasks/": { count: 1, results: [{ ...task, ...over }], counts: { mine: 1, team: 3 } },
      "/plan/facets": { categories: [], uoms: [], groups: [], sec_items: [], states: [], suppliers: [] },
      "/procurement/actions": { count: 1, results: [line], action_counts: { late: 1 }, groups: [{ key: "Gulf Oils", label: "Gulf Oils", note: "", lines: 1, earliest_need: null }] },
    };
    return path in body ? { status: 200, body: body[path] } : undefined;
  });
}
const sent = (calls: ReturnType<typeof serve>, end: string) => JSON.parse(calls.find((c) => c.init?.method === "POST" && c.url.endsWith(end))!.init!.body as string);

beforeEach(() => {
  vi.restoreAllMocks();
  forgetViewedRevision();
  usePanel.setState({ stack: [], wide: false });
});

describe("Procurement Follow-up", () => {
  it("explains a line and opens a task linked to it", async () => {
    const calls = serve({}, () => ({ status: 201, body: task }));
    renderApp("/procurement");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Details for OIL PO-9" }));
    expect(screen.getByText("Get a confirmed delivery date from Gulf Oils.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create task for OIL PO-9" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Title")).toHaveValue("Confirm delivery date OIL (PO-9)");
    await user.selectOptions(await within(dialog).findByLabelText("Assign to"), "Anna Ali");
    await user.click(within(dialog).getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent(calls, "/tasks/")).toMatchObject({ assignee: 7, material_code: "OIL", material_uom: "L", po: "PO-9", action: "late", source_key: line.source_key });
  });

  it("filters by supplier and action", async () => {
    const calls = serve();
    renderApp("/procurement");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "1 Late delivery" }));
    await user.click(await screen.findByRole("button", { name: "Gulf Oils 1" }));
    await waitFor(() => expect(calls.some((c) => c.url.includes("action=late") && c.url.includes("group=Gulf+Oils") && c.url.includes("revision=4"))).toBe(true));
  });
});

describe("Team Tasks", () => {
  it("shows both clocks and hands over from the holder on screen", async () => {
    const calls = serve();
    renderApp("/tasks");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: task.title }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText("4 days")).toBeInTheDocument();
    expect(within(panel).getByText("12 days")).toBeInTheDocument();
    expect(within(panel).getByText("Your vendor")).toBeInTheDocument();
    await user.selectOptions(within(panel).getByLabelText("Hand over to"), await within(panel).findByRole("option", { name: "Anna Ali" }));
    await user.click(within(panel).getByRole("button", { name: "Hand over" }));
    await waitFor(() => expect(sent(calls, "/tasks/5/assign")).toEqual({ holder: engineer.id, assignee: 7, note: "" }));
  });

  it("lets others comment but not complete", async () => {
    serve({ can_manage: false, assignee: anna });
    renderApp("/tasks?view=team");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: task.title }));
    expect(await screen.findByRole("textbox", { name: "Comment" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete task" })).not.toBeInTheDocument();
  });

  it("says when somebody else changed the task first", async () => {
    serve({}, () => ({ status: 409, body: { code: "stale_record", message: "This task was handed over meanwhile. Refresh and try again." } }));
    renderApp("/tasks");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: task.title }));
    await user.click(await screen.findByRole("button", { name: "Complete task" }));
    expect(await screen.findByText(/handed over meanwhile/)).toBeInTheDocument();
  });
});
