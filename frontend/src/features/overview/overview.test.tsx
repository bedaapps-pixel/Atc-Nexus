import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePanel } from "@/features/planning/panel";
import { forgetViewedRevision } from "@/lib/revision";
import { engineer, mockFetch, renderApp } from "@/test/utils";
import type { Overview } from "./api";

const active = {
  revision: 4, changed_at: "2026-12-16T08:00:00Z", exclusions: { applied: 2, wanted: 2 },
  batch: { id: 9, publication: 3, snapshot_date: "2026-12-16", published_at: "2026-12-16T08:00:00Z", published_by: "Eng One", rule_version: "1", files: [], summary: {} },
};
const overview: Overview = {
  status_counts: { ready_now: 1790, uncovered_shortage: 1 }, orders_total: 1791,
  material_counts: { purchase: 350, expedite: 67, late: 271, qc_review: 1 }, materials_total: 512,
  months: [{ month: "2026-12-01", label: "Dec 2026", offset: 0, counts: { ready_now: 1000, uncovered_shortage: 1 } }, { month: "2027-01-01", label: "Jan 2027", offset: 1, counts: { ready_now: 790 } }],
  critical: [
    { code: "CU/1", uom: "KG", name: "Copper", action: "purchase", actions: ["purchase", "late"], quantity: "1234.5", figure: "uncovered_in_range", affected_count: 40, earliest_need: "2026-12-10" },
    { code: "ODD", uom: "KG", name: "", action: "verify", actions: ["verify"], quantity: null, figure: null, affected_count: 2, earliest_need: null },
  ],
  suppliers: [{ supplier: "Vendor A", receipts: 9, max_days: 31, orders: 12 }], supplier_count: 1,
  exposure: [{ origin: "Local", late: 5, expedite: 2 }, { origin: "Import", late: 4, expedite: 0 }, { origin: "Unknown", late: 0, expedite: 0 }],
  causes: [
    { key: "delivery", label: "Delivery date not confirmed", next_step: "Get a confirmed date from the supplier", action: "late", count: 5, also_blocked: 2 },
    { key: "verify", label: "Incoming quantity does not match", next_step: "Compare it with the open receipts in Odoo", action: "verify", count: 1, also_blocked: 0 },
  ],
  awaiting: 6, one_blocker: 8, overdue_receipts: 9, due_week: 3, held: 4,
};
const note = (id: number, over = {}) => ({ id, kind: "task_assigned", title: `Bo assigned you a task: Call ${id}`, body: "", task_id: 5, revision: null, created_at: "2026-12-16T08:00:00Z", read: false, ...over });

function serve(over: Record<string, unknown> = {}) {
  let inbox = { unread: 2, results: [note(8), note(7, { kind: "revision", title: "New planning data was published", task_id: null }), note(6, { read: true })] };
  return mockFetch((url, init) => {
    const path = url.split("?")[0]!.replace("/api/v1", "");
    if (path === "/notifications/read") {
      const body = JSON.parse(init!.body as string);
      const results = inbox.results.map((n) => ({ ...n, read: n.read || n.id === body.id || n.id <= (body.up_to ?? 0) }));
      inbox = { unread: results.filter((n) => !n.read).length, results };
      return { status: 200, body: inbox };
    }
    const bodies: Record<string, unknown> = {
      "/auth/me": engineer, "/snapshots/active": active, "/plan/overview": overview, "/notifications/": inbox,
      "/tasks/": { count: 0, results: [], counts: { mine: 0, team: 0 } }, ...over,
    };
    return path in bodies ? { status: 200, body: bodies[path] } : undefined;
  });
}
const query = (el: HTMLElement) => Object.fromEntries(new URL(el.getAttribute("href")!, "http://x").searchParams);

beforeEach(() => {
  vi.restoreAllMocks();
  forgetViewedRevision();
  localStorage.clear();
  usePanel.setState({ stack: [], wide: false });
});

