/** Several rows ticked at once (A072): the sums, the file and the one task, on each list. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "./api/call";
import type { ActionRow } from "./api/buying";
import type { Figures, ShortageRow } from "./api/materials";
import type { OrderRow } from "./api/orders";
import { App } from "./App";
import { nameOf } from "./board";
import { Plant } from "./made/plant";
import { pretend } from "./made/server";
import { quantity } from "./quantity";
import { choose } from "./test-choose";
import { totalsOf, wordsOf } from "./Ticks";
import { ACTIONS } from "./words/actions";

const number = String;

describe("the sums", () => {
  it("adds each unit by itself, and says how much is not known", () => {
    expect(totalsOf([{ qty: 2, uom: "PC" }, { qty: 0.1, uom: "KG" }, { qty: null, uom: "KG" }, { qty: 0.2, uom: "KG" }, { qty: 0, uom: "M" }])).toEqual({
      totals: [{ uom: "KG", qty: expect.closeTo(0.3) }, { uom: "M", qty: 0 }, { uom: "PC", qty: 2 }],
      unknown: 1,
    });
  });
  it("leaves nothing of what a computer does with decimals", () => {
    expect(totalsOf([0.3, -0.1, -0.2].map((qty) => ({ qty, uom: "KG" }))).totals).toEqual([{ uom: "KG", qty: 0 }]);
  });
  it("does not make a zero of what nobody knows", () => {
    expect(totalsOf([{ qty: null, uom: "KG" }])).toEqual({ totals: [], unknown: 1 });
  });
});

describe("the words of the task", () => {
  it("holds all the lines where there is room", () => expect(wordsOf(["one", "two"], { number }, 7)).toBe("one\ntwo"));
  it.each([12, 20, 40, 100, 399])("holds whole lines only, never more than %d letters, and says how many are left out", (room) => {
    const lines = Array.from({ length: 60 }, (_, i) => `line ${i}`);
    const said = wordsOf(lines, { number }, room);
    expect(said.length).toBeLessThanOrEqual(room);
    const there = said.split("\n");
    const left = Number(/^and (\d+) more$/.exec(there.pop()!)![1]);
    expect(there).toEqual(lines.slice(0, 60 - left));
  });
});

/** What the server answers from now on: the plan of another file, in which each row number is another delivery. */
let next = false;
const other = (body: string) => {
  const said = JSON.parse(body) as { revision?: number; actions?: ActionRow[] };
  if (said.revision) said.revision++;
  const late = said.actions?.filter((r) => r.action === "late") ?? [];
  const keys = late.map((r) => r.key);
  late.forEach((r, i) => (r.key = keys.at(i - 1)!));
  return JSON.stringify(said);
};
/** What the made-up server says of a list, for the test itself. */
const list = async <T,>(at: string) => (await (await pretend()(at)).json()) as { rows: T[] };
const posted: { url: string; body: Record<string, unknown> }[] = [];
const open = (at: string) => render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] })} />);
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  URL.createObjectURL = () => "blob:made";
  URL.revokeObjectURL = () => undefined;
  forget();
  localStorage.clear();
  sessionStorage.clear();
  posted.length = 0;
  next = false;
  const answer = pretend();
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "POST") posted.push({ url: new URL(url, "http://nexus").pathname, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    return next && init?.method !== "POST" ? answer(url.replace("revision=8", "revision=7"), init).then(async (r) => new Response(other(await r.text()), { status: r.status })) : answer(url, init);
  }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const bar = (n: number) => screen.getByRole("region", { name: `${n} chosen` });
/** What the bar says under one name. */
const sum = (n: number, label: string) => [...within(bar(n)).getByText(label).closest("div")!.querySelectorAll("dd")].map((d) => d.textContent);
const title = () => within(screen.getByRole("dialog", { name: "Give a task" })).getByRole<HTMLInputElement>("textbox", { name: "What is to be done" });
const give = async (named: string) => {
  await userEvent.click(screen.getByRole("button", { name: "One task for these" }));
  const dialog = await screen.findByRole("dialog", { name: "Give a task" });
  expect(title().value).toBe(named);
  await choose(await within(dialog).findByRole("combobox", { name: "Who does it" }), "2"); // by the key, since the name stands there with the position
  await userEvent.click(within(dialog).getByRole("button", { name: "Give the task" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  return posted.find((p) => p.url === "/api/tasks")!.body;
};

const total = (parts: { qty: number | null; uom: string }[]) => {
  const { totals, unknown } = totalsOf(parts);
  return [...totals.map((t) => `${quantity(t.qty)} ${t.uom}`), ...(unknown ? [`${unknown} not known`] : [])];
};
const rowsThere = async (name: RegExp, many: number) => {
  const table = await screen.findByRole("table", { name });
  // The table stands there before its rows do.
  await waitFor(() => expect(table.querySelectorAll("tbody .hd-box").length).toBeGreaterThanOrEqual(many));
  return within(table).getAllByRole("checkbox");
};
/** Each sum of the bar, worked out here from what the server says. `n` is the row, `code` begins the title of the task. */
const LISTS = [
  {
    at: "/orders?view=late", name: /^MO Readiness/, file: "/api/orders.xlsx", noun: "order", label: "MO Readiness",
    read: async () => (await list<OrderRow>("/api/orders?months=6")).rows.filter((r) => r.status === "late").map((r) => ({ n: r.n, code: r.ref, sums: { Quantity: r.qty }, uom: r.uom })),
  },
  {
    at: "/materials?view=all", name: /^Material Explorer/, file: "/api/materials.xlsx", noun: "material", label: "Material Explorer",
    read: async () => (await list<Figures>("/api/materials?months=6")).rows.map((r) => ({ n: r.n, code: r.code, sums: { "On Hand": r.onHand }, uom: r.uom })),
  },
  {
    at: "/shortages", name: /^Shortage Analysis/, file: "/api/shortages.xlsx", noun: "material", label: "Shortage Analysis",
    read: async () => (await list<ShortageRow>("/api/shortages?months=6")).rows.filter((r) => r.actions.length).map((r) => ({ n: r.n, code: r.code, sums: { Demand: r.demand, Shortage: r.shortage }, uom: r.uom })),
  },
];
describe.each(LISTS)("ticked rows of $at", ({ at, name, file, noun, label, read }) => {
  it("have the sum of each unit, a file of these alone in the order of the list, and one task that names each", async () => {
    const all = await read();
    open(at);
    const boxes = await rowsThere(name, 3);
    await userEvent.click(boxes[3]!);
    await userEvent.click(boxes[1]!);
    const [one, three] = [all[0]!, all[2]!];
    for (const of of Object.keys(one.sums) as (keyof typeof one.sums)[]) expect(sum(2, of), of).toEqual(total([one, three].map((r) => ({ qty: r.sums[of]!, uom: r.uom }))));

    await userEvent.click(screen.getByRole("button", { name: "Export these" }));
    await screen.findByText(`2 ${noun}s written to Excel.`);
    expect(posted.find((p) => p.url === file)!.body).toMatchObject({ rows: [one.n, three.n], shown: `Only the 2 ${noun}s ticked in ${label}` });

    const task = await give(`Follow up ${one.code} and 1 more ${noun}`);
    expect(task.about).toBeNull();
    expect(String(task.words).split("\n").map((l) => l.split(/[ ,]/)[0])).toEqual([one.code, three.code]);
    // Given: nothing is ticked any more.
    expect(screen.queryByText("2 chosen")).toBeNull();
  }, 20_000);
  it("keep what was being written when a new plan comes", async () => {
    open(at);
    await userEvent.click((await rowsThere(name, 3))[1]!);
    await userEvent.click(screen.getByRole("button", { name: "One task for these" }));
    const box = title();
    await userEvent.type(box, ", today");
    const before = box.value;
    next = true;
    window.dispatchEvent(new Event("focus"));
    await screen.findByText(/Somebody changed the plan in use/);
    await screen.findByRole("table", { name, hidden: true });
    expect(title()).toBe(box);
    expect(box.value).toBe(before);
  }, 20_000);
});

describe("what a material says of itself", () => {
  const words = async (at: string, name: RegExp) => {
    open(at);
    const boxes = await rowsThere(name, 1);
    await userEvent.click(boxes[0]!);
    return boxes.length - 1;
  };
  it("does not say “None” is to be bought while its files have to be put right (Material Explorer)", async () => {
    const { rows } = await list<Figures>("/api/materials?months=6");
    const check = rows.filter((r) => r.conditions.includes("check"));
    const many = await words("/materials?view=check", /^Material Explorer/);
    expect(many).toBe(check.length);
    const buys = check.map((r) => ({ qty: r.actions.find((a) => a.kind === "buy")?.qty ?? null, uom: r.uom }));
    expect(sum(many, ACTIONS.purchase.label)).toEqual(total(buys));
    expect(buys.some((b) => b.qty === null)).toBe(true);

    await userEvent.click(screen.getByRole("button", { name: "One task for these" }));
    const lines = within(screen.getByRole("dialog")).getByRole<HTMLTextAreaElement>("textbox", { name: "Say more about it" }).value.split("\n");
    expect(check.some((r) => r.disputed) && check.some((r) => !r.disputed)).toBe(true);
    for (const r of check) {
      const line = lines.find((l) => l.startsWith(`${r.code} `))!;
      expect([line.includes("Verify Supply"), line.includes("Data Issue")], r.code).toEqual([r.disputed, !r.disputed]);
      expect(line).not.toContain("—");
    }
  }, 20_000);
  it("nor in Shortage Analysis", async () => {
    const { rows } = await list<ShortageRow>("/api/shortages?months=6");
    const many = await words("/shortages", /^Shortage Analysis/);
    const unsure = rows.filter((r) => r.actions.some((a) => a.kind === "data" || a.kind === "verify") && !r.actions.some((a) => a.kind === "purchase"));
    expect(unsure.length).toBeGreaterThan(0);
    expect(sum(many, ACTIONS.purchase.label).at(-1)).toBe(`${unsure.length} not known`);
  }, 20_000);
  it("counts, adds, writes and names the same rows also when a filter in a head hides some of them", async () => {
    localStorage.setItem("hadi.table.materials", JSON.stringify({ sort: [], filters: {}, hidden: { short: false }, order: [], widths: {}, page: 1 }));
    const { rows } = await list<Figures>("/api/materials?months=6");
    const many = await words("/materials?view=all", /^Material Explorer/);
    const before = sum(many, "On Hand");
    expect(before).toEqual(total(rows.map((r) => ({ qty: r.onHand, uom: r.uom }))));
    await userEvent.click(screen.getByRole("button", { name: "Filter: Short from" }));
    await userEvent.click((await screen.findAllByRole("checkbox")).find((c) => !c.closest("table"))!);
    await waitFor(() => expect(document.querySelectorAll("tbody .hd-box").length).toBeLessThan(many));
    await userEvent.keyboard("{Escape}");
    expect(within(bar(many)).getByText(/not on this page/)).toBeTruthy();
    expect(sum(many, "On Hand")).toEqual(before);
    await userEvent.click(screen.getByRole("button", { name: "Export these" }));
    await screen.findByText(`${many} materials written to Excel.`);
    expect(posted.find((p) => p.url === "/api/materials.xlsx")!.body.rows).toEqual(rows.map((r) => r.n));
  }, 20_000);
  it.each(["/materials?view=all", "/shortages"])("%s writes nothing under a new plan before its rows are there", async (at) => {
    open(at);
    await rowsThere(/^(Material Explorer|Shortage Analysis)/, 3);
    const made = window.fetch;
    let go = () => undefined as void;
    const wait = new Promise<void>((done) => (go = done));
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (/^\/api\/(materials|shortages)\?/.test(url) ? wait.then(() => made(url, init)) : made(url, init)));
    next = true;
    window.dispatchEvent(new Event("focus"));
    await screen.findByText(/Somebody changed the plan in use/);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await screen.findByText(/there is nothing to write/)).toBeTruthy();
    expect(posted).toHaveLength(0);
    go();
  }, 20_000);
  it("has the focus back in the list after “Clear”", async () => {
    await words("/shortages", /^Shortage Analysis/);
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector("thead .hd-box")));
  });
});

