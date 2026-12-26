/** Procurement, By Material: the same rows under their material, and what has to be done about one (T063). */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Buying } from "../api/buying";
import { forget } from "../api/call";
import { App } from "../App";
import { answers } from "../made/answers";
import { Plant } from "../made/plant";
import { pretend } from "../made/server";
import { ACTIONS } from "../words/actions";

/** `list`: what the server says instead of the made-up plant. */
const serve = (list?: Pick<Buying, "actions" | "calls" | "materials">, toBuy?: unknown) => {
  const answer = pretend();
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const said = url.startsWith("/api/buying?") ? list : url.startsWith("/api/buying/material/") ? toBuy : undefined;
    return said ? Promise.resolve(new Response(JSON.stringify(said))) : answer(url, init);
  }));
};
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  serve();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const MADE = new Plant({}).buying(6);
const table = () => screen.findByRole("table", { name: /^Procurement/ });
const drawn = async () => {
  await waitFor(() => expect(document.querySelectorAll(".nx-groups tbody tr:not(.nx-group)")).toHaveLength(Number(/(\d+) actions?$/.exec(document.querySelector(".hd-table-foot > .hd-end")!.textContent)![1])));
  return [...(await table()).querySelectorAll("tbody")];
};
const headings = async () => (await drawn()).map((g) => g.querySelector("tr")!.textContent);
const actionsOf = (g: Element) => [...g.querySelectorAll("tr:not(.nx-group)")].map((r) => r.querySelector(".hd-badge")!.textContent);
const figure = (r: Element, id: string) => (r.querySelector(`[data-id="${id}"]`)?.textContent ?? "").replace(/^(Action qty|Orders) /, "");
const panel = () => screen.findByRole("complementary");
const section = async (name: RegExp) => (await within(await panel()).findByRole("heading", { name })).closest("section")!;
const facts = (of: Element) => Object.fromEntries([...of.querySelectorAll("dt")].map((t) => [t.textContent, t.nextElementSibling!.textContent]));

describe("the same rows under their material", () => {
  it.each(["", "&action=late", "&origin=import", "&q=bushing"])("as many of each action, with the same quantities, with %s", async (chosen) => {
    const told = async (view: string) => {
      const { unmount } = render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [`/procurement?view=${view}${chosen}`] })} />);
      const rows = (await drawn()).flatMap((g) => [...g.querySelectorAll("tr:not(.nx-group)")].map((r) => [r.querySelector(".hd-badge")!.textContent, figure(r, "qty"), figure(r, "orders")].join(" ")));
      const counts = screen.getAllByRole("radio").map((r) => r.textContent);
      unmount();
      forget();
      return { rows: rows.sort(), counts };
    };
    const bySupplier = await told("supplier");
    expect(await told("material")).toEqual(bySupplier);
    expect(bySupplier.rows.length).toBeGreaterThan(5);
  });

  it("stand by the orders they affect, then by the earliest need (R035)", async () => {
    open("/procurement?view=material");
    const heads = await headings();
    expect(heads[0]).toMatch(/^CW-0250.*KG23 orders affected$/);
    const orders = heads.map((h) => Number(/(\d+) orders? affected/.exec(h)?.[1] ?? 0));
    expect(orders).toEqual(orders.toSorted((a, b) => b - a));
    expect(heads).toHaveLength(MADE.materials.length);
    expect(heads.at(-1)).toContain("No order needs it now");
    // One with a fault in its data has its number, as on every other page.
    expect(heads.find((h) => h!.startsWith("FN-0012"))).toMatch(/[1-9]\d* orders? affected/);
  });

  it("begin with what is to be bought, in the order of the filters", async () => {
    open("/procurement?view=material");
    const order = Object.values(ACTIONS).map((a) => a.label);
    for (const g of await drawn()) {
      const at = actionsOf(g).map((a) => order.indexOf(a!));
      expect(at).toEqual(at.toSorted((a, b) => a - b));
    }
    // One that needs a purchase, two answers of a supplier and one of quality at the same time.
    const board = (await drawn()).find((g) => g.textContent.startsWith("PB-0030"))!;
    expect(actionsOf(board)).toEqual(["Purchase required", "Expedite delivery", "Late delivery", "QC hold review"]);
  });

  it("say what a hold would cover, and which totals differ", async () => {
    open("/procurement?view=material");
    const heads = await headings();
    expect(heads.find((h) => h.startsWith("PB-0030"))).toContain("On hold 83, short 2,160.72 at the end of May: covers 83, still short 2,077.72");
    expect(heads.find((h) => h.startsWith("CR-0015"))).toContain("Deliveries 420, stock report 385.5, difference 34.5");
  });

  it("are two materials when one code has two units", async () => {
    const [row] = answers.buying.actions.filter((r) => r.key === "purchase:BUY|KG");
    const [material] = answers.buying.materials;
    serve({
      calls: [], materials: [{ ...material!, orders: 2 }, { ...material!, n: 99, uom: "M", orders: 1 }],
      actions: [{ ...row!, orders: 2 }, { ...row!, key: "purchase:BUY|M", n: 99, uom: "M", qty: 40, orders: 1 }],
    } as unknown as Buying, { ...answers.toBuy["BUY|KG"], request: "BUY  Test wire\nQuantity: 40 M" });
    const router = open("/procurement?view=material");
    expect((await headings()).map((h) => h.replace(/^(BUY)+/, ""))).toEqual(["Test wireKG2 orders affected", "Test wireM1 order affected"]);
    expect(document.querySelector(".hd-table-foot > .hd-end")!.textContent).toBe("2 materials, 2 actions");
    await userEvent.click(within(await table()).getAllByRole("button", { name: "BUY" })[1]!);
    expect(router.state.location.search).toContain("open=BUY%7CM");
    expect((await section(/^Purchase required$/)).textContent).toContain("40 M, to deliver as soon as possible");
  });
});

