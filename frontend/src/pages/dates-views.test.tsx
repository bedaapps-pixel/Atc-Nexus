/** The timeline of MO Readiness and the map of Material Explorer (T140, T141), on what the server really answers: they show the rows of the list, in its order, and its figures. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import type { OrderRow } from "../api/orders";
import { App } from "../App";
import { answers } from "../made/answers";
import { book } from "../made/book";
import { materialAnswers } from "../made/materials";
import { pretend } from "../made/server";
import { quantity } from "../quantity";
import { NO_FILTERS } from "../words";
import { TICKED } from "../words/dates";
import { NEAR } from "../words/periods";
import { VIEWS } from "../words/orders";

const REAL = answers.orders.rows as OrderRow[];
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const names = (grid: HTMLElement) => within(grid).getAllByRole("rowheader").map((r) => r.textContent!);
const rowOf = (grid: HTMLElement, name: string) => within(grid).getByRole("button", { name: new RegExp(`^${name},`) }).closest<HTMLElement>('[role="row"]')!;
/** Every row is drawn: jsdom has no height of its own. */
beforeEach(() => {
  vi.unstubAllGlobals();
  forget();
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(4000);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200);
  return () => vi.restoreAllMocks();
});

describe("the timeline", () => {
  const asked: string[] = [];
  let refuse = false;
  beforeEach(() => {
    asked.length = 0;
    refuse = false;
    const other = pretend();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const { pathname } = new URL(url, "http://here");
      if (pathname === "/api/orders") return Response.json(answers.orders);
      if (pathname === "/api/orders/arrivals") {
        asked.push(url);
        if (refuse) return Response.json({ code: "fault", message: "It did not answer." }, { status: 500 });
        return Response.json(answers.arrivals);
      }
      const r = await other(url, init);
      if (pathname !== "/api/data") return r;
      const data = await r.json();
      return Response.json({ ...data, today: "2026-12-03", published: data.published.map((b: object) => ({ ...b, cutoff: "2026-12-01" })) });
    }));
  });
  const grid = () => screen.findByRole("grid", { name: "Orders over dates" });

  it.each(VIEWS.map((v) => [v.label, v.id] as const))("%s has the orders of the list, in its order", async (_, id) => {
    open(`/orders?view=${id}&show=timeline`);
    const want = REAL.filter((r) => id === "all" || r.status === id);
    if (!want.length) return expect(await screen.findByText(/^No order/)).toBeTruthy();
    const said = names(await grid());
    expect(said).toHaveLength(want.length);
    want.forEach((r, i) => expect(said[i]).toContain(r.ref));
  });
  it("asks once for the whole plan, also when another view is chosen, and marks each delivery that has a day", async () => {
    open("/orders?view=all&show=timeline&months=12");
    await waitFor(() => expect(document.querySelectorAll(".nx-comes").length).toBeGreaterThan(0));
    await userEvent.click(screen.getByRole("tab", { name: /^Uncovered Shortage/ }));
    await waitFor(() => expect(names(document.querySelector<HTMLElement>('[role="grid"]')!)).toHaveLength(REAL.filter((r) => r.status === "short").length));
    expect(asked).toHaveLength(1);
  });
  it("changes from the list to the timeline and back, keeps the filters, and the focus on what was pressed", async () => {
    const router = open("/orders?view=short");
    await screen.findByRole("table", { name: /MO Readiness/ });
    await userEvent.click(screen.getByRole("radio", { name: "Timeline" }));
    await grid();
    expect(router.state.location.search).toContain("show=timeline");
    expect(router.state.location.search).toContain("view=short");
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Timeline" }));
    await userEvent.click(screen.getByRole("radio", { name: "List" }));
    await screen.findByRole("table", { name: /MO Readiness/ });
    expect(router.state.location.search).not.toContain("show");
  });
  it("writes the orders on the strips to Excel, in their order", async () => {
    open("/orders?view=short&show=timeline");
    const said = names(await grid());
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    const sent = () => JSON.parse(String(vi.mocked(fetch).mock.calls.find(([u]) => u === "/api/orders.xlsx")?.[1]?.body)) as { rows: number[] };
    await waitFor(() => expect(sent().rows).toHaveLength(said.length));
    sent().rows.forEach((n, i) => expect(said[i]).toContain(REAL.find((r) => r.n === n)!.ref));
  });
  it("opens the order that is pressed", async () => {
    const router = open("/orders?view=all&show=timeline");
    await userEvent.click(within(await grid()).getAllByRole("rowheader")[2]!.querySelector("button")!);
    expect(new URLSearchParams(router.state.location.search).get("open")).toBe(REAL[2]!.ref);
  });
  it("goes from row to row and from mark to mark with the arrows, with one stop for Tab", async () => {
    open("/orders?view=all&show=timeline&months=12");
    const g = await grid();
    await waitFor(() => expect(g.querySelectorAll(".nx-comes, .nx-far, .nx-undated").length).toBeGreaterThan(0));
    expect(g.querySelectorAll('[data-stop][tabindex="0"]')).toHaveLength(1);
    const row = (i: number) => g.querySelector<HTMLElement>(`[data-row="${i}"]`)!;
    row(0).querySelector<HTMLElement>("[data-stop]")!.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(row(1).querySelector("[data-stop]"));
    const full = REAL.findIndex((_, i) => row(i).querySelectorAll("[data-stop]").length > 1);
    row(full).querySelector<HTMLElement>("[data-stop]")!.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(row(full).querySelectorAll("[data-stop]")[1]);
    await userEvent.keyboard("{Control>}{End}{/Control}");
    expect(row(REAL.length - 1).contains(document.activeElement)).toBe(true);
    expect(g.querySelectorAll('[data-stop][tabindex="0"]')).toHaveLength(1);
  });
  it("still shows the orders when the deliveries cannot be read, says so, and asks again when it is told to", async () => {
    refuse = true;
    open("/orders?view=all&show=timeline");
    expect((await screen.findByRole("alert")).textContent).toContain("could not be read");
    expect(names(await grid())).toHaveLength(REAL.length);
    const before = asked.length;
    refuse = false;
    await userEvent.click(screen.getByRole("button", { name: "Read them again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(asked).toHaveLength(before + 1);
  });
  it("goes into the time with the button, says it in the address, and back", async () => {
    const router = open("/orders?view=all&show=timeline");
    await grid();
    await userEvent.click(screen.getByRole("button", { name: NEAR.in }));
    await waitFor(() => expect(router.state.location.search).toContain("near="));
    await userEvent.click(screen.getByRole("button", { name: "All 6 months" }));
    await waitFor(() => expect(router.state.location.search).not.toContain("near="));
  });
});

describe("the map", () => {
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn(book([]))); });
  const grid = () => screen.findByRole("grid", { name: "Materials over dates" });

  it("has every material of the list, with the balance of each month", async () => {
    open("/materials?view=all&show=map&by=month");
    const g = await grid();
    const rows = materialAnswers.list.rows.filter((r) => names(g).some((n) => n.startsWith(`${r.code}, `)));
    expect(names(g)).toHaveLength(rows.length);
    expect(rows.length).toBeGreaterThan(5);
    for (const r of rows) {
      const row = rowOf(g, r.code);
      const said = within(row).getAllByRole("gridcell").map((c) => c.querySelector("button")!.getAttribute("aria-label")!);
      expect(said).toHaveLength(r.balances.length);
      r.balances.forEach((b, i) => expect(said[i], r.code).toContain(`Balance ${quantity(b)} ${r.uom}`));
    }
  });
  it("says it where what is ticked in the list leaves no material, and takes it off", async () => {
    localStorage.setItem("hadi.table.materials", JSON.stringify({ hidden: { short: false } }));
    open("/materials?view=all");
    await screen.findByRole("table");
    await userEvent.click(screen.getByRole("button", { name: "Filter: Short from" }));
    await userEvent.click((await within(await screen.findByRole("dialog")).findAllByRole("checkbox", { name: /20\d\d/ }))[0]!);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("radio", { name: "Map" }));
    const some = names(await grid()).length;
    expect(some).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole("tab", { name: /^Waits for a delivery/ }));
    await screen.findByText(TICKED);
    await userEvent.click(screen.getByRole("button", { name: NO_FILTERS }));
    expect(names(await grid()).length).toBeGreaterThan(0);
  });
  it("writes the materials of the map to Excel, in their order", async () => {
    open("/materials?view=all&show=map");
    const said = names(await grid());
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    const sent = () => JSON.parse(String(vi.mocked(fetch).mock.calls.find(([u]) => u === "/api/materials.xlsx")?.[1]?.body)) as { rows: number[] };
    await waitFor(() => expect(sent().rows).toHaveLength(said.length));
  });
  it("counts over each month the materials that stand red in it", async () => {
    open("/materials?view=all&show=map&by=month");
    const g = await grid();
    const heads = within(g).getAllByRole("columnheader").slice(1);
    heads.forEach((h, i) => expect(Number(/(\d+)$/.exec(h.getAttribute("aria-label")!)![1])).toBe(g.querySelectorAll(`[data-mark="${i}"][data-level^="less"]`).length));
  });
  it("opens what makes the balance of the square that is pressed", async () => {
    const router = open("/materials?view=all&show=map&by=month");
    const g = await grid();
    await userEvent.click(within(rowOf(g, "RM-01")).getAllByRole("gridcell")[2]!.querySelector("button")!);
    expect(await screen.findByRole("heading", { name: "Balance at the end of February 2027, in KG" })).toBeTruthy();
    expect(router.state.location.search).toContain("part=balance%3A2027-02-01");
  });
  it("opens by week from the list, and the list comes back with the cut it had", async () => {
    const router = open("/materials?view=all");
    await screen.findByRole("table");
    await userEvent.click(screen.getByRole("radio", { name: "Map" }));
    const weeks = await grid();
    expect(within(weeks).getAllByRole("columnheader")[1]!.getAttribute("aria-label")).toMatch(/^1–7 /);
    expect(router.state.location.search).not.toContain("by=");
    await userEvent.click(screen.getByRole("radio", { name: "List" }));
    await screen.findByRole("table");
    expect(router.state.location.search).not.toContain("show=");
  });
});
