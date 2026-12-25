/** Kept views (T088, R047; p19): what a page does with them. What the server holds is in backend/tests/test_kept.py. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyState, type Column } from "hadi-ui";
import { forget } from "./api/call";
import { forgetViews, type KeptState, type KeptView } from "./api/views";
import { App } from "./App";
import { addressOf, fitted, PAGES, same, stateOf, tableOf } from "./kept";
import { pretend, type Scene } from "./made/server";
import { shown } from "./table";
import { IDLE } from "./words/materials";
import { choose } from "./test-choose";

type Asked = { path: string; body?: Record<string, unknown> };
const asked: Asked[] = [];
let server: typeof fetch;
const serve = (...scenes: Scene[]) => {
  server = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ path: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return server(url, init);
  }));
};
/** What another window or another computer does. */
const elsewhere = async (path: string, body: object) => ((await (await server(path, { method: "POST", body: JSON.stringify(body) })).json()) as { views: KeptView[] }).views;
const nothing: KeptState = { at: {}, heads: {}, table: { sort: [], order: [], filters: {}, hidden: {}, widths: {} } };
const keep = (page: string, name: string, at: Record<string, string> = {}, table: Partial<KeptState["table"]> = {}, heads: Record<string, string> = {}) =>
  elsewhere("/api/views", { page, name, version: 0, state: { at, heads, table: { ...nothing.table, ...table } } });
const opensWith = async (page: string, name: string, ...more: Parameters<typeof keep> extends [string, string, ...infer R] ? R : never) => {
  const view = (await keep(page, name, ...more)).find((v) => v.name === name)!;
  await elsewhere("/api/views/open", { page, id: view.id, version: view.version });
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  forget();
  localStorage.clear();
  history.replaceState(null, ""); // the step a reload would find
  asked.length = 0;
  serve();
});
/** The window is closed, and the next `open` is another one. */
const closes = () => {
  cleanup();
  forgetViews();
};
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  const where = () => router.state.location.pathname + decodeURIComponent(router.state.location.search);
  return Object.assign(router, { where });
};
const button = () => screen.findByRole("button", { name: /^Kept views/ });
const box = async () => {
  if (!screen.queryByRole("textbox", { name: "Name of a new view" })) await userEvent.click(await button());
  return (await screen.findByRole("textbox", { name: "Name of a new view" })).closest<HTMLElement>(".nx-views-kept")!;
};
const press = async (name: string | RegExp) => userEvent.click(await within(await box()).findByRole("button", { name }));
const keepAs = async (name: string) => {
  await userEvent.type(within(await box()).getByRole("textbox"), name);
  await press("Keep this view");
};
/** The first order of the list, in its panel. */
const openRow = async () => userEvent.click(await waitFor(() => { const row = document.querySelector<HTMLElement>("tbody button.hd-open"); if (!row) throw new Error("no row yet"); return row; }));
const heads = () => screen.getAllByRole("columnheader").map((h) => h.textContent.replaceAll("\u00a0", " "));
const calls = (path: string) => asked.filter((a) => a.path === path && a.body);

describe("what a view holds", () => {
  const columns = [{ id: "code", header: "Code" }, { id: "qty", header: "Quantity" }];
  it("holds columns, order, filters, groups and periods, and neither an open row nor anything it does not know", () => {
    const get = (n: string) => ({ q: "wire", months: "3", open: "RM-01|KG", part: "buy", else: "x" })[n] ?? "";
    const s = stateOf(PAGES.materials!, get, { ...emptyState, sort: [{ id: "qty", desc: true }], hidden: { code: false, old: true }, widths: { qty: 80.4 }, filters: { code: [] }, page: 4 }, columns);
    expect(s).toEqual({ at: { q: "wire", months: "3" }, heads: { code: "Code", qty: "Quantity" }, table: { sort: [{ id: "qty", desc: true }], order: [], filters: {}, hidden: { code: false }, widths: { qty: 80 } } });
    expect(JSON.stringify(PAGES)).not.toMatch(/"(open|part|revision)"/);
  });
  it("names a column that is gone, leaves it out, and keeps those of a period that is not shown", () => {
    const state = { ...nothing, heads: { price: "Price" }, table: { ...nothing.table, sort: [{ id: "price", desc: false }, { id: "qty", desc: false }], order: ["price", "code"], hidden: { b7: true, old: true }, filters: { price: ["1"] } } };
    expect(fitted(state, columns)).toEqual({ at: {}, gone: ["Price"], unnamed: 1, past: null, table: { sort: [{ id: "qty", desc: false }], order: ["code"], filters: {}, hidden: { b7: true }, widths: {} } });
    expect(fitted(state, null)).toMatchObject({ gone: [], unnamed: 0 });
  });
  it("does no harm in a table that does not have its column", () => {
    const of: Column<{ code: string }>[] = [{ id: "code", header: "Code", value: (r) => r.code }];
    const rows = [{ code: "B" }, { code: "A" }];
    const table = tableOf({ ...nothing, table: { ...nothing.table, sort: [{ id: "price", desc: true }], filters: { price: ["1"] }, order: ["price"] } });
    expect(shown(rows, of, table)).toEqual({ rows, columns: of });
  });
  it("is the same whichever was chosen first, and another when one thing differs", () => {
    const a = { ...nothing, at: { q: "x", months: "3" } };
    expect(same(a, { ...nothing, at: { months: "3", q: "x" } })).toBe(true);
    expect(same(a, { ...nothing, at: { q: "x" } })).toBe(false);
  });
  it("takes off what was chosen before", () => {
    expect(addressOf(PAGES.plan!, { ...nothing, at: { months: "3" } })).toEqual({ q: null, mark: null, months: "3", open: null, part: null, near: null });
  });
});