describe("ticked rows of Procurement", () => {
  const made = new Plant({}).buying(6);
  const rowsOf = async () => within(await screen.findByRole("table", { name: /^Procurement/ }));

  it("adds each action by itself, and ticks a supplier with all of its rows", async () => {
    open("/procurement");
    const table = await rowsOf();
    const call = made.calls.find((c) => new Set(made.actions.filter((r) => r.supplierKey === c.key).map((r) => r.action)).size > 1)!;
    const of = made.actions.filter((r) => r.supplierKey === call.key);
    const head = table.getByRole<HTMLInputElement>("checkbox", { name: `Tick ${nameOf(call)}` });
    await userEvent.click(head);
    expect(head.checked).toBe(true);
    for (const a of new Set(of.map((r) => r.action))) expect(sum(of.length, ACTIONS[a].label)).toEqual(total(of.filter((r) => r.action === a)));

    // One off: the heading is in between.
    const own = within(head.closest("tbody")!).getAllByRole<HTMLInputElement>("checkbox");
    await userEvent.click(own[1]!);
    expect([head.checked, head.indeterminate]).toEqual([false, true]);
    await userEvent.click(head);
    expect([head.checked, head.indeterminate]).toEqual([true, false]);

    await userEvent.click(screen.getByRole("button", { name: "Export these" }));
    await waitFor(() => expect(posted.some((p) => p.url === "/api/buying.xlsx")).toBe(true));
    expect([...(posted.find((p) => p.url === "/api/buying.xlsx")!.body.rows as string[])].sort()).toEqual(of.map((r) => r.key).sort());
    await userEvent.click(within(bar(of.length)).getByRole("button", { name: "Clear" }));
    expect(screen.queryByRole("region", { name: /chosen$/ })).toBeNull();
    expect(head.checked).toBe(false);
    // The button is gone with its bar.
    expect(document.activeElement).toBe(table.getByRole("checkbox", { name: "Tick all rows" }));
  }, 20_000);
  it("takes off only the ticks of those that went into the task", async () => {
    open("/procurement");
    const table = await rowsOf();
    await userEvent.click(table.getByRole("checkbox", { name: "Tick all rows" }));
    await userEvent.click(screen.getByRole("radio", { name: /^QC hold review/ }));
    const hold = made.actions.filter((r) => r.action === "hold");
    await waitFor(() => expect(bar(hold.length)).toBeTruthy());
    await userEvent.click(screen.getByRole("button", { name: "One task for these" }));
    const dialog = await screen.findByRole("dialog", { name: "Give a task" });
    await choose(await within(dialog).findByRole("combobox", { name: "Who does it" }), "2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Give the task" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("region", { name: /chosen$/ })).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: /^All/ }));
    await waitFor(() => expect(bar(made.actions.length - hold.length)).toBeTruthy());
  }, 20_000);
  it("forgets the ticks with the plan: in another file the same row is another delivery", async () => {
    open("/procurement");
    const table = await rowsOf();
    await userEvent.click(table.getAllByRole("checkbox", { name: /^Tick Late delivery/ })[0]!);
    expect(bar(1)).toBeTruthy();
    next = true;
    window.dispatchEvent(new Event("focus"));
    await screen.findByText(/Somebody changed the plan in use/);
    await waitFor(() => expect(document.querySelectorAll(".nx-groups .hd-box").length).toBeGreaterThan(5));
    expect(screen.queryByRole("region", { name: /chosen$/ })).toBeNull();
    expect(document.querySelectorAll(".nx-groups .hd-box:checked")).toHaveLength(0);
  }, 20_000);
  it("says what is open beside what is needed, so that a late one nobody needs is no “0” alone, and names each tick apart", async () => {
    open("/procurement");
    const table = await rowsOf();
    const names = table.getAllByRole("checkbox").map((b) => b.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(names.length);
    const r = made.actions.find((a) => a.action === "late" && a.qty === 0)!;
    await userEvent.click(table.getAllByRole("checkbox", { name: new RegExp(`^Tick Late delivery, ${r.code}, ${r.po}`) })[0]!);
    expect(within(bar(1)).getByText("Action qty")).toBeTruthy();
    const task = await give(`Follow up ${r.code}`);
    expect(task.words).toContain(`action qty 0 ${r.uom}, open ${quantity(r.open)} ${r.uom}`);
  }, 20_000);
  it("counts and writes only what the filters leave in sight", async () => {
    open("/procurement");
    const table = await rowsOf();
    await userEvent.click(table.getByRole("checkbox", { name: "Tick all rows" }));
    expect(bar(made.actions.length)).toBeTruthy();
    const late = made.actions.filter((r) => r.action === "late");
    await userEvent.click(screen.getByRole("radio", { name: /^Late delivery/ }));
    await waitFor(() => expect(bar(late.length)).toBeTruthy());
    expect(within(bar(late.length)).queryByText(ACTIONS.purchase.label)).toBeNull();
  }, 20_000);
});

describe("on a phone", () => {
  it.each(["/orders", "/materials", "/shortages", "/procurement"])("%s has no ticks", async (at) => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("640px"), media: q, addEventListener() {}, removeEventListener() {} }));
    open(at);
    await screen.findByRole("table");
    expect(document.querySelector("table .hd-box")).toBeNull();
  });
});
