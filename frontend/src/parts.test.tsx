/** The frame of the new pages: what is not released is not seen, and the parts they share do what they say. */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DataTable, emptyState, HadiProvider, ToastProvider, type Column, type TableState } from "hadi-ui";
import type { ReactNode } from "react";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { answers } from "./made/answers";
import { isOpen, to } from "./addresses";
import { forget } from "./api/call";
import { holds, type OrderDetail } from "./api/orders";
import { App } from "./App";
import { CUTOFF, MATERIALS, Plant } from "./made/plant";
import { pretend, type Scene } from "./made/server";
import { Code, CopyText, Day, Do, Period, PlanLine, To, Views } from "./parts";
import { shown, ticked } from "./table";
import { EXCLUDED } from "./words";
import { choose } from "./test-choose";

/** The first to open a page would wait until its file is made ready, on a busy machine longer than a test waits for anything. */
beforeAll(() => Promise.all(Object.values(import.meta.glob("./pages/*View.tsx")).map((file) => file())), 60_000);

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
const part = (what: ReactNode) => render(<MemoryRouter><HadiProvider locale="en-GB"><ToastProvider>{what}</ToastProvider></HadiProvider></MemoryRouter>);
/** Narrow, it says some pages in one word: their whole names are the titles. */
const menu = async () => within((await screen.findAllByRole("navigation"))[0]!).getAllByRole("link").map((l) => l.title || l.textContent);
const heads = () => screen.getAllByRole("columnheader").map((h) => h.textContent);
/** The first cell of each row that is drawn. */
const drawn = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector("th, td")!.textContent);
/** MO Readiness: the numbers of the orders that are drawn, which stand beside a SEC item and a tick. */
const drawnOrders = () => screen.getAllByRole("row").slice(1).map((r) => /P\/\w+\/\d+/.exec(r.textContent!)![0]);

