/** Kept views (T088, R047; p19): what a page does with them. What the server holds is in backend/tests/test_kept.py. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyState, type Column } from "hadi-ui";
import { forget } from "./api/call";
import type { KeptState, KeptView } from "./api/views";
import { App } from "./App";
import { addressOf, fitted, PAGES, same, stateOf, tableOf } from "./kept";
import { pretend, type Scene } from "./made/server";
import { shown } from "./table";
import { IDLE } from "./words/materials";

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
  asked.length = 0;
  serve();
});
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
    expect(fitted(state, columns)).toEqual({ gone: ["Price", "old"], table: { sort: [{ id: "qty", desc: false }], order: ["code"], filters: {}, hidden: { b7: true }, widths: {} } });
    expect(fitted(state, null).gone).toEqual([]);
  });
  it("does no harm in a table that does not have its column", () => {
    const of: Column<{ code: string }>[] = [{ id: "code", header: "Code", value: (r) => r.code }];
    const rows = [{ code: "B" }, { code: "A" }];
    const table = tableOf({ ...nothing, table: { ...nothing.table, sort: [{ id: "price", desc: true }], filters: { price: ["1"] }, order: ["price"] } });
    expect(shown(rows, of, table)).toEqual({ rows, columns: of });
  });
  it("is the same whichever was chosen first, and another when one thing differs", () => {
    const a = { ...nothing, at: { q: "x", months: "3" } };
    expect(same(a, { ...nothing, at: { months: "3", q: "x" }, heads: { code: "Code" } })).toBe(true);
    expect(same(a, { ...nothing, at: { q: "x" } })).toBe(false);
  });
  it("takes off what was chosen before", () => {
    expect(addressOf(PAGES.plan!, { ...nothing, at: { months: "3" } })).toEqual({ q: null, months: "3", open: null, part: null });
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
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Period" }), "9");
    await press("Keep the changes in “Three”");
    await waitFor(() => expect(calls("/api/views").at(-1)!.body).toMatchObject({ name: "Three", version: 1, state: { at: { months: "9" } } }));
  });
  it("tells the second of two windows, shows what stands there now, and writes over nothing", async () => {
    const [mine] = await keep("orders", "Late", { view: "late" });
    open("/orders?view=all");
    await press(/^Late/);
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Period" }), "3");
    const [other] = await elsewhere("/api/views", { page: "orders", name: "Late", version: mine!.version, state: { ...nothing, at: { view: "short" } } });
    serveAsBefore(mine!); // it is read here just before the other window writes
    await press("Keep the changes in “Late”");
    expect(await screen.findByText(/changed in another window/)).toBeTruthy();
    expect((await server("/api/views?page=orders").then((r) => r.json())).views).toEqual([other]);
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
  it.each([["/materials", "materials"], ["/plan", "plan"], ["/orders", "orders"], ["/shortages", "shortages"], ["/procurement", "procurement"], ["/reports?report=late", "report-late"]])("is there on %s, each page with its own", async (at, page) => {
    await keep(page, "Only here", { q: "zzz" });
    const router = open(at);
    await screen.findAllByRole("button", { name: /^(Kept views|Keep this view)/ });
    if (page.startsWith("report")) return void expect(within(await screen.findByRole("combobox", { name: "Kept views" })).getByRole("option", { name: "Only here" })).toBeTruthy();
    await press(/^Only here/);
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
    await press("Open the page with “One”");
    await press("Open the page with “Two”");
    await within(await box()).findByRole("button", { name: "Open the page without “Two”" });
    expect(within(await box()).getByRole("button", { name: "Open the page with “One”" }).getAttribute("aria-pressed")).toBe("false");
    await press("Open the page without “Two”");
    await within(await box()).findByRole("button", { name: "Open the page with “Two”" });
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
    cleanup();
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
    await userEvent.click(screen.getByRole("link", { name: "Shortage Analysis" }));
    await screen.findByRole("table", { name: "Shortage Analysis" });
    await router.navigate(-1);
    await screen.findByRole("table", { name: /^MO Readiness/ });
    expect(router.where()).toBe("/orders");
  });
  it("comes again when the page is opened from the menu, also from the page itself", async () => {
    await opensWith("orders", "Call", { months: "3" });
    const router = open("/orders?view=late");
    await screen.findByRole("table");
    await userEvent.click(screen.getByRole("link", { name: "MO Readiness" }));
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
    const router = open(page.startsWith("report") ? `/reports?report=late` : `/${page}`);
    if (page.startsWith("report")) await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Kept views" }), "Old");
    else await press(/^Old/);
    expect(await screen.findByText(new RegExp(`“Old” asks for ${said.replace(/[/]/g, "\\/")}, which is not in the plan in use`))).toBeTruthy();
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toMatchObject(at);
    expect(await screen.findByRole("button", { name: "Take the filters off" })).toBeTruthy();
  });
});

describe("what was in this browser alone", () => {
  const before = (views: unknown) => localStorage.setItem("hadi.views.orders", JSON.stringify(views));
  it("goes to the server once, beside those that are there", async () => {
    await keep("orders", "Late");
    before([{ name: "Late", state: { ...emptyState, sort: [{ id: "qty", desc: true }], widths: { qty: 90.5 } } }, { name: "Few", state: { hidden: { qty: true } } }, { name: 5 }]);
    open("/orders");
    const list = await box();
    expect(await within(list).findByRole("button", { name: /^Late, from this computer/ })).toBeTruthy();
    expect(await within(list).findByRole("button", { name: /^Few/ })).toBeTruthy();
    expect(localStorage.getItem("hadi.views.orders")).toBeNull();
    expect(calls("/api/views").map((c) => c.body!.name)).toEqual(["Late", "Late, from this computer", "Few"]);
    expect(calls("/api/views")[1]!.body).toMatchObject({ state: { at: {}, table: { sort: [{ id: "qty", desc: true }], widths: { qty: 91 } } } });
  });
  it("stays there while the server does not answer", async () => {
    before([{ name: "Few", state: { hidden: { qty: true } } }]);
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (init?.method === "POST" ? Promise.reject(new TypeError("offline")) : server(url, init)));
    open("/orders");
    await screen.findByRole("table");
    await waitFor(() => expect(JSON.parse(localStorage.getItem("hadi.views.orders") ?? "[]")).toHaveLength(1));
  });
});

