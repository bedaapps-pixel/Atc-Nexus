/** Reports (T090): the page on the real answers of the server (made/answers.ts). Its figures are held against their pages in backend/tests/test_reports.py. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import type { Report } from "../api/reports";
import { App } from "../App";
import { answers } from "../made/answers";
import { pretend, type Scene } from "../made/server";

const { buy, late, readiness } = answers.report as unknown as Record<"buy" | "late" | "readiness", Report>;
const asked: { path: string; body?: Record<string, unknown> }[] = [];
const serve = (...scenes: Scene[]) => {
  const server = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ path: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return server(url, init);
  }));
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  URL.createObjectURL = () => "blob:made";
  URL.revokeObjectURL = () => undefined;
  // A long list draws the rows that its height shows, and nothing has a height here.
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(9000);
  forget();
  localStorage.clear();
  asked.length = 0;
  serve();
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return Object.assign(router, { where: () => router.state.location.pathname + decodeURIComponent(router.state.location.search.replaceAll("+", " ")) });
};
const table = (name: string) => screen.findByRole("table", { name });
const heads = () => screen.getAllByRole("columnheader").map((h) => h.textContent);
const at = (r: Report, id: string) => r.columns.findIndex((c) => c.id === id);
/** The rows, without the headings of the groups. */
const lines = async (r: Report) => {
  const all = within(await table(r.name)).getAllByRole("row").slice(1).filter((l) => !l.matches(".hd-group"));
  return all.map((l) => [...l.querySelectorAll("th, td")].map((c) => c.textContent));
};
const drawn = async (r: Report) => { await table(r.name); await screen.findByRole("columnheader", { name: new RegExp(r.columns[0]!.head) }); };
const file = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Export" }));
  await waitFor(() => expect(asked.some((a) => a.path.endsWith(".xlsx"))).toBe(true));
  return asked.find((a) => a.path.endsWith(".xlsx"))!;
};
const filter = async (name: string, value: string) => {
  await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  await userEvent.selectOptions(await screen.findByRole("combobox", { name }), value);
  await userEvent.keyboard("{Escape}");
};

