/** Overview (T064, T103; p17): each figure against the rows that its address opens, and the page in every state. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { forget } from "../api/call";
import { holds, type OrderRow, type State } from "../api/orders";
import type { ActionRow, Buying } from "../api/buying";
import type { Overview } from "../api/overview";
import { answers } from "../made/answers";
import { Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { partsOf } from "../several";
import { choicesOf, choose } from "../test-choose";
import { Stockroom } from "../made/stock";
import { STATE, UNCONFIRMED } from "../words/orders";

const asked: { url: string; body?: string }[] = [];
const serve = (scenes: Scene[] = [], instead?: Overview) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body as string | undefined });
    return instead && url.startsWith("/api/overview") ? Promise.resolve(new Response(JSON.stringify(instead))) : answer(url, init);
  }));
};
beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked.length = 0;
  serve();
});
const open = (...at: string[]) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: at });
  render(<RouterProvider router={router} />);
  return router;
};
const box = (name: RegExp | string) => screen.findByRole("region", { name });
const cards = async () => [...within(await box("Orders")).getAllByRole("listitem"), ...within(await box(/^Materials/)).getAllByRole("listitem")];
const chart = () => box(/^Readiness of/);
const bars = async () => within(await chart()).getAllByRole("listitem").map((li) => `${li.querySelector(".nx-over-bar span")!.textContent} ${li.querySelector("b")!.textContent}`);
/** The first figure of a text: “2,825 of 4,803” is 2825. */
const figure = (text: string | null) => Number(/\d[\d,]*/.exec(text ?? "")![0].replaceAll(",", ""));

/** The rows that an address opens, by the names in addresses.ts, out of the answers of its page. */
interface Lists {
  orders: (months: number) => OrderRow[];
  buying: (months: number) => Pick<Buying, "actions">;
}
function rowsAt(href: string, from: Lists): { rows: number; pairs: number } {
  const { pathname, searchParams } = new URL(href, "http://nexus");
  const ask = (name: string) => searchParams.get(name);
  const months = Number(ask("months"));
  if (pathname === "/orders") {
    const rows = from.orders(months).filter((r) =>
      (!ask("view") || r.status === ask("view")) && (!ask("group") || r.group === (ask("group") === "-" ? "" : ask("group")))
      && (!ask("unconfirmed") || r.unconfirmed) && (!ask("held") || holds(r, ask("held")!, ask("kind") ?? "")));
    return { rows: rows.length, pairs: NaN };
  }
  expect(pathname).toBe("/procurement");
  const rows = from.buying(months).actions.filter((r: ActionRow) => r.action === ask("action") && (!ask("supplier") || r.supplierKey === ask("supplier")));
  return { rows: rows.length, pairs: new Set(rows.map((r) => `${r.code}|${r.uom}`)).size };
}
const plant = new Plant();
const MADE: Lists = { orders: (m) => plant.list(m, 7).rows, buying: (m) => plant.buying(m) };
const REAL: Lists = { orders: () => answers.orders.rows, buying: () => answers.buying };

