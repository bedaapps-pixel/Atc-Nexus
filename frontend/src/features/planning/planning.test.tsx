import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatQty } from "@/lib/format";
import { forgetViewedRevision } from "@/lib/revision";
import { admin, engineer, mockFetch, renderApp } from "@/test/utils";
import type { OrderRow, PlanPeriod, PlanRow } from "./api";
import { usePanel } from "./panel";

const active = {
  revision: 4,
  changed_at: "2026-12-16T08:00:00Z",
  exclusions: { applied: 2, wanted: 2 },
  batch: { id: 9, publication: 3, snapshot_date: "2026-12-16", published_at: "2026-12-16T08:00:00Z", published_by: "Eng One", rule_version: "1", files: [], summary: {} },
};
const periods = [
  { start: "2026-12-01", end: "2026-12-31", label: "Dec 2026", month: "2026-12-01" },
  { start: "2027-01-01", end: "2027-01-31", label: "Jan 2027", month: "2027-01-01" },
];
const cell = (start: string, closing: string | null, over: Partial<PlanPeriod> = {}): PlanPeriod => ({
  start, opening: "0", demand: "10", backlog: "0", incoming: "0", incoming_dated: "0", incoming_conditional: "0", closing, shortage: closing === null ? null : "0", deferred_out: "0",
  state: closing !== null && Number(closing) < 0 ? "short" : null, ...over,
});
const material = (code: string, over: Partial<PlanRow> = {}): PlanRow => ({
  code, uom: "M", name: `${code} name`, category: "Raw Material / Wire", on_hand: "100.0000", hold: "0", opening: "100", allocated_stock: "80", stock_left: "20", status: "ok", reasons: [], supply_flags: [],
  excluded: false, demand_total: "20", uncovered: "0", order_count: 1, incoming: "5", incoming_conditional: "5", earliest_start: "2026-12-10",
  first_short: "2026-12-01", most_short: "-5880.4133", most_short_month: "2027-01-01", actions: ["purchase", "late"], uncovered_in_range: "7",
  periods: [cell("2026-12-01", "-0.0004", { incoming: "5", incoming_conditional: "5" }), cell("2027-01-01", "-5880.4133")], ...over,
});
const order: OrderRow = {
  ref: "PF01/MO/1", product: "[TX-1] Transformer", product_group: null, sec_item: "7019/7023", sec_source: "Via FG", so_line: "S-1", order_qty: "1", product_uom: "PC", start: "2026-12-10", state: "Confirmed",
  status: "uncovered_shortage", reasons: [], blockers: [{ code: "CU", uom: "KG", name: "Copper", status: "uncovered_shortage" }], blocker_count: 1, issue_count: 0, ready_date: null, days_late: null,
  awaiting_confirmation: false, overlap_review: false, excluded_codes: [], children: [], parent: null, cause: null, cause_label: null, next_step: null,
};
const explanation = {
  ...cell("2027-01-01", "-5880.4133"), code: "CAB", uom: "M", name: "Cable", label: "Jan 2027", end: "2027-01-31", first_period: false, on_hand: "100", hold: "0", demand_count: 1,
  overdue_total: "5", closing_confirmed: "-5885.4133",
  demand_lines: [{ order_ref: "PF01/MO/1", row: 7, start: "2027-01-04", required: "10", backlog: false }], receipt_lines: [], stock_rows: [], files: { mo: "mo.xlsx" }, rule_version: "1",
};
const line = (code: string, status: string) => ({
  id: code, row: 1, fifo_rank: 1, order_ref: order.ref, product: "", sec_item: null, code, uom: "KG", start: "2026-12-10", backlog: false, required: "30", stock: "0", overdue: "0", dated: "0",
  uncovered: status === "ready_now" ? "0" : "30", gap_at_start: "0", status, reasons: [], ready_date: null, sources: [], name: "", category: "", on_hand: "0", hold: "0", opening: "0", excluded: false,
});
const orderDetail = {
  ...order, warnings: [], end: null, bom: null, source: null, row: 2, lines: [line("CU", "uncovered_shortage"), line("CAB", "ready_now")], issues: [], other_components: [], linked: [], overlap_with: [],
};