describe("keeping and choosing", () => {
  it("keeps what the page shows under a name, and brings all of it back", async () => {
    const router = open("/orders?view=all&start=come&months=3");
    await screen.findByRole("table", { name: "MO Readiness: All" });
    await userEvent.click(within(await screen.findByRole("columnheader", { name: /Quantity/ })).getByRole("button", { name: "Quantity" }));
    await keepAs("  For the   Sunday call ");
    expect((await button()).textContent).toBe("For the Sunday call");
    const [sent] = calls("/api/views");
    expect(sent!.body).toMatchObject({ page: "orders", name: "  For the   Sunday call ", version: 0, state: { at: { view: "all", start: "come", months: "3" }, table: { sort: [{ id: "qty", desc: false }] }, heads: { qty: "Quantity" } } });
    expect(JSON.stringify(sent!.body)).not.toMatch(/P\/MO|revision/); // R047: no row, no plan
    await press("Without a view");
    expect(router.where()).toBe("/orders");
    expect(screen.getByRole("columnheader", { name: /Quantity/ }).getAttribute("aria-sort")).not.toBe("ascending");
    await press(/^For the Sunday call/);
    await waitFor(() => expect(router.where()).toBe("/orders?view=all&start=come&months=3"));
    expect(screen.getByRole("columnheader", { name: /Quantity/ }).getAttribute("aria-sort")).toBe("ascending");
  });
  it("closes the open row and takes away a filter of before", async () => {
    await keep("orders", "Late", { view: "late" });
    const router = open("/orders?view=all&start=soon&open=P/MO/00012");
    await screen.findByRole("complementary");
    await press(/^Late/);
    await waitFor(() => expect(router.where()).toBe("/orders?view=late"));
  });
  it("says that something was changed, and keeps that under the same name", async () => {
    await keep("shortages", "Three", { months: "3" });
    open("/shortages");
    await press(/^Three/);
    await screen.findByRole("table");
    expect(within(await box()).queryByRole("button", { name: /^Keep the changes/ })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await choose(await screen.findByRole("combobox", { name: "Period" }), "9");
    await press("Keep the changes in “Three”");
    await waitFor(() => expect(calls("/api/views").at(-1)!.body).toMatchObject({ name: "Three", version: 1, state: { at: { months: "9" } } }));
  });
  describe("two windows with one view", () => {
    /** This one chose it and changed the period; the other one kept a Start in it meanwhile. */
    const both = async (first: (mine: KeptView) => void = () => undefined) => {
      const [mine] = await keep("orders", "W", { view: "late" });
      const router = open("/orders?view=all");
      await press(/^W/);
      await choose(await screen.findByRole("combobox", { name: "Period" }), "3");
      const [other] = await elsewhere("/api/views", { page: "orders", name: "W", version: mine!.version, state: { ...nothing, at: { view: "late", start: "soon" } } });
      first(mine!);
      return { router, other: other!, there: async () => (await server("/api/views?page=orders").then((r) => r.json())).views as KeptView[] };
    };
    it("the second is told when it opens the box, is offered no quiet way over the first, and sees it as it is now", async () => {
      const { router, other, there } = await both();
      const list = await box();
      expect(await within(list).findByText(/“W” was changed in another window after you chose it here\. Nothing was written over it\./)).toBeTruthy();
      expect(within(list).queryByRole("button", { name: /^Keep the changes/ })).toBeNull();
      expect(await there()).toEqual([other]);
      await press("Show it as it is now");
      await waitFor(() => expect(router.where()).toBe("/orders?view=late&start=soon"));
      expect(screen.queryByText(/changed in another window/)).toBeNull();
    });
    it("is told too when the other one was faster by a moment, and may put its own in the place", async () => {
      const { other, there } = await both(serveAsBefore);
      await press("Keep the changes in “W”");
      expect(await screen.findByText(/“W” was changed in another window/)).toBeTruthy();
      expect(await there()).toEqual([other]);
      await press("Keep what you see in its place");
      await waitFor(async () => expect((await there())[0]!.state.at).toEqual({ view: "late", months: "3" }));
      await waitFor(() => expect(screen.queryByText(/changed in another window/)).toBeNull());
    });
    it("may keep its own under a new name, and the first stays", async () => {
      const { other, there } = await both();
      await keepAs("Mine");
      await waitFor(async () => expect(await there()).toEqual([expect.objectContaining({ name: "Mine" }), other]));
      expect((await button()).textContent).toBe("Mine");
    });
    it("that a view opens the page now is no change of it", async () => {
      const [mine] = await keep("orders", "W", { view: "late" });
      open("/orders?view=all");
      await press(/^W/);
      await elsewhere("/api/views/open", { page: "orders", id: mine!.id, version: mine!.version });
      await choose(await screen.findByRole("combobox", { name: "Period" }), "3");
      await press("Keep the changes in “W”");
      await waitFor(() => expect(calls("/api/views").at(-1)!.body).toMatchObject({ name: "W", version: 2, state: { at: { view: "late", months: "3" } } }));
      expect(screen.queryByText(/another window/)).toBeNull();
    });
  });
  it("says that a name is taken, and the letters stay", async () => {
    await keep("orders", "Late");
    open("/orders?view=all");
    await keepAs("late");
    expect(await screen.findByText("There is a view “Late” already. Choose another name.")).toBeTruthy();
    expect(within(await box()).getByRole<HTMLInputElement>("textbox").value).toBe("late");
  });
  it("deletes only after asking once more, and then none is on", async () => {
    await keep("orders", "Late", { view: "late" });
    open("/orders");
    await press(/^Late/);
    await press("Delete “Late”");
    expect(calls("/api/views/delete")).toHaveLength(0);
    await press("Keep it");
    await press("Delete “Late”");
    await press("Delete");
    await waitFor(async () => expect((await button()).textContent).toBe("Views"));
    expect(await within(await box()).findByText(/You have none on this page yet/)).toBeTruthy();
  });
  it("returns to the person's own columns without a view, and never writes over them while one is on", async () => {
    localStorage.setItem("hadi.table.orders", JSON.stringify({ hidden: { product: true }, order: [], widths: {} }));
    await keep("orders", "Few", {}, { hidden: { qty: true } });
    open("/orders");
    const has = (name: string) => heads().some((h) => h.startsWith(name));
    await screen.findByRole("columnheader", { name: /Quantity/ });
    expect(has("Product")).toBe(false);
    await press(/^Few/);
    await waitFor(() => expect([has("Product"), has("Quantity")]).toEqual([true, false]));
    // A column hidden now is hidden in the view.
    await userEvent.click(screen.getByRole("button", { name: "Columns" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: "Start" }));
    await userEvent.keyboard("{Escape}");
    await press("Without a view");
    await waitFor(() => expect([has("Product"), has("Quantity"), has("Start")]).toEqual([false, true, true]));
    expect(JSON.parse(localStorage.getItem("hadi.table.orders")!).hidden).toEqual({ product: true });
  });
  it("stays as it is seen when the view in use is deleted, and a sort then does not make its columns the person's own", async () => {
    localStorage.setItem("hadi.table.orders", JSON.stringify({ hidden: { product: true }, order: [], widths: {} }));
    await keep("orders", "Few", { months: "3" }, { hidden: { qty: true } });
    const router = open("/orders");
    await press(/^Few/);
    await press("Delete “Few”");
    await press("Delete");
    await waitFor(async () => expect((await button()).textContent).toBe("Views"));
    await userEvent.keyboard("{Escape}");
    expect(router.where()).toBe("/orders?months=3");
    expect(heads().some((h) => h.startsWith("Quantity"))).toBe(false);
    await userEvent.click(within(screen.getByRole("columnheader", { name: /^Start/ })).getByRole("button", { name: "Start" }));
    expect(JSON.parse(localStorage.getItem("hadi.table.orders")!).hidden).toEqual({ product: true });
  });
  it("lists them with “2” before “10”, says how many there are, and says a word beside the house", async () => {
    for (const name of ["10", "2", "b", "A", "1", "C"]) await keep("orders", name);
    open("/orders");
    const list = await box();
    expect(within(list).getAllByRole("listitem").map((l) => l.querySelector("strong")!.textContent)).toEqual(["1", "2", "10", "A", "b", "C"]);
    expect(within(list).getByText("6 views, by name")).toBeTruthy();
    // Who speaks to the computer says what is written there (WCAG 2.5.3).
    for (const house of within(list).getAllByRole("button", { name: /^Open with it/ })) expect(house.getAttribute("aria-label")!.startsWith(house.textContent)).toBe(true);
    await press(/^Open with it: “2”/);
    expect((await within(list).findByRole("button", { name: /^Opens the page.*“2”/ })).textContent).toBe("Opens the page");
  });
  it("keeps the focus in the list after one is deleted, or is not", async () => {
    for (const name of ["1", "2", "3"]) await keep("orders", name);
    open("/orders");
    const focused = () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent;
    await press("Delete “2”");
    await press("Keep it");
    await waitFor(() => expect(focused()).toBe("Delete “2”"));
    await press("Delete “2”");
    await press("Delete");
    await waitFor(() => expect(focused()).toBe("3"));
    await press("Delete “3”");
    await press("Delete");
    await waitFor(() => expect(focused()).toBe("1"));
    await press("Delete “1”");
    await press("Delete");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Name of a new view" })));
  });
  it("says a name that is cut whole, on hover and to who hears it", async () => {
    const long = "Everything that starts soon and waits for cable, for Sunday";
    await keep("orders", long, { months: "3" });
    open("/orders");
    await press(new RegExp(`^${long}`));
    expect((await button()).title).toBe(long);
    expect((await button()).getAttribute("aria-label")).toBe(`Kept views: ${long}`);
  });
  it("gets another name in its line, and the focus stays there; a name that another one has is refused", async () => {
    await keep("orders", "Call", { months: "3" });
    await keep("orders", "Other");
    open("/orders");
    await press("Give “Call” another name");
    const name = await screen.findByRole("textbox", { name: "Another name for “Call”" });
    expect(document.activeElement).toBe(name);
    await userEvent.clear(name);
    await userEvent.type(name, "other{Enter}");
    expect(await screen.findByText("There is a view “Other” already. Choose another name.")).toBeTruthy();
    await userEvent.clear(name);
    await userEvent.type(name, "Sunday call{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Give “Sunday call” another name" })));
    expect(calls("/api/views/rename").at(-1)!.body).toMatchObject({ name: "Sunday call" });
    expect(screen.queryByRole("button", { name: /^Call/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Give “Sunday call” another name" }));
    await userEvent.click(screen.getByRole("button", { name: "Leave it" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Give “Sunday call” another name" })));
  });
  it("lets who only reads keep them too", async () => {
    serve("reads");
    open("/orders");
    await screen.findByRole("table");
    await keepAs("Mine");
    expect((await button()).textContent).toBe("Mine");
  });
  it("says why when the server does not answer, and the page goes on", async () => {
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (String(url).startsWith("/api/views") ? Promise.reject(new TypeError("offline")) : server(url, init)));
    open("/orders");
    await screen.findByRole("table", { name: /^MO Readiness/ });
    expect(await within(await box()).findByText(/Nexus does not answer/)).toBeTruthy();
  });
  it.each([["/materials", "materials"], ["/plan", "plan"], ["/orders", "orders"], ["/shortages", "shortages"], ["/procurement", "procurement"], ["/reports/late", "report-late"]])("is there on %s, each page with its own", async (at, page) => {
    await keep(page, "Only here", { q: "zzz" });
    const router = open(at);
    await screen.findAllByRole("button", { name: /^(Kept views|Keep this view)/ });
    if (page.startsWith("report")) await userEvent.click(await screen.findByRole("tab", { name: "Only here" }));
    else await press(/^Only here/);
    await waitFor(() => expect(router.where()).toBe(`${at}?q=zzz`));
  });
});
/** The next reading of the views says this one, as it was a moment ago. */
const serveAsBefore = (view: KeptView) => {
  let once = true;
  const now = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (once && String(url).startsWith("/api/views?")) {
      once = false;
      return new Response(JSON.stringify({ views: [view] }));
    }
    return now(url, init);
  });
};

describe("the view a page opens with", () => {
  it("is chosen in the list, one of a page, and choosing another ends the first", async () => {
    await keep("orders", "One");
    await keep("orders", "Two");
    open("/orders");
    await press(/^Open with it: “One”/);
    await press(/^Open with it: “Two”/);
    await within(await box()).findByRole("button", { name: /^Opens the page.*“Two”/ });
    expect(within(await box()).getByRole("button", { name: /^Open with it: “One”/ }).getAttribute("aria-pressed")).toBe("false");
    await press(/^Opens the page.*“Two”/);
    await within(await box()).findByRole("button", { name: /^Open with it: “Two”/ });
    expect(calls("/api/views/open").at(-1)!.body).toMatchObject({ page: "orders", id: null });
  });
  it("is there when the page is opened, with its table, and is named", async () => {
    await opensWith("orders", "Call", { view: "all", months: "3" }, { hidden: { product: true }, sort: [{ id: "qty", desc: true }] });
    const router = open("/orders");
    await screen.findByRole("table", { name: "MO Readiness: All" });
    expect(router.where()).toBe("/orders?view=all&months=3");
    expect((await screen.findByRole("columnheader", { name: /Quantity/ })).getAttribute("aria-sort")).toBe("descending");
    expect(heads().some((h) => h.startsWith("Product"))).toBe(false);
    expect((await button()).textContent).toBe("Call");
  });
  it("also when it holds nothing but columns, and its table alone is another one", async () => {
    await opensWith("shortages", "Few", {}, { hidden: { closing: true } });
    const router = open("/shortages");
    await screen.findByRole("columnheader", { name: /Shortage/ });
    expect([router.where(), heads().some((h) => h.startsWith("Closing"))]).toEqual(["/shortages", false]);
    closes();
    await opensWith("materials", "In stock", { view: "idle" }, { hidden: { held: true } });
    open("/materials");
    await screen.findByRole("table", { name: `Material Explorer: ${IDLE.label}` });
    await screen.findByRole("columnheader", { name: /On Hand/ });
    expect(heads().some((h) => h.startsWith("QC Hold"))).toBe(false);
  });
  it("never goes over a link with choices in it", async () => {
    await opensWith("orders", "Call", { view: "late", months: "3" }, { hidden: { product: true } });
    const router = open("/orders?start=soon");
    await screen.findByRole("columnheader", { name: /Quantity/ });
    expect(router.where()).toBe("/orders?start=soon");
    expect(heads().some((h) => h.startsWith("Product"))).toBe(true);
    expect((await button()).textContent).toBe("Views");
  });
  it("does not come back over somebody who took it off, and Back finds what was there", async () => {
    await opensWith("orders", "Call", { months: "3" });
    const router = open("/orders");
    await waitFor(() => expect(router.where()).toBe("/orders?months=3"));
    await press("Without a view");
    await waitFor(() => expect(router.where()).toBe("/orders"));
    await screen.findByRole("table");
    await userEvent.click(screen.getByRole("link", { name: "Shortages" }));
    await screen.findByRole("table", { name: "Shortage Analysis" });
    await router.navigate(-1);
    await screen.findByRole("table", { name: /^MO Readiness/ });
    expect(router.where()).toBe("/orders");
  });
  it.each([["orders", "MO Readiness: All", "Quantity"], ["report-late", "Overdue incoming", ""]])("is found by Back with its name, its table and what was changed: %s", async (page, title, sorted) => {
    await opensWith(page, "Call", { months: "3" }, sorted ? { sort: [{ id: "qty", desc: true }], hidden: { product: true } } : { hidden: { name: true } });
    const router = open("/data");
    if (page === "orders") await userEvent.click(await screen.findByRole("link", { name: "Readiness" }));
    else {
      await userEvent.click(await screen.findByRole("link", { name: "Reports" }));
      await userEvent.click(await screen.findByRole("link", { name: "Overdue incoming" }));
    }
    await screen.findByRole("table", { name: title });
    const on = async () => (page === "orders" ? (await button()).textContent : (await screen.findByRole("tab", { selected: true })).textContent);
    await waitFor(async () => expect(await on()).toBe("Call"));
    await choose(screen.getByRole("combobox", { name: "Period" }), "9");
    const before = [router.where(), heads()];
    await userEvent.click(screen.getByRole("link", { name: "Shortages" }));
    await screen.findByRole("table", { name: "Shortage Analysis" });
    await router.navigate(-1);
    await screen.findByRole("table", { name: title });
    await waitFor(async () => expect(await on()).toBe(page === "orders" ? "Call" : "Call, changed"));
    expect([router.where(), heads()]).toEqual(before);
    if (sorted) expect(screen.getByRole("columnheader", { name: /Quantity/ }).getAttribute("aria-sort")).toBe("descending");
    await userEvent.click((await screen.findAllByRole("button", { name: /^(Kept views|Keep this view)/ }))[0]!);
    expect(await screen.findByRole("button", { name: "Keep the changes in “Call”" })).toBeTruthy();
  });
  it("is there after a reload with its name, its sort and what was changed, and a filter of the address", async () => {
    await keep("orders", "Call", { months: "3" }, { sort: [{ id: "qty", desc: false }] });
    let router = open("/orders");
    await press(/^Call/);
    await choose(await screen.findByRole("combobox", { name: "Period" }), "9");
    const quantity = () => screen.findByRole("columnheader", { name: /Quantity/ });
    await waitFor(() => expect(router.where()).toBe("/orders?months=9"));
    // A real browser has the step of the page in `history.state`; here its key is put there.
    const state = router.state.location;
    history.replaceState({ key: state.key }, "");
    await userEvent.click(within(await quantity()).getByRole("button", { name: "Quantity" }));
    const [sorted, where] = [(await quantity()).getAttribute("aria-sort"), router.where()];
    // Nothing says that the page goes: Chromium takes no new state for the step by then.
    await waitFor(() => expect(history.state.viewed.now.table.sort).toEqual([{ id: "qty", desc: true }]));
    closes(); // nothing stays in the window
    router = open(state as unknown as string);
    await waitFor(async () => expect((await button()).textContent).toBe("Call"));
    expect([(await quantity()).getAttribute("aria-sort"), router.where()]).toEqual([sorted, where]);
    expect(await within(await box()).findByRole("button", { name: "Keep the changes in “Call”" })).toBeTruthy();
    // It is of whoever was signed in.
    closes();
    serve("reads");
    await keep("orders", "Theirs", { months: "3" });
    open(state as unknown as string);
    expect((await button()).textContent).toBe("Views");
    expect((await quantity()).getAttribute("aria-sort")).not.toBe(sorted);
  });
  it("is found again by its step, also when another one was chosen beside an open row", async () => {
    serve("one"); // a list so short that its rows are drawn here
    await keep("orders", "One", { months: "3" }, { hidden: { qty: true } });
    await keep("orders", "Two", { months: "9" }, { hidden: { product: true } });
    const router = open("/orders");
    await press(/^One/);
    await waitFor(() => expect(router.where()).toBe("/orders?months=3"));
    await openRow();
    await screen.findByRole("complementary");
    await press(/^Two/);
    await waitFor(() => expect(router.where()).toBe("/orders?months=9"));
    await router.navigate(-1);
    await waitFor(async () => expect((await button()).textContent).toBe("One"));
    const has = (name: string) => heads().some((h) => h.startsWith(name));
    await waitFor(() => expect([router.where(), has("Quantity"), has("Product")]).toEqual(["/orders?months=3", false, true]));
  });
  it("stays when a panel is closed beside which it was kept", async () => {
    serve("one");
    open("/orders?view=all");
    await openRow();
    const panel = await screen.findByRole("complementary");
    await keepAs("Fresh");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(panel).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    expect((await button()).textContent).toBe("Fresh");
  });
  it("comes again when the page is opened from the menu, also from the page itself", async () => {
    await opensWith("orders", "Call", { months: "3" });
    const router = open("/orders?view=late");
    await screen.findByRole("table");
    await userEvent.click(screen.getByRole("link", { name: "Readiness" }));
    await waitFor(() => expect(router.where()).toBe("/orders?months=3"));
    expect((await button()).textContent).toBe("Call");
  });
  it("lets the page open when the server says nothing of views", async () => {
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (String(url).startsWith("/api/views") ? new Response("{}", { status: 500 }) : server(url, init)));
    const router = open("/orders");
    await screen.findByRole("table");
    expect(router.where()).toBe("/orders");
  });
});