describe("each figure opens exactly the rows it counts", () => {
  it.each([
    ["made up, six months", "/overview", MADE, undefined], ["three months", "/overview?months=3", MADE, undefined], ["one month", "/overview?months=1", MADE, undefined],
    ["a product group", "/overview?group=Power+transformers", MADE, undefined], ["no product group", "/overview?group=-&months=3", MADE, undefined],
    ["answers of the server", "/overview", REAL, answers.overview], ["of the server, without a group", "/overview?group=-", REAL, answers.overview],
  ] as const)("%s", async (_, at, lists, instead) => {
    serve([], instead);
    open(at);
    let seen = 0;
    const meet = (link: HTMLElement, what: "rows" | "pairs", n = figure(link.querySelector("strong, b")?.textContent ?? link.textContent)) => {
      expect({ link: link.textContent, n: rowsAt(link.getAttribute("href")!, lists)[what] }).toEqual({ link: link.textContent, n });
      seen++;
    };
    const all = await cards();
    expect(all).toHaveLength(6);
    all.forEach((card, i) => {
      const link = within(card).queryByRole("link");
      if (link) meet(link, i < 2 ? "rows" : "pairs");
      else expect(figure(card.querySelector("strong")!.textContent)).toBe(0);
    });
    for (const link of within(await chart()).getAllByRole("link")) meet(link, "rows");
    for (const row of within(await screen.findByRole("table", { name: "Overdue suppliers" })).getAllByRole("row").slice(1)) {
      const [name, wait] = within(row).getAllByRole("link");
      meet(name!, "rows", figure(row.querySelectorAll("td")[0]!.textContent));
      if (wait) meet(wait, "rows", figure(wait.textContent.split(": ").at(-1)!));
      else expect(row.querySelectorAll("td")[2]!.textContent).toBe("0");
    }
    expect(seen).toBeGreaterThan(8);
  });

  it("the bars together are all orders of the period, and those of the groups together the bars of all", async () => {
    open("/overview?months=3");
    const of = (await cards())[0]!.textContent!;
    const sum = async () => (await bars()).reduce((n, b) => n + figure(b), 0);
    const all = await sum();
    expect(of).toContain(`of ${all} open orders`);
    expect((await chart()).querySelector("h2")!.textContent).toBe(`Readiness of ${all} orders`);
    const pick = screen.getByRole("combobox", { name: "Product group of this chart" });
    let groups = 0;
    for (const o of (await choicesOf(pick)).slice(1)) {
      await choose(pick, o);
      groups += await sum();
    }
    expect(groups).toBe(all);
  });

  it("a critical material opens in Material Plan, for the months of its own figures", async () => {
    open("/overview?months=1");
    const table = await screen.findByRole("table", { name: "Critical materials" });
    const [m] = plant.overview(1, 7).critical.rows;
    expect(within(table).getAllByRole("link")[0]!.getAttribute("href")).toBe(`/plan?${new URLSearchParams({ months: "3", open: `${m!.code}|${m!.uom}` })}`);
  });

  it.each([["/orders", "MO Readiness: All"], ["/materials?view=all", "Material Explorer: All"]])("one month in the address of %s stays one month there", async (at, name) => {
    open(`${at}${at.includes("?") ? "&" : "?"}months=1`);
    await screen.findByRole("table", { name });
    expect(asked.some(({ url }) => /months=1(&|$)/.test(url))).toBe(true);
    expect((screen.getByRole("combobox", { name: "Period" }) as HTMLButtonElement).textContent).toBe("1 month");
  });
});