const counts = { short: 396, not_confirmed: 76, due_week: 58, held: 57, unknown: 2 };
function serve(me = engineer, extra: (url: string, init?: RequestInit) => { status: number; body?: unknown } | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const custom = extra(url, init);
    if (custom) return custom;
    const path = url.split("?")[0]!.replace("/api/v1", "");
    const body: Record<string, unknown> = {
      "/auth/me": me,
      "/snapshots/active": active,
      "/plan/facets": { categories: ["Raw Material / Wire"], uoms: ["M", "KG"], groups: ["Power"], sec_items: [], states: ["Confirmed"], suppliers: [] },
      "/plan/materials": { count: 2, results: [material("CAB"), material("GHOST", { on_hand: null, opening: null, status: "unknown_stock", reasons: ["No inventory row"], first_short: null, most_short: null, most_short_month: null, actions: ["data_issue"], periods: [cell("2026-12-01", null), cell("2027-01-01", null)] })], periods, counts },
      "/plan/material/period": explanation,
      "/plan/orders": { count: 1, results: [order], status_counts: { uncovered_shortage: 1 }, causes: [{ key: "delivery", label: "Delivery date not confirmed", next_step: "Get a confirmed date from the supplier", action: "late", count: 2631, also_blocked: 1754 }] },
      "/plan/order": orderDetail,
      "/exclusions/": { revision: 2, applied_revision: 2, active: [], history: [], to_review: [{ method: "prefix", value: "FL", count: 2 }] },
      "/exclusions/candidates": { results: [{ code: "FL1", name: "Flux", category: "", uoms: ["KG"], order_count: 3, excluded: false }, { code: "FL2", name: "", category: "", uoms: ["KG"], order_count: 0, excluded: false }] },
    };
    return path in body ? { status: 200, body: body[path] } : undefined;
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  forgetViewedRevision();
  localStorage.clear();
  usePanel.setState({ stack: [], wide: false });
});

describe("quantities", () => {
  it("never shows a real quantity as zero, nor an unknown one as a number", () => {
    expect([null, "0.0000", "0.0004", "-0.0004", "-5880.4133", "19854.94"].map(formatQty)).toEqual(["—", "0", "<0.01", "-<0.01", "-5,880.41", "19,854.94"]);
  });
});