describe("Overview", () => {
  it("labels what each figure counts and links it to the same records", async () => {
    serve();
    renderApp("/?last=2");
    const steps = within(await screen.findByRole("list", { name: "What to do first" })).getAllByRole("link");
    expect(steps.map((c) => c.textContent)).toEqual([
      "1. Late delivery Start here 271 materials Get a new date for what is overdue",
      "2. Purchase required  350 materials Buy what neither stock nor deliveries cover",
      "3. Expedite delivery  67 materials Ask for an earlier delivery",
      "4. One blocking material  8 orders Clear the only material each order waits for",
    ]);
    expect(steps[1]).toHaveAttribute("href", "/shortages?first=0&last=2&action=purchase");
    expect(query(steps[3]!)).toEqual({ first: "0", last: "2", one_blocker: "1" });
    const parts = within(screen.getByRole("list", { name: "Orders by readiness" })).getAllByRole("link");
    expect(parts.map((c) => c.textContent)).toEqual(expect.arrayContaining(["1,790 of 1,791 orders ready now >99%", "Uncovered shortage 1 <1%"]));
    expect(query(parts[0]!)).toEqual({ first: "0", last: "2", status: "ready_now" });
    expect(query(screen.getByRole("link", { name: /^QC hold review/ }))).toMatchObject({ action: "qc_review" });
    expect(query(screen.getByRole("link", { name: "Jan 2027, ready now: 790 of 790 orders" }))).toEqual({ first: "1", last: "1", status: "ready_now" });
    expect(query(screen.getByRole("link", { name: /^Vendor A/ }))).toMatchObject({ action: "late", group: "Vendor A" });
    expect(query(screen.getByRole("link", { name: "Import, late: 4" }))).toMatchObject({ origin: "Import", action: "late" });
    expect(query(screen.getByRole("link", { name: /^Awaiting delivery confirmation.* 6$/ }))).toMatchObject({ awaiting: "1" });
    expect(screen.getByRole("button", { name: "Excel" })).toBeInTheDocument();
  });

  it("marks the first step that has something to do, and says what a 0 of a later period means", async () => {
    serve({ "/plan/overview": { ...overview, material_counts: { ...overview.material_counts, late: 0 } } });
    renderApp("/?first=1&last=2");
    const steps = within(await screen.findByRole("list", { name: "What to do first" })).getAllByRole("listitem");
    expect(steps.map((s) => s.getAttribute("aria-current"))).toEqual([null, "step", null, null]);
    expect(steps[0]).toHaveTextContent("None that orders in this period count on");
  });

  it("keeps the next step of overdue supply that a later period counts on", async () => {
    serve();
    renderApp("/?first=1&last=2");
    expect(await screen.findByRole("link", { name: /^Late delivery/ })).toHaveTextContent("Get a new date for what is overdue");
    expect(screen.getByRole("link", { name: /^Overdue receipts/ })).toHaveTextContent("Ask suppliers for a confirmed date");
  });

  it("names the snapshot of the numbers on screen while newer data waits", async () => {
    const newer = { ...active, revision: 5, batch: { ...active.batch, id: 10, snapshot_date: "2026-12-20" } };
    serve();
    renderApp("/");
    await screen.findByRole("list", { name: "What to do first" });
    serve({ "/snapshots/active": newer });
    act(() => { window.dispatchEvent(new Event("visibilitychange")); });
    expect(await screen.findByText(/still shows the earlier data/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "What this counts: Purchase required" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Source: Odoo exports of 16 Dec 2026");
  });

  it("says what a number counts without opening its list", async () => {
    serve();
    const { router } = renderApp("/");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "What this counts: Purchase required" }));
    const card = await screen.findByRole("dialog", { name: "What this counts: Purchase required" });
    expect(card).toHaveTextContent("neither stock nor open receipts cover");
    expect(card).toHaveTextContent("Source: Odoo exports of 16 Dec 2026");
    expect(router.state.location.pathname).toBe("/");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "What this counts: Purchase required" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "What this counts: Delivery date not confirmed" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("2 of these orders also wait for material that is short or late.");
  });

  it("splits the data issue orders by cause, each with its own next step", async () => {
    serve();
    renderApp("/?last=2");
    const causes = within(await screen.findByRole("list", { name: "Data issue orders, by cause" })).getAllByRole("link");
    expect(causes.map((c) => c.textContent)).toEqual([
      "Delivery date not confirmed Get a confirmed date from the supplier 5",
      "Incoming quantity does not match Compare it with the open receipts in Odoo 1",
    ]);
    expect(query(causes[0]!)).toEqual({ first: "0", last: "2", status: "data_issue", cause: "delivery" });
    expect(screen.queryByText("Correct the source data in Odoo")).not.toBeInTheDocument();
  });

  it("never shows a quantity for an action that has none", async () => {
    serve();
    renderApp("/");
    const row = (await screen.findByRole("button", { name: "ODD" })).closest("tr")!;
    expect(within(row).getAllByRole("cell")[2]).toHaveTextContent("—");
    expect(screen.getByRole("link", { name: "Shortage details for CU/1" })).toHaveAttribute("href", "/shortages?first=0&last=5&search=CU%2F1");
  });

  it("asks for a publication when there is no data", async () => {
    serve({ "/snapshots/active": { revision: 0, changed_at: null, batch: null, exclusions: { applied: null, wanted: 1 } } });
    renderApp("/");
    expect(await screen.findByText("No planning data yet")).toBeInTheDocument();
  });
});

describe("Notifications", () => {
  it("opens the task, marks only that one read, then all", async () => {
    const calls = serve({ "/tasks/5": { id: 5, title: "Call vendor", history: [], assignee: { id: 2, full_name: "Eng One" }, created_by: { id: 3, full_name: "Bo" }, status: "open", description: "", material_code: "", order_ref: "", po: "", can_manage: false, pending_days: 0, total_age: 0 } });
    const { router } = renderApp("/");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Notifications, 2 unread" }));
    await user.click(await screen.findByRole("button", { name: /Unread: Bo assigned you a task: Call 8/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/tasks"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Task 5");
    expect(router.state.location.search).toBe("");
    await user.keyboard("{Escape}");
    await user.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    await user.click(await screen.findByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(calls.filter((c) => c.url.endsWith("/read")).map((c) => JSON.parse(c.init!.body as string))).toEqual([{ id: 8 }, { up_to: 8 }]);
  });
});