describe("its charts, month by month", () => {
  /** What a chart says of each month, by the names of its series. */
  const said = (name: RegExp) => [...screen.getByRole("figure", { name }).querySelectorAll(".hd-hit")].map((r) => r.getAttribute("aria-label")!);
  const ORDERS = /by the month of their Start$/;
  it.each([["made up", undefined, "/overview"], ["of the server", answers.overview, "/overview"], ["three months", undefined, "/overview?months=3"]] as const)("the orders of the months are those of the bars beside them, less those without a Start: %s", async (_, instead, at) => {
    serve([], instead);
    open(at);
    const beside = await bars();
    const of = instead ?? plant.overview(at.endsWith("3") ? 3 : 6, 7);
    const months = said(ORDERS);
    expect(months).toHaveLength(of.months.orders.length);
    const rows = instead ? answers.orders.rows : plant.list(of.months.orders.length, 7).rows;
    for (const bar of beside) {
      const [, state, n] = /^(.*) ([\d,]+)$/.exec(bar)!;
      const drawn = months.reduce((sum, m) => sum + Number(new RegExp(`${state} ([\\d,]+)`).exec(m)?.[1]!.replace(",", "") ?? 0), 0);
      const without = rows.filter((r) => !r.start && STATE[r.status as State].label === state).length;
      expect(`${state} ${drawn + without}`).toBe(`${state} ${figure(n!)}`);
    }
  });
  it("a month opens its orders, and the materials that run short in it", async () => {
    let router = open("/overview");
    await cards();
    await userEvent.click(within(screen.getByRole("figure", { name: ORDERS })).getByRole("button", { name: /^Dec: / }));
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe("/orders?view=all&months=1");
    cleanup();
    router = open("/overview");
    await cards();
    await userEvent.click(within(screen.getByRole("figure", { name: ORDERS })).getByRole("button", { name: /^Feb: / }));
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe("/orders?view=all&from=2027-02&months=1");
    cleanup();
    router = open("/overview");
    await cards();
    const { below } = new Stockroom(plant);
    expect(said(/below zero at the end of/)).toEqual(["Dec", "Jan", "Feb", "Mar", "Apr", "May"].map((m, i) => `${m}: Below zero ${below(0, 6)[i]}`));
    await userEvent.click(within(screen.getByRole("figure", { name: /below zero at the end of/ })).getByRole("button", { name: /^Mar: / }));
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe("/materials?from=2027-03&months=1");
  });
  it("says how many orders without a Start stand in no bar, and nothing when there are none", async () => {
    const of = answers.overview as Overview;
    const drawn = of.starts.reduce((sum, m) => sum + Object.values(m).reduce<number>((a, b) => a + b!, 0), 0);
    for (const [more, says] of [[0, null], [1, "1 order without a Start stands in no bar"], [2, "2 orders without a Start stand in no bar"]] as const) {
      forget();
      serve([], { ...of, orders: { ...of.orders, all: drawn + more } });
      open("/overview");
      const chart = await screen.findByRole("figure", { name: ORDERS });
      expect(/\d+ orders? without a Start stands? in no bar/.exec(chart.textContent)?.[0] ?? null).toBe(says);
      cleanup();
    }
  });
  it("one month has nothing to spread, and a plan without a shortage no bars", async () => {
    open("/overview?months=1");
    await cards();
    expect(screen.queryByRole("figure", { name: ORDERS })).toBeNull();
    cleanup();
    serve([], { ...answers.overview, below: [0, 0, 0, 0, 0, 0] } as Overview);
    open("/overview");
    expect(await screen.findByText("No material ends a month below zero")).toBeTruthy();
  });
  it("the late lines of each supplier are drawn against those of the first", async () => {
    open("/overview");
    const rows = within(await screen.findByRole("table", { name: "Overdue suppliers" })).getAllByRole("row").slice(1);
    const lines = rows.map((r) => figure(r.querySelector("td")!.textContent));
    rows.forEach((r, i) => expect(parseFloat(r.querySelector<HTMLElement>("td i")!.style.inlineSize)).toBeCloseTo((100 * lines[i]!) / Math.max(...lines)));
  });
});