describe("Material Plan", () => {
  it("opens on what is short, when, and what to do, with one balance per period", async () => {
    const calls = serve();
    renderApp("/material-plan");
    expect(await screen.findByRole("columnheader", { name: /^Jan 2027/ })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent).filter(Boolean)).toEqual(["Material", "Unit", "Available", "First short", "Most short", "Action", "Dec 2026", "Jan 2027"]);
    expect(screen.getByRole("button", { name: "CAB first short month: Dec 2026" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "CAB most short, Jan 2027: -5,880.41" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Follow-up of CAB: Purchase, Late delivery" })).toHaveAttribute("href", expect.stringContaining("group=CAB%7CM"));
    expect(screen.getByRole("button", { name: "GHOST Dec 2026 balance: unknown" })).toHaveTextContent("—");
    expect(within(screen.getByRole("table")).getByText("Unknown")).toBeInTheDocument();
    // The page asks for its own order; without that, the list keeps the order every other reader gets.
    expect(new URL(calls.find((c) => c.url.includes("/plan/materials"))!.url, "http://x").searchParams.get("sort")).toBe("attention");
  });

  it("says short or not confirmed once per run, and never shows an unconfirmed balance as a plain number", async () => {
    const run = (code: string, states: PlanPeriod["state"][]) => material(code, { periods: states.map((state, i) => cell(months[i]!.start, state === "short" ? "-4" : "7", { state })) });
    const months = [...periods, { start: "2027-02-01", end: "2027-02-28", label: "Feb 2027", month: "2027-02-01" }];
    serve(engineer, (url) => (url.includes("/plan/materials") ? { status: 200, body: { count: 3, counts, periods: months, results: [run("A", ["short", "short", null]), run("B", ["not_confirmed", "not_confirmed", "short"]), run("C", [null, null, null])] } } : undefined));
    renderApp("/material-plan");
    const balance = (name: string) => screen.getByRole("button", { name });
    expect(await screen.findByRole("button", { name: "A Dec 2026 balance: -4, short" })).toHaveTextContent("-4short");
    expect(balance("A Jan 2027 balance: -4, short")).toHaveTextContent(/^-4$/);
    expect(balance("A Jan 2027 balance: -4, short").querySelector(".rounded-full")).toBeNull(); // no dot either
    expect(balance("A Feb 2027 balance: 7").querySelector(".text-warning, .text-danger")).toBeNull();
    expect(balance("B Dec 2026 balance: 7, not confirmed")).toHaveTextContent("7not confirmed");
    expect(balance("B Jan 2027 balance: 7, not confirmed")).toHaveTextContent(/^7$/);
    expect(balance("B Jan 2027 balance: 7, not confirmed").querySelector(".text-warning")).not.toBeNull();
    expect(balance("B Feb 2027 balance: -4, short")).toHaveTextContent("-4short");
    expect(balance("C Dec 2026 balance: 7")).toHaveTextContent(/^7$/);
  });

  it("names the month as earlier when the shortage began before the period", async () => {
    serve(engineer, (url) => (url.includes("/plan/materials") ? { status: 200, body: { count: 1, counts, periods, results: [material("CAB", { first_short: null })] } } : undefined));
    renderApp("/material-plan?first=1");
    expect(await screen.findByRole("button", { name: "CAB first short month: Earlier" })).toBeInTheDocument();
  });

  it("keeps every other quantity in the Columns menu, with overdue supply in words", async () => {
    serve();
    renderApp("/material-plan");
    const user = userEvent.setup();
    await screen.findByRole("columnheader", { name: /^Jan 2027/ });
    await user.click(screen.getByRole("button", { name: "Columns" }));
    for (const name of ["Description", "Category", "On hand", "QC hold", "Allocated stock", "Total demand", "Total incoming", "Total conditional", "Uncovered", "Opening by period", "Demand by period", "Conditional by period", "Shortage by period"]) {
      expect(screen.getByRole("checkbox", { name })).not.toBeChecked();
    }
    await user.click(screen.getByRole("checkbox", { name: "Incoming by period" }));
    expect(screen.getByRole("button", { name: /CAB Dec 2026 incoming: 5, includes overdue supply/ })).toHaveTextContent("5not confirmed");
    expect(screen.getAllByRole("columnheader", { name: /^Balance/ })).toHaveLength(2); // each month now groups two columns
  });

  it("counts what is short, not confirmed, due, held and unknown, and each count filters", async () => {
    const calls = serve();
    const { router } = renderApp("/material-plan?flag=verify");
    const user = userEvent.setup();
    const bar = await screen.findByRole("group", { name: "Filter by condition" });
    await within(bar).findByRole("button", { name: "396 Short" });
    expect(within(bar).getAllByRole("button").map((b) => b.textContent)).toEqual(["396 Short", "76 Not confirmed", "58 Due this week", "57 QC hold", "2 Unknown"]);
    expect(screen.getByText(/so they overlap/)).toBeInTheDocument();
    await user.click(within(bar).getByRole("button", { name: "396 Short" }));
    expect(router.state.location.search).toBe("?flag=verify&flag=short");
    await waitFor(() => expect(calls.some((c) => c.url.includes("flag=verify&flag=short"))).toBe(true));
    expect(within(bar).getByRole("button", { name: "396 Short" })).toHaveAttribute("aria-pressed", "true");
    // One count at a time: nothing is short and not confirmed at once.
    await user.click(within(bar).getByRole("button", { name: "76 Not confirmed" }));
    expect(router.state.location.search).toBe("?flag=verify&flag=not_confirmed");
    // The menu keeps the other conditions, and does not touch the counts.
    await user.click(screen.getByRole("button", { name: "Condition: Verify supply" }));
    expect(screen.queryByRole("checkbox", { name: "QC hold" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Uncovered in the period" }));
    expect(router.state.location.search).toBe("?flag=not_confirmed&flag=verify&flag=uncovered");
  });

  it("shows the uncovered quantity of the period while that filter is on", async () => {
    const calls = serve(engineer, (url) => (url.includes("/plan/material?") ? { status: 200, body: { ...material("CAB"), uncovered: "10", incoming_control: "5", stock_only: false, zero_lines: 0, period_headers: periods, receipts: [], other_receipts: [], stock_rows: [] } } : url.includes("/plan/material/demand") ? { status: 200, body: { count: 0, results: [] } } : undefined));
    const page = renderApp("/material-plan");
    await screen.findByRole("columnheader", { name: /^Jan 2027/ });
    expect(screen.queryByRole("columnheader", { name: /^Uncovered in period/ })).not.toBeInTheDocument();
    page.unmount();
    const without = renderApp("/material-plan?sort=range_uncovered"); // left over from when the column was there
    await screen.findByRole("columnheader", { name: /^Jan 2027/ });
    expect(new URL(calls.at(-1)!.url, "http://x").searchParams.get("sort")).toBe("attention");
    without.unmount();
    renderApp("/material-plan?flag=uncovered");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "CAB uncovered in period: 7" }));
    const sum = await screen.findByRole("table", { name: "Uncovered in the selected period calculation" });
    expect(within(sum).getAllByRole("row").map((r) => r.textContent)).toEqual(["Uncovered in the whole plan 10 M", "In other months− 3 M", "Uncovered in the selected period 7 M"]);
  });

  it("takes over the former Material Explorer: its address, search, scope and workbooks", async () => {
    const calls = serve();
    const { router } = renderApp("/explorer?scope=stock_only&search=CAB&sort=-on_hand&page=3");
    const user = userEvent.setup();
    expect(await screen.findByRole("table", { name: "Stock without demand" })).toBeInTheDocument();
    expect(router.state.location.pathname + router.state.location.search).toBe("/material-plan?scope=stock_only&search=CAB&sort=-on_hand");
    const sent = new URL(calls.find((c) => c.url.includes("/plan/materials"))!.url, "http://x").searchParams;
    expect([sent.get("scope"), sent.get("search"), sent.get("sort"), sent.get("page")]).toEqual(["stock_only", "CAB", "-on_hand", "1"]);
    // Nothing about a period applies to stock that no order needs.
    expect(screen.queryByRole("group", { name: "Filter by condition" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Planning period")).not.toBeInTheDocument();
    expect(screen.getByText(/Not part of any planning total/)).toBeInTheDocument();
    const box = screen.getByRole("searchbox", { name: "Search materials" });
    await user.click(screen.getByRole("button", { name: "Planned" }));
    expect(await screen.findByRole("table", { name: "Material plan" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("?search=CAB");
    await user.click(screen.getByRole("button", { name: "Planned" })); // already chosen, so nothing is lost
    expect(router.state.location.search).toBe("?search=CAB");
    expect(box).toBeInTheDocument(); // the search stays where it was
  });

  it("offers a way out when nothing matches", async () => {
    serve(engineer, (url) => (url.includes("/plan/materials") ? { status: 200, body: { count: 0, counts, periods, results: [] } } : undefined));
    const { router } = renderApp("/material-plan?search=zzz&uom=KG");
    const user = userEvent.setup();
    const empty = (await screen.findByText("No material matches these filters")).parentElement!;
    await user.click(within(empty).getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("sends filters and multi-column sort bound to the viewed revision", async () => {
    const calls = serve();
    const { router } = renderApp("/material-plan?uom=M&uom=KG&first=1&last=3");
    const user = userEvent.setup();
    await screen.findByRole("columnheader", { name: /^Jan 2027/ });
    await user.click(screen.getByRole("button", { name: "Available" }));
    await user.keyboard("{Shift>}");
    await user.click(screen.getByRole("button", { name: "Unit", description: /adds a second sort/ }));
    await user.keyboard("{/Shift}");
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get("sort")).toBe("opening,uom"));
    const last = new URL(calls.filter((c) => c.url.includes("/plan/materials")).at(-1)!.url, "http://x").searchParams;
    expect(last.getAll("uom")).toEqual(["M", "KG"]);
    expect([last.get("revision"), last.get("first"), last.get("last"), last.get("sort")]).toEqual(["4", "1", "3", "opening,uom"]);
  });

  it("explains a quantity, drills to the order and comes back", async () => {
    serve();
    renderApp("/material-plan");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "CAB Jan 2027 balance: -5,880.41, short" }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText("Balance carried in")).toBeInTheDocument();
    // The last line of the sum is the number that was selected.
    expect(within(within(panel).getByRole("table", { name: "Balance calculation" })).getAllByRole("row").at(-1)).toHaveTextContent("Closing balance -5,880.41 M");
    await user.click(within(panel).getByRole("button", { name: "PF01/MO/1" }));
    expect(await within(panel).findByText("Blocking materials (1)")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "CAB" })).not.toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Show all materials" }));
    expect(within(panel).getByRole("button", { name: "CAB" })).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: "Back" }));
    expect(await within(panel).findByText("Balance carried in")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "CAB Jan 2027 balance: -5,880.41, short" })).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("remembers chosen columns", async () => {
    serve();
    const first = renderApp("/material-plan");
    const user = userEvent.setup();
    await screen.findByRole("columnheader", { name: /^Jan 2027/ });
    await user.click(screen.getByRole("button", { name: "Columns" }));
    await user.click(screen.getByRole("checkbox", { name: "Demand by period" }));
    expect(screen.getByRole("button", { name: "CAB Jan 2027 demand: 10" })).toBeInTheDocument();
    first.unmount();
    renderApp("/material-plan");
    await screen.findByRole("columnheader", { name: /^Jan 2027/ });
    expect(screen.getByRole("button", { name: "CAB Jan 2027 demand: 10" })).toBeInTheDocument();
  });

  it("copies the codes of the chosen rows", async () => {
    serve();
    renderApp("/material-plan");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("checkbox", { name: "Select all rows on this page" }));
    await user.click(screen.getByRole("checkbox", { name: "Select CAB M" }));
    expect(screen.getByRole("status")).toHaveTextContent("1 selected");
    await user.click(screen.getByRole("checkbox", { name: "Select CAB M" }));
    await user.click(screen.getByRole("button", { name: "Copy codes" }));
    expect((await navigator.clipboard.readText()).split("\n").sort()).toEqual(["CAB", "GHOST"]);
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByRole("button", { name: "Copy codes" })).not.toBeInTheDocument();
  });

  it("says so when newer data was published", async () => {
    serve(engineer, (url) => (url.includes("/plan/materials") ? { status: 409, body: { code: "stale_revision", message: "Stale" } } : undefined));
    renderApp("/material-plan");
    expect(await screen.findByText("Newer planning data is available. Refresh to continue.")).toBeInTheDocument();
  });

  it("asks for a publication when there is no data", async () => {
    serve(engineer, (url) => (url.endsWith("/snapshots/active") ? { status: 200, body: { revision: 0, changed_at: null, batch: null, exclusions: { applied: null, wanted: 1 } } } : undefined));
    renderApp("/material-plan");
    expect(await screen.findByText("No planning data yet")).toBeInTheDocument();
  });
});