describe("the reports", () => {
  it("are the ones the server names, each with its number, and the first is open", async () => {
    const router = open("/reports");
    await drawn(buy);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(answers.reports.reports.map((r) => `${r.name}${r.rows}`));
    expect(router.where()).toBe("/reports?report=buy");
    await userEvent.click(screen.getByRole("tab", { name: /Late from suppliers/ }));
    await drawn(late);
    expect(router.where()).toBe("/reports?report=late");
  });
  it("takes a further one of the server without a line of its own here", async () => {
    const server = globalThis.fetch;
    const one: Report = { ...buy, id: "steel", name: "Steel only", noun: { one: "steel", other: "steels" } };
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (String(url).startsWith("/api/reports?")) return new Response(JSON.stringify({ ...answers.reports, revision: 7, reports: [...answers.reports.reports, { id: "steel", name: one.name, one: one.one, page: one.page, rows: 2 }] }));
      return String(url).startsWith("/api/reports/steel?") ? new Response(JSON.stringify({ ...one, revision: 7 })) : server(url, init);
    });
    open("/reports");
    await userEvent.click(await screen.findByRole("tab", { name: /Steel only/ }));
    expect(await lines(one)).toHaveLength(2);
    expect(screen.getAllByText("2 steels").length).toBeGreaterThan(0);
  });
  it("shows the first for the name of one that is not there", async () => {
    open("/reports?report=gone");
    await drawn(buy);
  });
  it.each([["buy", buy], ["late", late], ["readiness", readiness]] as const)("has every row and column of %s, and says what is not known", async (id, r) => {
    open(`/reports?report=${id}&by=-`);
    await drawn(r);
    const [said, there] = [await lines(r), r.columns.filter((c) => !c.hidden)];
    expect(heads()).toEqual(there.map((c) => c.head));
    expect(said).toHaveLength(r.rows.length);
    r.rows.forEach((row, i) => there.forEach((c, j) => {
      const value = row.cells[at(r, c.id)];
      if (value === null) expect(said[i]![j]).toBe(c.kind === "number" ? "—" : "Not known");
      else if (c.kind === "text" || value === "") expect(said[i]![j]).toBe(`${String(value)}${row.under?.[c.id] ?? ""}`);
    }));
    expect(screen.getByText(new RegExp(`Every figure is the one of ${r.page}`))).toBeTruthy();
  });
  it("stands under headings with the number of their rows, those of page 12 in its order", async () => {
    open("/reports?report=readiness");
    await drawn(readiness);
    const turn = readiness.groups[0]!.turn;
    const many = (name: string) => readiness.rows.filter((r) => r.cells[at(readiness, "state")] === name).length;
    expect([...document.querySelectorAll(".hd-group-name")].map((g) => g.textContent)).toEqual(turn.map((name) => `${name}${many(name)} ${many(name) === 1 ? "order" : "orders"}`));
  });
  it("is found by any word, and a filter leaves rows out and changes no figure (I05)", async () => {
    const router = open("/reports?report=late&by=-");
    await drawn(late);
    const [name] = late.rows[0]!.cells as string[];
    await filter("Supplier", name!);
    const left = late.rows.filter((r) => r.cells[0] === name);
    await waitFor(async () => expect(await lines(late)).toHaveLength(left.length));
    expect((await lines(late)).map((l) => l[1])).toEqual(left.map((r) => r.cells[1]));
    expect(router.where()).toContain(`supplier=${name}`);
    await userEvent.type(screen.getByRole("searchbox"), "no such word");
    await userEvent.click(await screen.findByRole("button", { name: "Take the filters off" }));
    await waitFor(async () => expect(await lines(late)).toHaveLength(late.rows.length));
  });
  it("says that the quantities are of the whole plant when it is filtered by who asks (p18)", async () => {
    open("/reports?report=buy&sec=TEST-01");
    await drawn(buy);
    expect(screen.getByText("Plant-wide quantities.")).toBeTruthy();
    const i = buy.asks.findIndex((a) => a.sec === "TEST-01");
    expect(await lines(buy)).toHaveLength(buy.rows.filter((r) => r.asks.includes(i)).length);
  });
});

describe("the file", () => {
  it("is what stands on the page: the same rows, columns and order", async () => {
    open("/reports?report=late");
    await drawn(late);
    const said = await lines(late);
    const { path, body } = await file();
    expect(path).toBe("/api/reports/late.xlsx");
    expect(body).toMatchObject({ revision: 7, months: 6, columns: late.columns.filter((c) => !c.hidden).map((c) => c.id), group: "supplier", shown: "" });
    const rows = body!.rows as string[];
    expect(rows).toHaveLength(late.rows.length);
    const of = new Map(late.rows.map((r) => [r.key, r]));
    expect(rows.map((k) => of.get(k)!.cells[at(late, "row")])).toEqual(said.map((l) => Number(l[heads().indexOf("Row")])));
  });
  it("is two presses from a kept view", async () => {
    const [name] = late.rows[0]!.cells as string[];
    const body = { page: "report-late", name: "For the Sunday call", version: 0, state: { at: { supplier: name, by: "-" }, heads: {}, table: { sort: [], order: [], filters: {}, hidden: { name: true }, widths: {} } } };
    await fetch("/api/views", { method: "POST", body: JSON.stringify(body) });
    open("/reports?report=late");
    await drawn(late);
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Kept views" }), "For the Sunday call");
    const sent = (await file()).body!;
    expect(sent).toMatchObject({ rows: late.rows.filter((r) => r.cells[0] === name).map((r) => r.key), group: null, shown: `Supplier: ${name}` });
    expect(sent.columns).not.toContain("name");
  });
  it("is not written when nothing is on the page", async () => {
    open("/reports?report=late&q=nosuchword");
    await screen.findByText("No row fits");
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await screen.findByText("No delivery line is on the page, so there is nothing to write.")).toBeTruthy();
  });
});