describe("what is not there any more", () => {
  it("leaves out a column that is gone, says its name, and the rest works", async () => {
    await keep("shortages", "Old", { months: "3" }, { order: ["price", "code"], sort: [{ id: "price", desc: true }], hidden: { closing: true } }, { price: "Price", code: "Code" });
    const router = open("/shortages");
    await press(/^Old/);
    expect(await screen.findByText("“Old” had a column that is not there any more: Price. The rest is as you kept it.")).toBeTruthy();
    expect([router.where(), heads().some((h) => h.startsWith("Closing"))]).toEqual(["/shortages?months=3", false]);
    await userEvent.click(screen.getByRole("button", { name: "Keep it without" }));
    await waitFor(() => expect(screen.queryByText(/not there any more/)).toBeNull());
    expect(JSON.stringify(calls("/api/views").at(-1)!.body)).not.toContain("price");
  });
  it.each([
    ["shortages", { category: "Raw Material / Gone" }, "the category “Raw Material / Gone”"],
    ["materials", { category: "Raw Material / Gone", view: "all" }, "the category “Raw Material / Gone”"],
    ["procurement", { supplier: "supplier:Nobody" }, "the supplier “Nobody”"],
    ["orders", { group: "GONE", view: "all" }, "the product group “GONE”"],
    ["report-late", { supplier: "Nobody" }, "Supplier “Nobody”"],
  ])("keeps a filter of %s that the new plan does not have, seen and with no rows, and says so", async (page, at, said) => {
    await keep(page, "Old", at as unknown as Record<string, string>);
    const router = open(page.startsWith("report") ? `/reports/late` : `/${page}`);
    if (page.startsWith("report")) await userEvent.click(await screen.findByRole("tab", { name: "Old" }));
    else await press(/^Old/);
    expect(await screen.findByText(new RegExp(`“Old” asks for ${said.replace(/[/]/g, "\\/")}, which is not in the plan in use\\. The filter stays on until you take it off\\.`))).toBeTruthy();
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toMatchObject(at);
    expect(await screen.findByRole("button", { name: "Take the filters off" })).toBeTruthy();
  });
  it("never shows what a column is called inside", async () => {
    await keep("shortages", "Old", {}, { hidden: { m0: true } });
    await keep("shortages", "Older", {}, { hidden: { m0: true, m1: true, price: true } }, { price: "Price" });
    open("/shortages");
    await press(/^Old$/);
    expect(await screen.findByText("“Old” had a column that is not there any more. The rest is as you kept it.")).toBeTruthy();
    await press(/^Older/);
    expect(await screen.findByText("“Older” had columns that are not there any more: Price and 2 more. The rest is as you kept it.")).toBeTruthy();
  });
  // The files are of December 2026.
  it.each([
    ["orders", { view: "all", months: "2026-10.3" }, "/orders?view=all", "Oct to Dec 2026"],
    ["orders", { view: "all", months: "2027-10.3" }, "/orders?view=all", "Oct to Dec 2027"],
    ["procurement", { months: "2026-10.3" }, "/procurement", "Oct to Dec 2026"],
    ["materials", { view: "all", from: "2026-10", months: "3" }, "/materials?view=all", "Oct to Dec 2026"],
    ["materials", { view: "all", from: "2026-10" }, "/materials?view=all", "months from Oct 2026 on"],
    // What was typed into an address once, and kept.
    ["orders", { view: "all", months: "2026-13.3" }, "/orders?view=all", "a period that cannot be read"],
    ["orders", { view: "all", months: "2027-01.99" }, "/orders?view=all", "a period that cannot be read"],
    ["materials", { view: "all", from: "2026-13" }, "/materials?view=all", "a period that cannot be read"],
    ["materials", { view: "all", from: "2027" }, "/materials?view=all", "a period that cannot be read"],
  ])("leaves out a range that the plan does not have, and says so: %s %o", async (page, at, where, span) => {
    await keep(page, "Range", at as unknown as Record<string, string>);
    const said = `“Range” asks for ${span}, and the plan in use has Dec 2026 to Nov 2027. So the period of the view is left out.`;
    const router = open(`/${page}`);
    await press(/^Range/);
    expect(await screen.findByText(said)).toBeTruthy();
    await waitFor(() => expect(router.where()).toBe(where));
    await screen.findAllByRole("table");
    expect(screen.queryByText(/Choose months of these/)).toBeNull();
    const [view] = (await server(`/api/views?page=${page}`).then((r) => r.json())).views as KeptView[];
    await elsewhere("/api/views/open", { page, id: view!.id, version: view!.version });
    closes();
    history.replaceState(null, "");
    const again = open(`/${page}`);
    expect(await screen.findByText(said)).toBeTruthy();
    expect(again.where()).toBe(where);
    await userEvent.click(screen.getByRole("button", { name: "Keep it without" }));
    await waitFor(() => expect(screen.queryByText(said)).toBeNull());
    expect((calls("/api/views").at(-1)!.body!.state as KeptState).at).not.toHaveProperty("months");
  });
  it("and one that the plan has comes as it was kept", async () => {
    await keep("orders", "Range", { view: "all", months: "2027-01.3" });
    const router = open("/orders");
    await press(/^Range/);
    await waitFor(() => expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ view: "all", from: "2027-01", months: "3" }));
    expect(screen.queryByText(/asks for/)).toBeNull();
  });
});

