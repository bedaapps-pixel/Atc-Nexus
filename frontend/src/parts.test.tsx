/** The frame of the new pages: what is not released is not seen, and the parts they share do what they say. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DataTable, emptyState, HadiProvider, ToastProvider, type Column, type TableState } from "hadi-ui";
import type { ReactNode } from "react";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isOpen, to } from "./addresses";
import { forget } from "./api/call";
import type { OrderDetail } from "./api/orders";
import { App } from "./App";
import { MATERIALS, Plant } from "./made/plant";
import { pretend, type Scene } from "./made/server";
import { Code, CopyText, Day, Do, Period, To, Views } from "./parts";
import { shown, ticked } from "./table";

const asked: string[] = [];
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (asked.push(url), answer(url, init))));
};
beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  forget();
  localStorage.clear();
  asked.length = 0;
  serve();
});
const switchOn = (what: string) => vi.stubEnv("VITE_ON", what);
const open = (...at: string[]) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: at });
  render(<RouterProvider router={router} />);
  return router;
};
const part = (what: ReactNode) => render(<MemoryRouter><HadiProvider><ToastProvider>{what}</ToastProvider></HadiProvider></MemoryRouter>);
const menu = async () => within((await screen.findAllByRole("navigation"))[0]!).getAllByRole("link").map((l) => l.textContent);
const heads = () => screen.getAllByRole("columnheader").map((h) => h.textContent);
/** The first cell of each row that is drawn. */
const drawn = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector("th, td")!.textContent);