describe("a report and its page", () => {
  it.each([
    ["buy", buy, (key: string) => `/materials?view=all&open=${key}`], ["late", late, (key: string) => `/procurement?open=${key}`], ["readiness", readiness, (key: string) => `/orders?view=all&open=${key}`],
  ] as const)("opens the row of %s where it stands, and Back returns to the report as it was", async (id, r, to) => {
    const router = open(`/reports?report=${id}&by=-&months=3`);
    await drawn(r);
    const row = within(await table(r.name)).getAllByRole("row")[1]!;
    await userEvent.click(within(row).getAllByRole("button")[0]!);
    await waitFor(() => expect(router.where()).toBe(to(r.rows[0]!.opens).replace("open=", "months=3&open=")));
    await router.navigate(-1);
    await drawn(r);
    expect(router.where()).toBe(`/reports?report=${id}&by=-&months=3`);
  });
  it("opens each with the view that was chosen for it, and never over a link", async () => {
    const all = await (await fetch("/api/views", { method: "POST", body: JSON.stringify({ page: "report-late", name: "Ours", version: 0, state: { at: { origin: "Local" }, heads: {}, table: { sort: [], order: [], filters: {}, hidden: { name: true }, widths: {} } } }) })).json();
    await fetch("/api/views/open", { method: "POST", body: JSON.stringify({ page: "report-late", id: all.views[0].id, version: 1 }) });
    const router = open("/reports");
    await drawn(buy);
    await userEvent.click(screen.getByRole("tab", { name: /Late from suppliers/ }));
    await waitFor(() => expect(router.where()).toBe("/reports?report=late&origin=Local"));
    await drawn(late);
    expect(heads()).not.toContain("Description");
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Kept views" }).selectedOptions[0]!.textContent).toBe("Ours");
    await userEvent.click(screen.getByRole("tab", { name: /To buy/ }));
    await waitFor(() => expect(router.where()).toBe("/reports?report=buy"));
    await drawn(buy);
    expect(heads()).toContain("Description");
    await router.navigate("/reports?report=late&supplier=Hexley+Gauges");
    await drawn(late);
    expect(router.where()).toBe("/reports?report=late&supplier=Hexley Gauges");
  });
  it("takes nothing of the one before with it, also when that was not read yet", async () => {
    const server = globalThis.fetch;
    let go = () => {};
    const wait = new Promise<void>((r) => (go = r));
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (String(url).startsWith("/api/reports/late?")) await wait;
      return server(url, init);
    });
    const router = open("/reports?report=late&origin=Local&months=3&q=wire&by=category");
    await userEvent.click(await screen.findByRole("tab", { name: /Readiness of orders/ }));
    await waitFor(() => expect(router.where()).toBe("/reports?report=readiness&months=3"));
    go();
    await drawn(readiness);
    expect(router.where()).toBe("/reports?report=readiness&months=3");
  });
  it("says in small letters why an order has no material lines, and what of a need was taken off", async () => {
    const none = readiness.rows.filter((r) => r.cells[at(readiness, "state")] === "No material lines");
    expect(none.map((r) => r.under!.state)).toContain("No raw material and no consumable");
    open("/reports?report=readiness&by=-&q=No+raw+material");
    await drawn(readiness);
    expect((await lines(readiness)).map((l) => l[1])).toEqual(["No material linesNo raw material and no consumable"]);
    cleanup();
    const server = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (!String(url).startsWith("/api/reports/buy?")) return server(url, init);
      return new Response(JSON.stringify({ ...buy, revision: 7, rows: buy.rows.map((r, i) => (i ? r : { ...r, under: { qty: 1234.5 } })) }));
    });
    forget();
    open("/reports?report=buy&by=-");
    await drawn(buy);
    expect((await lines(buy))[0]![2]).toMatch(/1,234\.5 taken off$/);
    expect(screen.getAllByText(/taken off$/)).toHaveLength(1);
  });
  it("says when it could not be read", async () => {
    serve("failed");
    open("/reports");
    expect(await screen.findByText("The report could not be read")).toBeTruthy();
  });
  it("is not there while it is switched off", async () => {
    vi.stubEnv("VITE_ON", "orders");
    const router = open("/reports");
    await waitFor(() => expect(router.state.location.pathname).toBe("/materials"));
    expect(screen.queryByRole("link", { name: "Reports" })).toBeNull();
  });
});
