/** Several rows ticked at once (A072): the sums, the file and the one task, on each list. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "./api/call";
import type { ActionRow } from "./api/buying";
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
  const answer = pretend();
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "POST") posted.push({ url: new URL(url, "http://nexus").pathname, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    return answer(url, init);
  }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const bar = (n: number) => screen.getByRole("region", { name: `${n} chosen` });
/** What the bar says under one name. */
const sum = (n: number, label: string) => [...within(bar(n)).getByText(label).closest("div")!.querySelectorAll("dd")].map((d) => d.textContent);
const give = async (title: string) => {
  await userEvent.click(screen.getByRole("button", { name: "One task for these" }));
  const dialog = await screen.findByRole("dialog", { name: "Give a task" });
  expect(within(dialog).getByRole<HTMLInputElement>("textbox", { name: "What is to be done" }).value).toBe(title);
  await choose(await within(dialog).findByRole("combobox", { name: "Who does it" }), "2"); // by the key, since the name stands there with the position
  await userEvent.click(within(dialog).getByRole("button", { name: "Give the task" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  return posted.find((p) => p.url === "/api/tasks")!.body;
};

describe.each([
  ["/orders?view=late", /^MO Readiness/, "/api/orders.xlsx", "orders", "Quantity"],
  ["/materials", /^Material Explorer/, "/api/materials.xlsx", "materials", "On Hand"],
  ["/shortages", /^Shortage Analysis/, "/api/shortages.xlsx", "materials", "Demand"],
] as const)("ticked rows of %s", (at, name, file, noun, label) => {
  it("have a sum, a file of these alone in the order of the list, and one task that names each", async () => {
    open(at);
    const table = await screen.findByRole("table", { name });
    // The table stands there before its rows do.
    await waitFor(() => expect(table.querySelectorAll("tbody .hd-box").length).toBeGreaterThan(2));
    const boxes = within(table).getAllByRole("checkbox");
    await userEvent.click(boxes[3]!);
    await userEvent.click(boxes[1]!);
    expect(sum(2, label).length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole("button", { name: "Export these" }));
    await screen.findByText(`2 ${noun} written to Excel.`);
    const { rows, shown } = posted.find((p) => p.url === file)!.body as { rows: number[]; shown: string };
    expect(rows).toHaveLength(2);
    expect(shown).toMatch(new RegExp(`^Only 2 ${noun} that .* had ticked$`));
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(posted.filter((p) => p.url === file)).toHaveLength(2));
    const all = posted.filter((p) => p.url === file)[1]!.body.rows as number[];
    expect(rows).toEqual([all[0], all[2]]);

    const task = await give(`Follow up 2 ${noun}`);
    expect(task.about).toBeNull();
    expect(String(task.words).split("\n")).toHaveLength(2);
    // Given: nothing is ticked any more.
    expect(screen.queryByText("2 chosen")).toBeNull();
  }, 20_000);
});

describe("ticked rows of Procurement", () => {
  const made = new Plant({}).buying(6);
  const total = (rows: ActionRow[]) => totalsOf(rows).totals.map((t) => `${quantity(t.qty)} ${t.uom}`);
  const rowsOf = async () => within(await screen.findByRole("table", { name: /^Procurement/ }));

  it("adds each action by itself, and ticks a supplier with all of its rows", async () => {
    open("/procurement");
    const table = await rowsOf();
    const call = made.calls.find((c) => new Set(made.actions.filter((r) => r.supplierKey === c.key).map((r) => r.action)).size > 1)!;
    const of = made.actions.filter((r) => r.supplierKey === call.key);
    const head = table.getByRole<HTMLInputElement>("checkbox", { name: `Tick ${nameOf(call)}` });
    await userEvent.click(head);
    expect(head.checked).toBe(true);
    for (const a of new Set(of.map((r) => r.action))) expect(sum(of.length, ACTIONS[a].label).filter((t) => !t.endsWith("not known"))).toEqual(total(of.filter((r) => r.action === a)));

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