describe("what was in this browser alone", () => {
  const BOX = "hadi.views.orders";
  const before = (views: unknown, box = BOX) => localStorage.setItem(box, JSON.stringify(views));
  const names = async (page = "orders") => ((await server(`/api/views?page=${page}`).then((r) => r.json())).views as KeptView[]).map((v) => v.name);
  const few = { name: "Few", state: { hidden: { qty: true } } };
  /** The server as it is, but for what is kept. */
  const keepingFails = (how: () => Promise<Response>) => vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (init?.method === "POST" && url === "/api/views" ? how() : server(url, init)));
  const visit = async (at = "/orders") => {
    closes();
    open(at);
    await screen.findByRole("table");
    await new Promise((r) => setTimeout(r, 50));
  };
  it("is copied to the server once, beside those that are there, and the browser's own stays as it was", async () => {
    await keep("orders", "Late");
    const kept = [{ name: "Late", state: { ...emptyState, sort: [{ id: "qty", desc: true }], widths: { qty: 90.5 } } }, few, { name: 5 }];
    before(kept);
    open("/orders");
    const list = await box();
    expect(await within(list).findByRole("button", { name: /^Late, from this computer/ })).toBeTruthy();
    expect(await within(list).findByRole("button", { name: /^Few/ })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(BOX)!)).toEqual(kept); // the version before reads it still
    expect(calls("/api/views").map((c) => c.body!.name)).toEqual(["Late", "Late, from this computer", "Few"]);
    expect(calls("/api/views")[1]!.body).toMatchObject({ state: { at: {}, table: { sort: [{ id: "qty", desc: true }], widths: { qty: 91 } }, heads: { qty: "Quantity" } } });
    await visit();
    expect(calls("/api/views")).toHaveLength(3);
  });
  it("does not come back after it was deleted", async () => {
    before([few]);
    await visit();
    await press("Delete “Few”");
    await press("Delete");
    await waitFor(async () => expect(await names()).toEqual([]));
    await visit();
    await box();
    expect(await names()).toEqual([]);
  });
  it("goes to each person who uses the browser, once", async () => {
    before([few]);
    await visit();
    expect(await names()).toEqual(["Few"]);
    serve("reads"); // somebody else, with a list of their own
    await visit();
    expect(await names()).toEqual(["Few"]);
    asked.length = 0;
    await visit();
    expect(calls("/api/views")).toEqual([]);
  });
  it.each([
    ["does not answer", () => Promise.reject(new TypeError("offline"))],
    ["fails", async () => new Response(JSON.stringify({ code: "fault", message: "Nexus could not do that. Try again." }), { status: 500 })],
    ["is the version before, which knows no views", async () => new Response("<h1>Not Found</h1>", { status: 404 })],
  ])("is not lost when the server %s: it is said, and comes the next time", async (_, how) => {
    before([few, { ...few, name: "Other" }]);
    keepingFails(how);
    await visit();
    expect(await within(await box()).findByText(/^This browser kept “Few” and “Other” before, and they are not in your list yet\./)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(BOX)!)).toHaveLength(2);
    vi.stubGlobal("fetch", server);
    await visit();
    expect(await names()).toEqual(["Few", "Other"]);
    expect(within(await box()).queryByText(/This browser kept/)).toBeNull();
  });
  it("says when there is no room for it, comes when there is, and can be left out", async () => {
    for (let i = 1; i <= 30; i++) await keep("orders", `V${i}`);
    before([few, { ...few, name: "Other" }]);
    await visit();
    const said = /^This browser kept “Few” and “Other” before.*A page keeps 30 views at most\. Delete one first\. Nothing is lost/;
    expect(await within(await box()).findByText(said)).toBeTruthy();
    await press("Delete “V1”");
    await press("Delete");
    await waitFor(async () => expect(await names()).toHaveLength(29));
    await visit();
    expect(await within(await box()).findByText(/^This browser kept “Other” before, and it is not/)).toBeTruthy();
    expect(await names()).toContain("Few");
    await press("Leave them out");
    await visit();
    expect(within(await box()).queryByText(/This browser kept/)).toBeNull();
  });
  it("comes also from beside damaged ones, and those are named", async () => {
    // The first breaks in the page already, the second is refused by the server, as planning/kept.py does.
    before([{ name: "Torn", state: { sort: "qty" } }, { name: "Odd", state: { hidden: { qty: "yes" } } }, few]);
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
      String(init?.body).includes('"yes"') ? new Response(JSON.stringify({ code: "bad_request", message: "This view could not be read, so it was not kept." }), { status: 400 }) : server(url, init));
    await visit();
    const said = /^“Torn” and “Odd”, which this browser kept before, are damaged and cannot be read, so they are not in your list\./;
    expect(await within(await box()).findByText(said)).toBeTruthy();
    expect(await names()).toEqual(["Few"]);
    await press("Leave them out");
    await visit();
    expect(within(await box()).queryByText(/damaged/)).toBeNull();
  });
  it("comes once when two windows open at once", async () => {
    before([few]);
    // The other window sent it a moment before, and has not written yet that it did.
    await keep("orders", "Few", {}, { hidden: { qty: true } });
    await visit();
    expect(await names()).toEqual(["Few"]);
  });
  it("leaves out quietly the columns that the version before had", async () => {
    before([{ name: "Mine", state: { ...emptyState, order: ["code", "do", "m0", "short"], widths: { m1: 90, m5: 95 }, hidden: { do: true, waiting: false }, sort: [{ id: "m2", desc: false }] } }], "hadi.views.materials");
    await visit("/materials");
    await press(/^Mine/);
    await waitFor(async () => expect((await button()).textContent).toBe("Mine"));
    expect(screen.queryByText(/not there any more/)).toBeNull();
    expect(calls("/api/views")[0]!.body).toMatchObject({ state: { table: { order: ["code", "short"], widths: {}, hidden: { waiting: false }, sort: [] } } });
  });
  it("lets the views of the server work where the browser keeps nothing", async () => {
    await keep("orders", "There");
    const no = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("no", "SecurityError"); });
    const none = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("no", "QuotaExceededError"); });
    open("/orders");
    expect(await within(await box()).findByRole("button", { name: /^There/ })).toBeTruthy();
    no.mockRestore();
    none.mockRestore();
  });
});