describe("the panel of a material", () => {
  it("has the request to copy, the orders and what else they wait for", async () => {
    const user = userEvent.setup();
    serve(answers.buying as unknown as Buying, answers.toBuy["HELD|KG"]);
    open("/procurement?view=material&open=HELD|KG");
    const part = await section(/^Purchase required$/);
    expect(part.textContent).toContain("9 KG, to deliver by 19 Dec 2026. No supplier until there is an order.");
    await user.click(await within(part).findByRole("button", { name: "Copy the request" }));
    expect(await navigator.clipboard.readText()).toBe("HELD  Test wire\nQuantity: 9 KG\nDeliver by 19 Dec 2026");
    expect(part.textContent).toContain("7 KG is on quality hold. Ask quality before it is bought.");
    const [, row] = within(part).getAllByRole("row");
    expect(row!.textContent).toMatch(/^TEST-01 P\/MO\/00003.*20 Dec 2026.*9.*BUY/);
  });
  it("p18: names an order by its SEC item, its number small under it, and one without says so", async () => {
    const names = (of: Element) => [...of.querySelectorAll(".nx-mo")].map((n) => [n.querySelector("strong")!.textContent, n.querySelector("small")!.textContent]);
    const { orders } = answers.toBuy["BUY|KG"];
    const want = (o: { ref: string; sec: string }) => (o.sec ? [o.sec, o.ref] : [o.ref, "No SEC item"]);
    serve(answers.buying as unknown as Buying, answers.toBuy["BUY|KG"]);
    open("/procurement?view=material&open=BUY|KG");
    const part = await section(/^Purchase required$/);
    await within(part).findByRole("table");
    expect(names(part)).toEqual(orders.map(want));
    expect(orders.map((o) => !!o.sec).sort()).toEqual([false, true]);
    cleanup();
    open("/procurement?view=material&open=DIFFER|KG");
    const { check } = (answers.buying as unknown as Buying).actions.find((a) => a.code === "DIFFER" && a.check)!;
    expect(names(await section(/^Verify Supply$/))).toEqual(check!.orders.map(want));
  });

  // That the quantity is the one of Material Explorer is held by the tests of the server, over whole plans.
  it("leads to the material in Material Explorer and in Material Plan", async () => {
    open("/procurement?view=material&open=RB-0025|PC&months=6");
    const link = await within(await panel()).findByRole("link", { name: "Material Explorer" });
    expect(link.getAttribute("href")).toMatch(/^\/materials\?.*open=RB-0025%7CPC/);
    expect(within(await panel()).getByRole("link", { name: "Material Plan" })).toBeTruthy();
  });

  it("counts a hold nowhere as supply: it covers the smaller of what is short and what is held (p14)", async () => {
    open("/procurement?view=material&open=PB-0030|KG&part=hold");
    const part = await section(/^QC hold review$/);
    expect(facts(part)).toEqual({ "QC Hold": "83 KG", "Short at the end of May": "2,160.72 KG", "The hold would cover": "83 KG", "Still short": "2,077.72 KG" });
    for (const r of MADE.actions) if (r.hold?.month) expect([r.qty, r.hold.rest]).toEqual([Math.min(r.hold.short, r.hold.adds), Math.round((r.hold.short - r.hold.relief) * 100) / 100]);
    expect((await section(/^Purchase required$/)).textContent).toContain("2,160.72 KG, to deliver as soon as possible"); // the hold is not taken off
  });

  it("advises neither to buy nor to expedite while the totals differ", async () => {
    open("/procurement?view=material&open=CR-0015|KG");
    const part = await section(/^Verify Supply$/);
    expect(facts(part)).toEqual({ Deliveries: "420 KG", "Stock report": "385.5 KG", Difference: "34.5 KG" });
    expect(part.textContent).toMatch(/It touches 5 orders:/);
    expect(part.textContent).toMatch(/Transfer RM01\/IN\/\d+, row \d+ of the transfers/);
    for (const other of [/^Purchase required$/, /^Deliveries to ask about/]) expect(within(await panel()).queryByRole("heading", { name: other })).toBeNull();
    expect(actionsOf((await drawn()).find((g) => g.textContent.startsWith("CR-0015"))!)).toEqual(["Verify Supply"]);
  });

  it("shows its deliveries, and leads to the supplier", async () => {
    const router = open("/procurement?view=material");
    await drawn();
    await userEvent.click(within(await table()).getByRole("button", { name: "FB-1660" }));
    const part = await section(/^Deliveries to ask about \(1\)$/);
    expect(part.textContent).toMatch(/43 of 143 PC.*Due 25 Jan 2027, usable from 1 Feb 2027.*Ask for it by 22 Dec 2026, 34 days earlier/);
    await userEvent.click(within(part).getByRole("button", { name: "Tarrow Fasteners" }));
    expect(router.state.location.search).toBe("?view=material&open=supplier%3ATarrow+Fasteners");
    await waitFor(() => expect(within(screen.getByRole("complementary")).getByRole("heading", { name: "Tarrow Fasteners" })).toBeTruthy());
  });
});