describe("what the page says", () => {
  it("names the months, those of the materials too where they are others (p17)", async () => {
    open("/overview");
    expect(await screen.findByText("December 2026 to May 2027, with every open order from before")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "December" }));
    expect(await screen.findByText("Orders: December 2026, with every open order from before. Materials and suppliers: December 2026 to February 2027.")).toBeTruthy();
  });
  it("counts orders on two cards and materials on four, in the order of the book", async () => {
    open("/overview");
    const said = (await cards()).map((c) => c.textContent!.replace(/ ?\d[\d,]* /g, " # "));
    expect(said).toEqual([
      "Ready Now # of # open orders: stock covers all they need", "Uncovered Shortage # of # open orders: something is not ordered",
      "Expedite delivery # materials arrive too late for an order", "Late delivery # materials are past their delivery day, with no new one. Orders need # of them, and of # it is not known",
      "QC hold review # materials have stock on hold that may help", "Purchase required # materials are covered by no open delivery",
    ]);
  });
  it("has the six bars of page 12 in their order, and the words of C24 inside Data Issue", async () => {
    open("/overview");
    expect((await bars()).map((b) => b.replace(/ \d+$/, ""))).toEqual(["Data Issue", "Uncovered Shortage", "Late Material", "Covered by Incoming", "Ready Now", "No material lines"]);
    const { unconfirmed } = plant.overview(6, 7).orders;
    const first = within(await chart()).getAllByRole("listitem")[0]!;
    const link = within(first).getByRole("link", { name: `${unconfirmed} of them: ${UNCONFIRMED}` });
    expect(link.getAttribute("href")).toBe("/orders?months=6&view=data&unconfirmed=1");
  });
  it("changes only the chart with the product group, and keeps it in the address", async () => {
    const router = open("/overview");
    const rest = async () => [...(await cards()), screen.getByRole("table", { name: "Overdue suppliers" }), screen.getByRole("table", { name: "Critical materials" })].map((e) => e.outerHTML);
    const [before, chartBefore] = [await rest(), await bars()];
    await choose(screen.getByRole("combobox", { name: "Product group of this chart" }), "Power transformers");
    expect(router.state.location.search).toBe("?group=Power+transformers");
    expect(await bars()).not.toEqual(chartBefore);
    expect(await rest()).toEqual(before);
    expect(within(await chart()).getByText("The product group changes only this chart and its Excel file.")).toBeTruthy();
    expect(asked.filter(({ url }) => url.startsWith("/api/overview"))).toHaveLength(1);
  });
  it("keeps the order of the server in both lists (R035, R036), and says who is local, import or unknown", async () => {
    open("/overview");
    const first = (of: HTMLElement) => within(of).getAllByRole("row").slice(1).map((r) => r.querySelector("th a")!.textContent);
    const { critical, suppliers } = plant.overview(6, 7);
    expect(first(await screen.findByRole("table", { name: "Critical materials" }))).toEqual(critical.rows.map((m) => m.code));
    const table = screen.getByRole("table", { name: "Overdue suppliers" });
    expect(first(table)).toEqual(suppliers.rows.map((s) => (s.key.startsWith("supplier:") ? s.supplier : `${s.supplier}, ${s.key.split(":")[1]}`)));
    for (const says of ["Local, Saudi Arabia", "Import, Sweden", "Unknown country"]) expect(within(table).getAllByText(says).length).toBeGreaterThan(0);
  });
  it("shows what is to be done now before what asks for nothing, and never a quantity where the totals differ", async () => {
    serve([], {
      ...answers.overview,
      critical: { count: 2, rows: [
        { n: 1, code: "ONE", uom: "KG", name: "Wire", orders: 2, first: "2026-12-05", actions: [{ kind: "purchase", qty: 6 }, { kind: "late", qty: 0 }] },
        { n: 2, code: "TWO", uom: "KG", name: "Wire", orders: 1, first: "2026-12-06", actions: [{ kind: "verify", qty: null }] },
      ] },
    });
    open("/overview");
    const [, one, two] = within(await screen.findByRole("table", { name: "Critical materials" })).getAllByRole("row");
    expect(one!.querySelectorAll("td")[0]!.textContent).toBe("Purchase required+1and Late delivery6 KG");
    expect(two!.querySelectorAll("td")[0]!.textContent).toBe("Verify SupplyThe two totals differ");
  });
  it("shows the first ten critical materials, then all of them", async () => {
    const router = open("/overview");
    const { count } = plant.overview(6, 7).critical;
    const rows = async () => within(await screen.findByRole("table", { name: "Critical materials" })).getAllByRole("row").length - 1;
    expect(await rows()).toBe(10);
    await userEvent.click(screen.getByRole("button", { name: `Show all ${count}` }));
    await waitFor(async () => expect(await rows()).toBe(count));
    expect(router.state.location.search).toBe("?all=1");
    await userEvent.click(screen.getByRole("button", { name: "Show the first ten" }));
    await waitFor(async () => expect(await rows()).toBe(10));
  });
  it("writes the orders of the chart to Excel, of its group alone, and has no button before that is there", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:", revokeObjectURL: () => undefined }));
    for (const [at, body] of [["/overview", { months: 6 }], ["/overview?group=Power+transformers&months=3", { months: 3, group: ["Power transformers"] }], ["/overview?group=-", { months: 6, group: [""] }]] as const) {
      open(at);
      await cards();
      await userEvent.click(screen.getByRole("button", { name: "Export" }));
      await waitFor(() => expect(JSON.parse(asked.find(({ url }) => url === "/api/orders.xlsx")?.body ?? "{}")).toEqual({ revision: 7, view: "readiness", ...body }));
      asked.length = 0;
      cleanup();
    }
    vi.stubEnv("VITE_ON", "overview");
    open("/overview");
    await cards();
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
    expect(screen.getByText("The product group changes only this chart.")).toBeTruthy();
  });
  it("shows no link to a page that is not released, and every figure all the same", async () => {
    vi.stubEnv("VITE_ON", "overview");
    open("/overview");
    expect((await cards()).flatMap((c) => within(c).queryAllByRole("link"))).toEqual([]);
    expect(await bars()).toHaveLength(6);
    const links = within(screen.getByRole("main")).getAllByRole("link").map((l) => l.getAttribute("href")!.split("?")[0]);
    expect(new Set(links)).toEqual(new Set(["/materials"]));
  });
});