describe("MO Readiness", () => {
  it("filters by status from the counters", async () => {
    const calls = serve();
    renderApp("/mo-readiness");
    const user = userEvent.setup();
    expect(await screen.findByRole("button", { name: "PF01/MO/1" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "1 Uncovered shortage" }));
    await waitFor(() => expect(calls.some((c) => c.url.includes("status=uncovered_shortage"))).toBe(true));
    expect(screen.getByRole("button", { name: "1 Uncovered shortage" })).toHaveAttribute("aria-pressed", "true");
  });

  it("splits data issues by cause and says what clears the chosen one", async () => {
    serve();
    const { router } = renderApp("/mo-readiness");
    const user = userEvent.setup();
    const split = await screen.findByRole("group", { name: "Data issue by cause" });
    await user.click(within(split).getByRole("button", { name: "2,631 Delivery date not confirmed" }));
    expect(router.state.location.search).toBe("?cause=delivery&status=data_issue");
    expect(screen.getByText(/Get a confirmed date from the supplier\. 1,754 of these 2,631 orders also wait/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the overdue receipts" })).toHaveAttribute("href", "/procurement?first=0&last=5&action=late&sort=-affected_count");
    // Another status has no cause, so its orders would be missing from the list.
    await user.click(screen.getByRole("button", { name: "1 Uncovered shortage" }));
    expect(router.state.location.search).toBe("?status=data_issue&status=uncovered_shortage");
    await user.click(screen.getByRole("button", { name: /Data issue$/ }));
    expect(router.state.location.search).toBe("?status=uncovered_shortage");
    expect(screen.queryByRole("group", { name: "Data issue by cause" })).not.toBeInTheDocument();
  });
});

describe("Procurement Follow-up", () => {
  it("ranks the suppliers and their lines by the orders that count on them", async () => {
    const calls = serve(engineer, (url) => url.includes("/procurement/actions") ? { status: 200, body: { count: 0, results: [], action_counts: { late: 3 }, groups: [{ key: "Few", label: "Few", note: "", lines: 1, orders: 531 }] } } : undefined);
    renderApp("/procurement?action=late");
    const user = userEvent.setup();
    expect(await screen.findByRole("button", { name: "Few 1" })).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Most waiting orders first" }));
    expect(await screen.findByRole("button", { name: "Few 531" })).toHaveAttribute("title", "Few\n1 line, 531 orders");
    await waitFor(() => expect(calls.some((c) => c.url.includes("sort=-affected_count"))).toBe(true));
  });
});

describe("Global exclusions", () => {
  it("is read-only without the permission", async () => {
    serve();
    renderApp("/exclusions");
    expect(await screen.findByText(/^Nothing is excluded/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Exclude materials" })).not.toBeInTheDocument();
    expect(screen.queryByText("Not reviewed yet")).not.toBeInTheDocument();
  });

  it("excludes only the reviewed codes and needs a reason", async () => {
    const calls = serve(admin, (_, init) => (init?.method === "POST" ? { status: 201, body: { revision: 3 } } : undefined));
    renderApp("/exclusions");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Review" }));
    const dialog = screen.getByRole("dialog");
    await user.click(await within(dialog).findByRole("checkbox", { name: /FL2/ }));
    const submit = within(dialog).getByRole("button", { name: "Exclude 1 material" });
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Reason"), "Bulk item");
    await user.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const post = calls.find((c) => c.init?.method === "POST" && c.url.endsWith("/exclusions/"))!;
    expect(JSON.parse(post.init!.body as string)).toEqual({ codes: ["FL1"], method: "prefix", value: "FL", reason: "Bulk item" });
  });
});

describe("Overlap Review", () => {
  const lines = [
    { line: "a", ref: "P/MO/1", pcon: false, row: 2, start: "2026-12-10", quantity: "6", available: "6" },
    { line: "b", ref: "P/PCON/2", pcon: true, row: 5, start: "2026-12-12", quantity: "10", available: "10" },
  ];
  const group = {
    so_line: "S-1", product_code: "TX-1", product: "[TX-1] Transformer",
    orders: lines.map((l) => ({ ref: l.ref, pcon: l.pcon, start: l.start, state: "Confirmed", status: "ready_now", order_qty: "1", product_uom: "PC" })),
    materials: [{ code: "CU", uom: "KG", name: "Copper", lines, suggestions: [] }],
  };
  const answer = (approvals: unknown[] = []) => (url: string, init?: RequestInit) => {
    if (!url.includes("/plan/overlaps")) return undefined;
    return init?.method === "POST" ? { status: 201, body: { id: 1 } } : { status: 200, body: { groups: [group], approvals } };
  };

  it("approves at most what both lines share, with proof", async () => {
    const calls = serve(admin, answer());
    renderApp("/overlap-review");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Approve overlap of CU" }));
    const dialog = screen.getByRole("dialog");
    const quantity = within(dialog).getByLabelText("Shared quantity (KG)");
    const submit = within(dialog).getByRole("button", { name: "Approve overlap" });
    expect(quantity).toHaveValue("6");
    expect(submit).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Proof"), "Note 7");
    await user.clear(quantity);
    await user.type(quantity, "7");
    expect(submit).toBeDisabled();
    await user.clear(quantity);
    await user.type(quantity, "4");
    expect(within(dialog).getByText(/P\/PCON\/2 will need 6 instead of 10 KG/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "The PCON" }));
    expect(within(dialog).getByText(/P\/MO\/1 will need 2 instead of 6 KG/)).toBeInTheDocument();
    await user.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const post = calls.find((c) => c.init?.method === "POST")!;
    expect(post.url).toContain("revision=4");
    expect(JSON.parse(String(post.init!.body))).toEqual({ keep: "b", reduce: "a", quantity: "4", evidence: "Note 7" });
  });

  it("is read-only without the permission", async () => {
    serve(engineer, answer());
    renderApp("/overlap-review");
    expect(await screen.findByRole("region", { name: "Lines of CU" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve overlap/ })).not.toBeInTheDocument();
  });
});

describe("Stock transfer comparison", () => {
  it("shows both orders and hands the question over as a task", async () => {
    const reading = (status: string) => ({ status, ready_date: null, days_late: null });
    const part = (stock: string, uncovered: string) => ({ status: "ready_now", stock, overdue: "0", dated: "0", uncovered, ready_date: null });
    const impact = (ref: string, role: string, a: string, b: string) => ({ ref, role, product: "", start: "2026-12-10", before: reading(a), after: reading(b), lines: [{ line: ref, row: 1, required: "30", before: part("0", "30"), after: part("30", "0") }] });
    serve(engineer, (url) => {
      if (url.includes("/plan/transfer/options")) return { status: 200, body: { ref: order.ref, status: "uncovered_shortage", blocker_count: 1, materials: [{ line: "CU", order_ref: order.ref, row: 1, code: "CU", uom: "KG", name: "Copper", status: "uncovered_shortage", start: "2026-12-10", required: "30", stock: "0", need: "30", donor_count: 1, donors: [{ line: "d", ref: "PF01/MO/0", row: 1, start: "2026-12-05", status: "uncovered_shortage", product: "", stock: "30", quantity: "30", waits_for_other: true, other_blockers: 2 }] }] } };
      if (url.includes("/plan/transfer/compare")) return { status: 200, body: { code: "CU", uom: "KG", name: "Copper", quantity: "30", donor: "PF01/MO/0", recipient: order.ref, impact_count: 2, impacts: [impact(order.ref, "recipient", "uncovered_shortage", "ready_now"), impact("PF01/MO/0", "donor", "uncovered_shortage", "uncovered_shortage")] } };
      return undefined;
    });
    renderApp("/mo-readiness");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: order.ref }));
    await user.click(await screen.findByRole("button", { name: "Compare a transfer" }));
    expect(await screen.findByText("Waits for 2 other materials")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Compare with PF01/MO/0" }));
    const effect = await screen.findByRole("region", { name: "Effect of the transfer" });
    expect(within(effect).getByText("Ready now")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Create task" }).at(-1)!);
    expect(await screen.findByLabelText("Title")).toHaveValue(`Decide on moving 30 KG of CU to ${order.ref}`);
  });
});