describe("what is not released", () => {
  beforeEach(() => switchOn(""));
  it("is not in the menu", async () => {
    open("/materials");
    expect(await menu()).toEqual(["Material Explorer", "Data"]);
  });
  it.each(["/overview", "/today", "/plan?open=GL-0100|PC", "/orders", "/shortages", "/procurement", "/buying", "/orders?view=all&open=P/MO/26001"])("leads from %s to the materials, and asks the server for nothing of it", async (at) => {
    const router = open(at);
    await screen.findByRole("table", { name: /^Material Explorer/ });
    expect(router.state.location.pathname).toBe("/materials");
    expect(asked.filter((u) => /orders|buying|overview|shortages/.test(u))).toEqual([]);
  });
  it("opens the materials at the start", async () => {
    const router = open("/");
    await screen.findByRole("table", { name: /^Material Explorer/ });
    expect(router.state.location.pathname).toBe("/materials");
  });
  it.each([["orders", undefined], ["all", "noplan"]] as const)("opens the materials at the start with %s on, %s", async (what, scene) => {
    switchOn(what);
    serve(...(scene ? [scene] : []));
    const router = open("/");
    await waitFor(() => expect(router.state.location.pathname).toBe("/materials"));
  });
  it("is not linked to", () => {
    const [m] = MATERIALS;
    expect([to.overview(), to.plan(m), to.orders({ view: "all" }), to.shortages(), to.supplier("supplier:A"), to.data(), to.material(m!)].map(isOpen)).toEqual([false, false, false, false, false, true, true]);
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
  it.each([["orders", ["Material Explorer", "MO Readiness", "Data"]], ["procurement,overview", ["Overview", "Material Explorer", "Procurement", "Data"]]])("is in the menu at its own place: %s", async (what, names) => {
    switchOn(what);
    open("/materials");
    expect(await menu()).toEqual(names);
  });
  it("opens with Overview, when there is a plan", async () => {
    switchOn("all");
    const router = open("/");
    expect(await screen.findByRole("table", { name: /Critical materials/ })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/overview");
    expect(await menu()).toEqual(["Overview", "Material Explorer", "Material Plan", "MO Readiness", "Shortage Analysis", "Procurement", "Reports", expect.stringMatching(/^Tasks/), "Following", "Data", "Settings"]);
  });
  it.each([
    ["/overview", "Critical materials"], ["/materials", "Material Explorer: Runs short"], ["/plan", "Material Plan"], ["/orders?view=short", "MO Readiness: Uncovered Shortage"],
    ["/shortages", "Shortage Analysis"], ["/procurement", "Procurement: By Supplier"], ["/procurement?view=material", "Procurement: By Material"], ["/reports", "Reports"], ["/reports/late", "Overdue incoming"],
  ])("opens %s", async (at, name) => {
    switchOn("all");
    // A long list draws the rows that its height shows, and nothing has a height here.
    const high = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(600);
    open(at);
    expect(await screen.findByRole("table", { name: new RegExp(name) })).toBeTruthy();
    await waitFor(() => expect(drawn().length).toBeGreaterThan(1));
    high.mockRestore();
  });
  it.each([
    ["/buying?months=3&open=supplier:Norrvik+Steel", "/procurement?months=3&open=supplier:Norrvik+Steel", "Procurement: By Supplier"],
    ["/today", "/overview", "Critical materials"],
    ["/materials?view=all&months=9&open=GL-0100|PC", "/materials?view=all&months=9&open=GL-0100|PC", "Material Explorer: All"],
  ])("keeps an address of before, with what was chosen in it: %s", async (at, now, name) => {
    switchOn("all");
    const router = open(at);
    expect(await screen.findByRole("table", { name: new RegExp(name) })).toBeTruthy();
    expect(router.state.location.pathname + router.state.location.search).toBe(now);
  });
  it("opens after signing in with the address that was asked for before", async () => {
    switchOn("all");
    const answer = pretend();
    await answer("/api/sign-out", { method: "POST" });
    vi.stubGlobal("fetch", answer);
    const router = open("/orders?view=late");
    await userEvent.type(await screen.findByLabelText(/name/i), "ann");
    await userEvent.type(screen.getByLabelText(/^password/i), "A-Password-2030");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByRole("table", { name: /MO Readiness: Late Material/ })).toBeTruthy();
    expect(router.state.location.search).toBe("?view=late");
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
    open("/procurement");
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
      expect(await screen.findByRole("table", { name: /MO Readiness/ })).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
  it("says that only new files help, and to whoever reads that somebody else has to", async () => {
    serve("never", "reads");
    open("/orders");
    expect(await screen.findByText("What the orders of this plan wait for cannot be worked out")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Upload the Odoo files" })).toBeNull();
    // It is so of files that are too old, and of a worker that was stopped three times.
    expect(screen.getByText("Nexus tried, and does not try again. It shows here when new files are published.")).toBeTruthy();
    expect(EXCLUDED.never.means).toBe("The list of excluded materials was changed, and Nexus could not judge this plan with it, so it stands as it was. The next plan is judged with the list as it is then.");
  });
  it("reads the plan again when it is another one by now", async () => {
    // One row on the list: hundreds, drawn at each of the four answers, took longer on a busy machine than a test may.
    serve("one", "stale");
    const answer = fetch;
    let let8 = () => {};
    const plan8 = new Promise<void>((r) => (let8 = r));
    let refused = false;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const answered = await answer(url, init);
      if (answered.status === 409) refused = true;
      if (url === "/api/data" && refused) await plan8; // the new plan takes its time
      return answered;
    });
    const list = () => screen.findByRole("table", { name: /Procurement: By Supplier/ });
    const router = open("/procurement");
    await list();
    await act(() => router.navigate("/procurement?months=3")); // the second question
    await list();
    await act(() => router.navigate("/procurement?months=9")); // the third: refused, the plan is number 8
    await waitFor(() => expect(asked.slice(-2)).toEqual(["/api/buying?revision=7&months=9", "/api/data"]));
    expect(refused).toBe(true);
    expect(screen.queryByText("The actions could not be read")).toBeNull();
    act(let8);
    expect(await screen.findByText("Somebody changed the plan in use. You see the new one.")).toBeTruthy();
    await list();
    expect(asked.at(-1)).toBe("/api/buying?revision=8&months=9");
    expect(screen.queryByText("The actions could not be read")).toBeNull();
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
    await userEvent.click(screen.getByRole("button", { name: "SEC item, order" }));
    await userEvent.click(screen.getByRole("button", { name: "SEC item, order" })); // the last one first
    const rows = drawnOrders();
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
    await userEvent.click(screen.getByRole("button", { name: "SEC item, order" }));
    await userEvent.click(screen.getByRole("button", { name: "SEC item, order" })); // the last one first
    const rows = drawnOrders();
    await router.navigate("/procurement");
    await screen.findByRole("table", { name: /Procurement: By Supplier/ });
    await router.navigate(-1);
    await screen.findByRole("table", { name: /MO Readiness/ });
    expect(drawnOrders()).toEqual(rows);
    // Whoever comes by the menu begins anew.
    await router.navigate("/procurement");
    await screen.findByRole("table", { name: /Procurement: By Supplier/ });
    await router.navigate("/orders?view=short");
    await screen.findByRole("table", { name: /MO Readiness/ });
    expect(drawnOrders()).not.toEqual(rows);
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

describe("which plan a page shows (T103)", () => {
  const line = () => document.querySelector(".nx-plan");
  const batch = { cutoff: CUTOFF } as Parameters<typeof PlanLine>[0]["active"];
  const on = (today: string, mayPublish = true) => part(<PlanLine plan={{ revision: 12, today, staleAfter: 4, judging: "ready", excluded: 0 } as Parameters<typeof PlanLine>[0]["plan"]} active={batch} mayPublish={mayPublish} />);
  it("names the day of the files and the plan", () => {
    on("2026-12-24"); // four days: not old yet
    expect(line()!.textContent).toBe("20 Dec 2026 Odoo files · plan 12");
    expect(line()!.hasAttribute("data-tone")).toBe(false);
  });
  it("turns amber after four days, with the days and the way to the upload", () => {
    on("2026-12-25");
    expect(line()!.textContent).toBe("20 Dec 2026 · 5 days old Upload Odoo files · plan 12");
    expect(line()!.getAttribute("data-tone")).toBe("warning");
    expect(screen.getByRole("link", { name: "Upload" }).getAttribute("href")).toBe("/data");
  });
  it("offers no upload to whoever only reads", () => {
    on("2026-12-25", false);
    expect(line()!.textContent).toBe("20 Dec 2026 · 5 days old Odoo files · plan 12");
  });
  it.each(["/overview", "/materials", "/plan", "/orders", "/shortages", "/procurement", "/data"])("stands on %s, once", async (at) => {
    switchOn("all");
    open(at);
    await waitFor(() => expect(line()?.textContent).toBe("20 Dec 2026 Odoo files · plan 7"));
    expect(document.querySelectorAll(".nx-plan")).toHaveLength(1);
  });
  it.each(["/overview", "/materials", "/data"])("is not on %s without a plan", async (at) => {
    switchOn("all");
    serve("noplan");
    open(at);
    expect(await screen.findByText(at === "/data" ? /There is no plan yet/ : "No plan yet")).toBeTruthy();
    expect(line()).toBeNull();
  });
  it("follows a plan that somebody published, without a new load", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      open("/materials");
      await waitFor(() => expect(line()?.textContent).toMatch(/plan 7$/));
      const answer = fetch;
      vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
        const r = await answer(url.replace("revision=8", "revision=7"), init);
        return /api\/(data|revision)(\?team=1)?$/.test(url) ? Response.json({ ...(await r.json()), revision: 8 }) : r;
      });
      await vi.advanceTimersByTimeAsync(61_000);
      await waitFor(() => expect(line()?.textContent).toMatch(/plan 8$/));
    } finally {
      vi.useRealTimers();
    }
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
    await choose(pick, "12");
    await choose(pick, "6");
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
    const { actions, calls, counts } = plant.buying(6);
    const waits = (key: string) => rows.filter((r) => r.held.some((h) => h.key === key)).length;
    for (const c of calls) expect([c.orders, plant.supplier(c.key, 6)!.orders.length]).toEqual([waits(c.key), waits(c.key)]);
    for (const m of actions.filter((r) => r.action === "purchase")) expect(m.orders).toBe(plant.bought(m.n!, 6)!.orders.filter((o) => !o.through && o.start).length);
    const { orders, pairs, readiness, critical, suppliers } = plant.overview(6, 7);
    expect({ ...pairs }).toEqual(Object.fromEntries(Object.keys(pairs).map((k) => [k, counts[k as keyof typeof counts].pairs])));
    expect([pairs.purchase, pairs.hold, suppliers.count]).toEqual([counts.purchase.rows, counts.hold.rows, calls.filter((c) => c.dates).length]);
    expect(readiness.reduce((sum, r) => sum + r.orders, 0)).toBe(rows.length);
    expect([orders.all, orders.ready, orders.short]).toEqual([rows.length, ...["ready", "short"].map((state) => rows.filter((r) => r.status === state).length)]);
    expect(critical.rows.every((m) => m.actions.length && m.orders)).toBe(true);
  });
  it.each([["made up", plant.overview(6, 7, 99), rows], ["of the server", answers.overview, answers.orders.rows]] as const)("the orders beside a late supplier on Overview are the rows that its link opens, %s", (_, there, all) => {
    expect(there.suppliers.rows.length).toBeGreaterThan(1);
    for (const s of there.suppliers.rows) expect([s.key, s.ordersForLate]).toEqual([s.key, all.filter((r) => holds(r as (typeof rows)[number], s.key, "confirm")).length]);
    // Without the kind there are more: those that only need something of his earlier.
    expect(there.suppliers.rows.some((s) => all.filter((r) => holds(r as (typeof rows)[number], s.key)).length > s.ordersForLate)).toBe(true);
  });
});