describe("in every state", () => {
  it("is the page that Nexus opens on after signing in (T103)", async () => {
    const answer = pretend();
    await answer("/api/sign-out", { method: "POST" });
    vi.stubGlobal("fetch", answer);
    const router = open("/");
    await userEvent.type(await screen.findByLabelText(/name/i), "ann");
    await userEvent.type(screen.getByLabelText(/^password/i), "A-Password-2030");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await cards()).toHaveLength(6);
    expect(router.state.location.pathname).toBe("/overview");
  });
  it("leads to the upload without a plan", async () => {
    serve(["noplan"]);
    open("/overview");
    expect(await screen.findByText("No plan yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Upload the Odoo files" })).toBeTruthy();
  });
  it("says of which day old files are", async () => {
    serve(["old"]);
    open("/overview");
    await cards();
    expect(document.querySelector(".nx-plan")!.textContent).toBe("Files of 20 Dec 2026 · plan 7 · 9 days old Upload");
  });
  it.each([["pending", "Nexus works out what each order waits for"], ["never", "What the orders of this plan wait for cannot be worked out"], ["failed", "The overview could not be read"]] as const)("says so when it is %s", async (scene, words) => {
    serve([scene]);
    open("/overview");
    expect(await screen.findByText(words)).toBeTruthy();
  });
  it("says what is empty, and opens nothing where nothing is", async () => {
    serve(["empty"]);
    open("/overview");
    expect((await cards()).map((c) => `${c.querySelector("strong")!.textContent}${within(c).queryByRole("link") ? " link" : ""}`)).toEqual(Array(6).fill("0"));
    expect(screen.getByText("No order is open in these months")).toBeTruthy();
    expect(screen.getByText("No order lacks a material or waits for one")).toBeTruthy();
    expect(screen.getByText("No delivery is late")).toBeTruthy();
    expect(screen.queryAllByRole("figure")).toEqual([]);
  });
  it("shows several product groups together, in the chart and in its file", async () => {
    const router = open("/overview");
    await cards();
    const pick = screen.getByRole<HTMLButtonElement>("combobox", { name: "Product group of this chart" });
    const sum = async () => (await bars()).reduce((n, b) => n + figure(/[\d,]+$/.exec(b)![0]), 0);
    const [one = "", other = ""] = (await choicesOf(pick)).slice(1, 3);
    await choose(pick, one);
    const first = await sum();
    await choose(pick, other);
    const second = await sum();
    await choose(pick, one, other);
    expect([await sum(), first > 0, second > 0]).toEqual([first + second, true, true]);
    expect(partsOf(new URLSearchParams(router.state.location.search).get("group")!)).toHaveLength(2);
    expect(pick.textContent).toBe("2 product groups");
  });
  it("says that a group of the address has no order, and keeps it chosen", async () => {
    open("/overview?group=Nobody");
    expect(await screen.findByText("No order of this product group is open in these months")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Product group of this chart" }) as HTMLButtonElement).value).toBe("Nobody");
  });
  it("reads the new plan when somebody published another one", async () => {
    serve(["stale"]);
    open("/overview?months=3");
    await cards();
    await userEvent.click(screen.getByRole("radio", { name: "6 months" }));
    await userEvent.click(screen.getByRole("radio", { name: "December" }));
    await waitFor(() => expect(document.querySelector(".nx-plan")!.textContent).toContain("plan 8"));
    expect(await cards()).toHaveLength(6);
  });
});