describe("what is not released", () => {
  it("is not in the menu", async () => {
    open("/materials");
    expect(await menu()).toEqual(["Materials", "Data"]);
  });
  it.each(["/overview", "/orders", "/buying", "/orders?view=all&open=P/MO/26001"])("leads from %s to the materials, and asks the server for nothing of it", async (at) => {
    const router = open(at);
    await screen.findByRole("table", { name: /materials/i });
    expect(router.state.location.pathname).toBe("/materials");
    expect(asked.filter((u) => /orders|buying|overview/.test(u))).toEqual([]);
  });
  it("opens the materials at the start", async () => {
    const router = open("/");
    await screen.findByRole("table", { name: /materials/i });
    expect(router.state.location.pathname).toBe("/materials");
  });
  it.each([["orders", undefined], ["all", "noplan"]] as const)("opens the materials at the start with %s on, %s", async (what, scene) => {
    switchOn(what);
    serve(...(scene ? [scene] : []));
    const router = open("/");
    await waitFor(() => expect(router.state.location.pathname).toBe("/materials"));
  });
  it("is not linked to", () => {
    expect([to.overview(), to.orders({ view: "all" }), to.supplier("supplier:A"), to.data(), to.material(MATERIALS[0]!)].map(isOpen)).toEqual([false, false, false, true, true]);
    part(<To href={to.order("P/MO/1")} or="P/MO/1">P/MO/1</To>);
    expect(screen.getByText("P/MO/1")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("shows no Export on a list before its files are there", async () => {
    switchOn("orders");
    open("/orders");
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
  });
});

describe("what is switched on", () => {
  it("is in the menu, alone", async () => {
    switchOn("orders");
    open("/orders");
    expect(await menu()).toEqual(["Materials", "Data", "Orders"]);
  });
  it("opens with Overview, when there is a plan", async () => {
    switchOn("all");
    const router = open("/");
    expect(await screen.findByRole("table", { name: /Critical materials/ })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/overview");
    expect(await menu()).toEqual(["Materials", "Data", "Overview", "Orders", "Buying"]);
  });
  it.each([["/overview", "Critical materials"], ["/orders?view=short", "Orders"], ["/buying", "Buying"], ["/buying?view=buy", "Buying"], ["/buying?view=hold", "Buying"]])("opens %s", async (at, name) => {
    switchOn("all");
    open(at);
    expect(await screen.findByRole("table", { name: new RegExp(name) })).toBeTruthy();
    await waitFor(() => expect(drawn().length).toBeGreaterThan(1));
  });
  it("says so where there is no plan, and offers the upload to whoever may", async () => {
    switchOn("all");
    serve("noplan");
    open("/orders");
    expect(await screen.findByText("No plan yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Upload the Odoo files" })).toBeTruthy();
  });
  it("offers no upload to whoever only reads", async () => {
    switchOn("all");
    serve("noplan", "reads");
    open("/buying");
    expect(await screen.findByText(/shows here when a plan is published/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Upload the Odoo files" })).toBeNull();
  });
});

describe("a list in every state", () => {
  beforeEach(() => switchOn("all"));
  it("waits by itself while the steps are worked out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      serve("pending");
      open("/orders");
      expect(await screen.findByText("Nexus works out what each order waits for")).toBeTruthy();
      await vi.advanceTimersByTimeAsync(13_000);
      expect(await screen.findByRole("table", { name: /Orders/ })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
  it("says that only new files help, and to whoever reads that somebody else has to", async () => {
    serve("never", "reads");
    open("/orders");
    expect(await screen.findByText("What the orders of this plan wait for cannot be worked out")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Upload the Odoo files" })).toBeNull();
  });
  it("reads the plan again when it is another one by now", async () => {
    serve("stale");
    const router = open("/buying");
    await screen.findByRole("table", { name: /Call suppliers/ });
    await router.navigate("/buying?months=3"); // the second question
    await waitFor(() => expect(asked.at(-1)).toBe("/api/buying?revision=7&months=3"));
    const answer = fetch;
    let go = () => undefined as void;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api/data") await new Promise<void>((r) => (go = r)); // the new plan takes its time
      return answer(url, init);
    });
    await router.navigate("/buying?months=9"); // the third: refused, the plan is number 8
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText("The suppliers could not be read")).toBeNull();
    go();
    await waitFor(() => expect(asked.at(-1)).toBe("/api/buying?revision=8&months=9"));
    expect(await screen.findByText("Somebody changed the plan in use. You see the new one.")).toBeTruthy();
    expect(screen.queryByText("The suppliers could not be read")).toBeNull();
  });
  it("says what could not be read, and tries again", async () => {
    serve("failed");
    open("/orders?view=late");
    expect(await screen.findByText("The orders could not be read")).toBeTruthy();
    serve();
    await userEvent.click(screen.getByRole("button", { name: /again/i }));
    await waitFor(() => expect(drawn().length).toBeGreaterThan(1));
  });
  it("shows one row, and none", async () => {
    serve("one");
    open("/orders?view=data");
    await waitFor(() => expect(drawn()).toHaveLength(1));
  });
  it("writes the rows that are shown to Excel, in their order", async () => {
    open("/orders?view=late");
    await screen.findByRole("table");
    await waitFor(() => expect(drawn().length).toBeGreaterThan(5));
    await userEvent.click(screen.getByRole("button", { name: /^Order$/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Order$/ })); // the last number first
    const rows = drawn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    Object.assign(URL, { createObjectURL: () => "blob:1", revokeObjectURL: () => undefined });
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await screen.findByText(`${rows.length} orders written to Excel.`)).toBeTruthy();
    const [, init] = vi.mocked(fetch).mock.calls.find(([u]) => String(u).endsWith("/api/orders.xlsx"))!;
    const of = new Map(new Plant().list(6, 7).rows.map((r) => [r.n, r.ref]));
    expect((JSON.parse(init!.body as string) as { rows: number[] }).rows.map((n) => of.get(n))).toEqual(rows);
    click.mockRestore();
  });
  it("finds the same rows after Back", async () => {
    const router = open("/orders?view=short");
    await waitFor(() => expect(drawn().length).toBeGreaterThan(5));
    await userEvent.click(screen.getByRole("button", { name: /^Order$/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Order$/ })); // the last one first
    const rows = drawn();
    await router.navigate("/buying");
    await screen.findByRole("table", { name: /Call suppliers/ });
    await router.navigate(-1);
    await screen.findByRole("table", { name: /Orders/ });
    expect(drawn()).toEqual(rows);
    // Whoever comes by the menu begins anew.
    await router.navigate("/buying");
    await screen.findByRole("table", { name: /Call suppliers/ });
    await router.navigate("/orders?view=short");
    await screen.findByRole("table", { name: /Orders/ });
    expect(drawn()).not.toEqual(rows);
  });
});

interface Thing { id: string; name: string; qty: number | null; day: string | null; mixed: string | number | null }
const things: Thing[] = Array.from({ length: 60 }, (_, i) => ({
  id: `T${(i * 37) % 60}`,
  name: ["Bolt M12 x 60", "Bolt M8 x 60", "bolt M8 x 60", "Öl", "Oil", "", "Bolt M12 x 6"][(i * 5) % 7]!,
  qty: i % 6 === 2 ? null : ((i * 29) % 13) - 4 + (i % 3) / 10,
  day: i % 5 === 3 ? null : `2026-${String(1 + ((i * 7) % 12)).padStart(2, "0")}-${String(1 + (i % 9)).padStart(2, "0")}`,
  mixed: [12, "12", "9 mm", 9, null][i % 5]!,
}));
const columns: Column<Thing>[] = [
  { id: "id", header: "Id", value: (t) => t.id, pinned: true },
  { id: "name", header: "Name", value: (t) => t.name },
  { id: "qty", header: "Quantity", kind: "number", value: (t) => t.qty },
  { id: "day", header: "Day", kind: "date", value: (t) => t.day },
  { id: "mixed", header: "Mixed", value: (t) => t.mixed },
  { id: "spare", header: "Spare", value: () => 1, hidden: true },
];
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");
const NONE = "\0";
const states: [string, Partial<TableState>][] = [
  ["nothing chosen", {}],
  ...["name", "qty", "day", "mixed"].flatMap((id): [string, Partial<TableState>][] => [[`${id} up`, { sort: [{ id, desc: false }] }], [`${id} down`, { sort: [{ id, desc: true }] }]]),
  ["a filter on text", { filters: { name: ["Oil", "Bolt M8 x 60"] } }],
  ["a filter on numbers", { filters: { qty: ["-4", "2.1", "0"] } }],
  ["a filter on days", { filters: { day: ["2026-01-01", "2026-08-02"] } }],
  ["a filter on empty cells", { filters: { day: [NONE], name: [NONE, "Oil"] } }],
  ["a filter without a tick, and of a column that is gone", { filters: { name: [], gone: ["1"] } }],
  ["two sorts", { sort: [{ id: "name", desc: false }, { id: "qty", desc: true }] }],
  ["a sort of a column that is gone", { sort: [{ id: "gone", desc: false }, { id: "day", desc: true }] }],
  ["a hidden and a moved column", { hidden: { qty: true, spare: false }, order: ["spare", "day", "name"] }],
  ["all at once", { filters: { qty: [NONE, "-4", "1.1", "3.2", "8"], mixed: ["12", NONE] }, sort: [{ id: "mixed", desc: true }, { id: "day", desc: false }], hidden: { name: true }, order: ["mixed", "id"] }],
];
describe("the rows for Excel are those of the table", () => {
  it.each(states)("%s", (_, some) => {
    const state = { ...emptyState, ...some };
    part(<DataTable label="Things" rows={things} columns={columns} rowKey={(t) => t.id} noun={{ one: "thing", other: "things" }} state={state} onState={() => undefined} empty="None" />);
    const now = shown(things, columns, state);
    expect(heads()).toEqual(now.columns.map((c) => c.header));
    expect(now.rows.length).toBeGreaterThan(0);
    // Ids repeat nowhere, so their order is the order of the rows.
    expect(drawn()).toEqual(now.rows.map((t) => t.id));
  });
  it("names the ticks", () => {
    expect(ticked(columns, { ...emptyState, filters: { day: ["2026-01-01", NONE], qty: [] } }, day)).toEqual(["Day: 1 Jan 2026 or —"]);
  });
});

describe("the shared parts", () => {
  it("counts the days from the day of the files", () => {
    part(<><Day day="2026-12-08" from="2026-12-20" /><Day day="2026-12-19" from="2026-12-20" /><Day day="2026-12-20" from="2026-12-20" /></>);
    expect(screen.getByText("12 days ago")).toBeTruthy();
    expect(screen.getByText("1 day ago")).toBeTruthy();
    expect(screen.queryAllByText(/ago/)).toHaveLength(2);
  });
  it("says what a button does and for which row, and how much more there is", async () => {
    const go = vi.fn();
    part(<Do of="P/MO/26001" more={["Ask Hexley Gauges for a date"]} onOpen={go}>Buy 4 materials</Do>);
    await userEvent.click(screen.getByRole("button", { name: "Buy 4 materials: P/MO/26001" }));
    expect(go).toHaveBeenCalledOnce();
    expect(screen.getByText("+1").getAttribute("title")).toBe("Ask Hexley Gauges for a date");
  });
  it("copies a code and leaves its row alone", async () => {
    const written = vi.fn(async () => undefined);
    const person = userEvent.setup();
    vi.stubGlobal("navigator", { clipboard: { writeText: written } });
    const row = vi.fn();
    part(<div onClick={row}><Code>P/MO/26001</Code></div>);
    await person.click(screen.getByRole("button", { name: "Copy P/MO/26001" }));
    expect(written).toHaveBeenCalledWith("P/MO/26001");
    expect(await screen.findByText("P/MO/26001 is copied.")).toBeTruthy();
    expect(row).not.toHaveBeenCalled();
  });
  it("marks a text that the browser did not copy, and does not say that it was", async () => {
    const person = userEvent.setup();
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.reject(new Error("no")) } });
    const copied = vi.fn();
    part(<CopyText text="Dear Hexley Gauges," label="Copy the message" done="The message is copied." onCopied={copied} />);
    await person.click(screen.getByRole("button", { name: "Copy the message" }));
    expect(await screen.findByText(/copy it by hand/)).toBeTruthy();
    expect(getSelection()!.toString()).toBe("Dear Hexley Gauges,");
    expect(copied).not.toHaveBeenCalled();
  });
  it("leaves the months of the plan out of the address", async () => {
    const change = vi.fn();
    part(<Period months={3} plan={{ defaultMonths: 6 } as Parameters<typeof Period>[0]["plan"]} onChange={change} />);
    const pick = screen.getByRole("combobox", { name: "Period" });
    await userEvent.selectOptions(pick, "12");
    await userEvent.selectOptions(pick, "6");
    expect(change.mock.calls).toEqual([["12"], [null]]);
  });
  it("shows no number on a view before it is known, not even 0", () => {
    part(<Views label="Views" value="a" onChange={() => undefined} tabs={[{ value: "a", label: "Ready", count: null }, { value: "b", label: "Buy", count: 0 }]} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Ready", "Buy0"]);
  });
});

describe("the made-up plant", () => {
  const plant = new Plant();
  const { rows, states, unconfirmed } = plant.list(6, 7);
  it("has every state and every reason of a list", () => {
    expect(Object.values(states).every((n) => n > 0)).toBe(true);
    expect(Object.values(states).reduce((a, b) => a + b)).toBe(rows.length);
    expect([Object.keys(states), unconfirmed > 0 && unconfirmed < states.data]).toEqual([["data", "short", "late", "covered", "ready", "none"], true]);
    // Each state can be shown by what holds the order first (p12).
    for (const r of rows) if (r.held.length) expect(r.status).toBe({ check: "data", confirm: "data", buy: "short", advance: "late", start: "late" }[r.held[0]!.kind]);
    expect(new Set(rows.flatMap((r) => r.held.map((h) => h.kind)))).toEqual(new Set(["check", "start", "buy", "confirm", "advance"]));
    expect(rows.some((r) => !r.start) && rows.some((r) => r.note) && rows.some((r) => r.parentN)).toBe(true);
  });
  it("adds up, in each order and between the pages", () => {
    const details = rows.map((r): OrderDetail => plant.one(r.n, 7)!);
    for (const l of details.flatMap((d) => d.lines)) if (l.need !== null && l.stock !== null) expect(l.stock + l.overdue! + l.dated! + l.missing!).toBeCloseTo(l.need, 1);
    const { calls, buy, hold } = plant.buying(6);
    const waits = (key: string) => rows.filter((r) => r.held.some((h) => h.key === key)).length;
    for (const c of calls) expect([c.orders, plant.supplier(c.key, 6)!.orders.length]).toEqual([waits(c.key), waits(c.key)]);
    for (const m of buy) expect(m.orders).toBe(waits(`buy:${m.code}|${m.uom}`));
    const { orders, pairs, readiness, critical, suppliers } = plant.overview(6, 7);
    expect([pairs.purchase, pairs.hold, suppliers.count]).toEqual([buy.length, hold.length, calls.filter((c) => c.dates).length]);
    expect(readiness.reduce((sum, r) => sum + r.orders, 0)).toBe(rows.length);
    expect([orders.all, orders.ready, orders.short]).toEqual([rows.length, ...["ready", "short"].map((state) => rows.filter((r) => r.status === state).length)]);
    expect(critical.rows.every((m) => m.actions.length && m.orders)).toBe(true);
  });
});
