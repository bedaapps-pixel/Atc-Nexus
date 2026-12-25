/** Overview (T064, T103, T129; p17): each figure against the rows that its address opens, its two views, and the page in every state. */
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { forget } from "../api/call";
import { keyOf, type Materials } from "../api/materials";
import { holds, type OrderRow } from "../api/orders";
import type { ActionRow, Buying } from "../api/buying";
import { answers } from "../made/answers";
import { boardOf, weeksIn } from "../made/board";
import { Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { partsOf } from "../several";
import { choicesOf, choose } from "../test-choose";
import { Stockroom } from "../made/stock";
import { UNCONFIRMED } from "../words/orders";
import { OF_MATERIALS, OF_SHORT } from "../words/overview";
import { ORDERS_STORY } from "../words/stories";

const asked: { url: string; body?: string }[] = [];
/** `instead`: other answers for some addresses, by how they begin. None: it fails. */
const serve = (scenes: Scene[] = [], instead: Record<string, unknown> = {}) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body as string | undefined });
    const at = Object.keys(instead).find((k) => url.startsWith(k));
    if (!at) return answer(url, init);
    return Promise.resolve(instead[at] === null ? new Response(JSON.stringify({ code: "fault", message: "It did not work." }), { status: 500 }) : new Response(JSON.stringify(instead[at])));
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
const REAL_ONES = { "/api/overview?": answers.overview, "/api/overview/board?": answers.board };
const box = (name: RegExp | string) => screen.findByRole("region", { name });
const band = () => box("Where we stand");
/** The six figures of page 17: Ready Now first, then those beside it. */
const cards = async () => [(await band()).querySelector<HTMLElement>(".nx-hero")!, ...within(await band()).getAllByRole("listitem")];
const flow = () => box(/for one answer/);
const node = async (name: RegExp) => within(await flow()).findByRole("button", { name });
const answersBox = () => box("What if they answered?");
const list = async (name: string) => within(await box(name)).findAllByRole("listitem");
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
    const start = ask("start");
    const rows = from.orders(months).filter((r) =>
      (!ask("view") || ask("view") === "all" || r.status === ask("view")) && (!ask("group") || r.group === (ask("group") === "-" ? "" : ask("group")))
      && (!ask("unconfirmed") || r.unconfirmed) && (!ask("held") || holds(r, ask("held")!, ask("kind") ?? "")) && (!ask("alone") || r.alone === ask("held"))
      && (!start || (start === "come" ? r.passed !== null : start === "none" ? !r.start : !!r.start?.startsWith(start))));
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
    ["made up, six months", "/overview", MADE, {}], ["three months", "/overview?months=3", MADE, {}], ["one month", "/overview?months=1", MADE, {}],
    ["a product group", "/overview?group=Power+transformers", MADE, {}], ["no product group", "/overview?group=-&months=3", MADE, {}],
    ["answers of the server", "/overview", REAL, REAL_ONES], ["of the server, without a group", "/overview?group=-", REAL, REAL_ONES],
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
      if (link) meet(link, i < 2 ? "rows" : "pairs", figure(card.querySelector("strong")!.textContent));
      else expect(figure(card.querySelector("strong")!.textContent)).toBe(0);
    });
    for (const row of within(await screen.findByRole("table", { name: "Overdue suppliers" })).getAllByRole("row").slice(1)) {
      const [name, wait] = within(row).getAllByRole("link");
      meet(name!, "rows", figure(row.querySelectorAll("td")[0]!.textContent));
      if (wait) meet(wait, "rows", figure(wait.textContent.split(": ").at(-1)!));
      else expect(row.querySelectorAll("td")[2]!.textContent).toBe("0");
    }
    expect(seen).toBeGreaterThan(8);
  });

  it("the product groups together are all orders of the period, and each opens its own", async () => {
    open("/overview?months=3");
    const all = plant.list(3, 7).rows;
    const buttons = within(await box("Product groups")).getAllByRole("button");
    expect(buttons.map((b) => figure(/of (\d+) ready/.exec(b.textContent)![1]!)).reduce((a, b) => a + b)).toBe(all.length);
    await screen.findByRole("region", { name: /for one answer/ }); // until then they open nothing
    await userEvent.click(within(await box("Product groups")).getByRole("button", { name: /^Power transformers/ }));
    const mine = all.filter((r) => r.group === "Power transformers");
    expect(await list("Power transformers")).toHaveLength(Math.min(60, mine.length));
    expect(rowsAt(screen.getByRole("link", { name: "Open in MO Readiness" }).getAttribute("href")!, MADE).rows).toBe(mine.length);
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

describe("who frees them", () => {
  it.each(["/overview", "/overview?months=1", "/overview?group=Power+transformers"])("each name of the flow has as many orders as it says, and so has the list it opens in MO Readiness: %s", async (at) => {
    const router = open(at);
    const nodes = await waitFor(async () => within(await flow()).getAllByRole("button").filter((b) => b.closest("svg")));
    expect(nodes.length).toBeGreaterThan(12);
    let linked = 0;
    for (const n of nodes) {
      const n0 = figure(/^[\d,]+(?= )|[\d,]+(?= orders?$)/.exec(n.getAttribute("aria-label")!)![0]);
      await userEvent.click(n);
      const list = document.querySelector<HTMLElement>(".nx-over-side")!;
      expect(figure(list.querySelector(".hd-note")!.textContent)).toBe(n0);
      await waitFor(() => expect(list.querySelectorAll("li")).toHaveLength(Math.min(60, n0)));
      const link = within(list).queryByRole("link", { name: "Open in MO Readiness" });
      if (link) {
        expect({ href: link.getAttribute("href"), n: rowsAt(link.getAttribute("href")!, MADE).rows }).toEqual({ href: link.getAttribute("href"), n: n0 });
        linked++;
      }
      await userEvent.click(within(list).getByRole("button", { name: "Close" }));
      expect(router.state.location.search).not.toContain("open=");
    }
    expect(linked).toBeGreaterThan(7);
  });
  it("ticked answers free the orders that wait for nothing else, and the address keeps them", async () => {
    const router = open("/overview");
    const { rows } = plant.list(6, 7);
    await userEvent.click(await screen.findByRole("button", { name: "Tick the best three" }));
    const keys = new URLSearchParams(router.state.location.search).get("if")!.split("\n");
    expect(keys).toHaveLength(3);
    const freed = rows.filter((r) => r.held.length && r.held.every((h) => keys.includes(h.key)));
    expect(within(await answersBox()).getByText(`+${freed.length}`)).toBeTruthy();
    expect(within(await band()).getByText(`${freed.length} more would wait for nothing else`)).toBeTruthy();
    // The next answer says what it adds beside these.
    const next = within(await answersBox()).getAllByRole("listitem")[3]!;
    const adds = figure(next.querySelector(".nx-gain b")!.textContent);
    await userEvent.click(within(next).getByRole("checkbox"));
    expect(within(await answersBox()).getByText(`+${freed.length + adds}`)).toBeTruthy();
    await userEvent.click(within(await answersBox()).getByRole("button", { name: "See them" }));
    expect(await list("Would wait for nothing else")).toHaveLength(Math.min(60, freed.length + adds));
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.click(within(await answersBox()).getByRole("button", { name: "Clear" }));
    expect(router.state.location.search).toBe("");
  });
  it("each answer leads to where it is asked, or to what to buy", async () => {
    open("/overview?months=3");
    const all = within(await answersBox());
    await userEvent.click(all.getByRole("button", { name: /^Show all \d+$/ }));
    const { calls } = plant.buying(3);
    for (const link of all.getAllByRole("link")) {
      const at = new URL(link.getAttribute("href")!, "http://nexus").searchParams;
      if (link.getAttribute("href")!.startsWith("/procurement") && at.get("open")) expect(calls.map((c) => c.key)).toContain(at.get("open"));
      else if (link.getAttribute("href")!.startsWith("/materials")) expect(plant.buying(3).actions.some((r) => r.action === "purchase" && `${r.code}|${r.uom}` === at.get("open"))).toBe(false);
      else expect([at.get("action"), plant.buying(3).actions.some((r) => r.action === "purchase" && r.code === at.get("q"))]).toEqual(["purchase", true]);
    }
  });
  it("the list takes the keyboard when it was opened, names its orders, and Escape closes it", async () => {
    open("/overview");
    const late = await node(/^\d+ Late Material/);
    late.focus();
    await userEvent.keyboard("{Enter}");
    expect(document.activeElement!.textContent).toBe("Late Material");
    const first = (await list("Late Material"))[0]!;
    const row = plant.list(6, 7).rows.find((r) => r.status === "late")!;
    expect(first.textContent).toContain(row.ref);
    expect(within(first).getByRole("link").getAttribute("href")).toBe(`/orders?${new URLSearchParams({ view: "all", months: "6", open: row.ref })}`);
    await userEvent.keyboard("{Escape}");
    expect(await answersBox()).toBeTruthy(); // that the keyboard comes back to the name: e2e/overview.spec.ts
  });
  it("stands as a table too, with the same sums", async () => {
    open("/overview");
    await userEvent.click(within(await flow()).getByRole("button", { name: "Show as a table" }));
    const [head, last, starts] = within(await flow()).getAllByRole("rowgroup");
    expect(head!.textContent).toMatch(/^Whose answer they wait for.*FilesNo linesAll$/);
    expect(starts!.textContent).toMatch(/^When they startStart has come/);
    /** The sums of its columns, from the end. */
    const sum = (part: HTMLElement, column: number) => [...part.querySelectorAll("tr")].reduce((n, r) => n + figure([...r.querySelectorAll("td")].at(column)?.textContent ?? "0"), 0);
    const all = plant.list(6, 7).rows;
    for (const part of [last!, starts!]) {
      expect(sum(part, -1)).toBe(all.length);
      expect(sum(part, 0)).toBe(all.filter((r) => r.status === "ready").length);
    }
    expect(within(await flow()).queryByText(/ribbon/)).toBeNull();
    // With the first tick stands what it frees, of each line.
    await userEvent.click(screen.getByRole("button", { name: "Tick the best three" }));
    const [now, ...parts] = within(await flow()).getAllByRole("rowgroup");
    expect(now!.textContent).toMatch(/Would be freeAll$/);
    const freed = figure((await band()).querySelector(".nx-more-ready")!.textContent!.match(/^[\d,]+/)![0]);
    for (const part of parts) expect(sum(part, -2)).toBe(freed);
  });
  it("shows sixty orders, then the next ones", async () => {
    open("/overview?open=state:confirm");
    const n = plant.list(6, 7).unconfirmed;
    const title = "Data Issue: no date";
    expect(await list(title)).toHaveLength(60);
    await userEvent.click(screen.getByRole("button", { name: `Show ${n - 60} more` }));
    await waitFor(async () => expect(await list(title)).toHaveLength(n));
  });
});

describe("week by week", () => {
  const stock = new Stockroom(plant);
  const weeks = weeksIn(stock, 6, 0, 7);
  const panel = async () => document.querySelector<HTMLElement>(".nx-week-of")!;
  it("says of each week what the lists say, and opens its orders", async () => {
    const router = open("/overview?view=weeks");
    const line = await screen.findByRole("slider", { name: "Week" });
    const { rows } = plant.list(6, 7);
    line.focus();
    await userEvent.keyboard("{Home}");
    expect(router.state.location.search).toBe("?view=weeks&week=before");
    for (const [i, w] of weeks.weeks.entries()) {
      const mine = rows.filter((r) => r.start && r.start <= w.last && (!w.first || r.start >= w.first));
      await waitFor(() => expect(line.getAttribute("aria-valuenow")).toBe(String(i)));
      expect(figure(/\. (\d+) orders? start/.exec(line.getAttribute("aria-valuetext")!)![1]!)).toBe(mine.length);
      const heads = async () => [...(await panel()).querySelectorAll("h3 b")].map((b) => b.textContent);
      const lack = mine.filter((r) => ["data", "short", "late"].includes(r.status)).length;
      await waitFor(async () => expect(await heads()).toEqual([String(lack), expect.any(String), String(weeks.deliveries[i]), i ? String(weeks.below[i]) : "—"]));
      if (i === 3) {
        await userEvent.click(screen.getByRole("button", { name: `See all ${mine.length} that start` }));
        expect(await list("Start 1–7 Jan")).toHaveLength(mine.length);
        await userEvent.click(screen.getByRole("button", { name: "Close" }));
        line.focus();
      }
      if (i < weeks.weeks.length - 1) await userEvent.keyboard("{ArrowRight}");
    }
  });
  it("counts the late lines as Procurement does", () => {
    expect(weeks.late).toBeGreaterThan(0);
    expect(weeks.late).toBe(plant.buying(12).calls.reduce((sum, c) => sum + c.dates, 0));
  });
  it("opens with the week of the files, and a material leads to its months", async () => {
    open("/overview?view=weeks");
    expect((await screen.findByRole("slider", { name: "Week" })).getAttribute("aria-valuetext")).toMatch(/^15–21 Dec\. /);
    await waitFor(async () => expect((await panel()).querySelectorAll(".nx-week-block")).toHaveLength(4));
    const under = [...(await panel()).querySelectorAll<HTMLElement>(".nx-week-block")].at(-1)!;
    const code = within(under).getAllByRole("link")[0]!;
    expect(code.getAttribute("href")).toContain(`/plan?months=6&open=${code.textContent}`);
  });
  it("stands as a table, week by week", async () => {
    open("/overview?view=weeks");
    await screen.findByRole("slider", { name: "Week" });
    await userEvent.click(screen.getByRole("button", { name: "Show as a table" }));
    const lines = within(screen.getByRole("group", { name: "Week" })).getAllByRole("row").slice(1);
    expect(lines).toHaveLength(weeks.weeks.length);
    expect(lines.map((r) => r.querySelectorAll("td")[4]!.textContent)).toEqual(weeks.below.map((n) => (n === null ? "—" : String(n))));
  });
  it("says of older orders only those that no day of these months helps", async () => {
    const b = boardOf(plant, 6, 0, 7);
    const old = b.orders.n.flatMap((_, i) => (b.orders.week[i] === 0 && b.states[b.orders.state[i]!] !== "none" ? [i] : []));
    const orders = { ...b.orders, ready: b.orders.ready.map((r, i) => (i === old[0] ? -1 : old.includes(i) ? 3 : r)) };
    serve([], { "/api/overview/board?": { ...b, orders } });
    open("/overview?view=weeks");
    expect(await screen.findByText(/^1 of the others was due before 15 Dec 2026\./)).toBeTruthy();
  });
  it("never shows the orders of one week under the name of another", async () => {
    serve([], { "/api/overview/orders?": null });
    open("/overview?view=weeks");
    await screen.findByRole("slider", { name: "Week" });
    await waitFor(async () => expect(within(await panel()).getByText("The orders could not be read")).toBeTruthy());
  });
  it("goes into a month by day: its orders are those of the list on each day, and the lines go on from before it", async () => {
    const router = open("/overview?view=weeks&week=2027-02-08");
    const line = await screen.findByRole("slider", { name: "Week" });
    line.focus();
    await userEvent.keyboard("+");
    const days = await screen.findByRole("slider", { name: "Day" });
    // The week that was gone into is looked at by its first day.
    expect(router.state.location.search).toBe("?view=weeks&week=2027-02-08&near=2027-02.1.day");
    expect(await screen.findByRole("heading", { name: "8 Feb" })).toBeTruthy();
    expect(document.activeElement).toBe(days);
    await userEvent.click(screen.getAllByRole("button", { name: "Show as a table" })[0]!);
    const rows = within(await screen.findByRole("group", { name: "Day" })).getAllByRole("row").slice(1).map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));
    const list = plant.list(6, 7).rows;
    const near = weeksIn(stock, 6, 0, 7, "2027-02", plant);
    expect(rows).toHaveLength(28);
    rows.forEach(([name, starts, due, able, deliveries, below], i) => {
      const day = `2027-02-${String(i + 1).padStart(2, "0")}`;
      const counts = list.filter((r) => r.status !== "none" && r.start && r.start <= day);
      expect([name, starts, due], day).toEqual([`${i + 1} Feb`, String(list.filter((r) => r.start === day).length), String(counts.length)]);
      expect(able, day).toBe(String(counts.filter((r) => r.ready && r.ready <= day).length));
      expect([deliveries, below], day).toEqual([near.deliveries[i + 1], near.below[i + 1]].map(String));
    });
    // The last day of a month says of the lines and of what is below zero what the last week of it says.
    const whole = weeksIn(stock, 6, 0, 7);
    expect(rows.at(-1)![5]).toBe(String(whole.below[whole.weeks.findIndex((w) => w.last === "2027-02-28")]));
    await userEvent.click(screen.getByRole("button", { name: "All 6 months" }));
    await waitFor(() => expect(router.state.location.search).toBe("?view=weeks&week=2027-02-08"));
    expect(await screen.findByRole("heading", { name: "8–14 Feb" })).toBeTruthy();
  });
  it("shows the month beside it from its beginning, and asks the server for the day that is looked at", async () => {
    const router = open("/overview?view=weeks&near=2027-02.1.day&week=2027-02-08");
    await screen.findByRole("slider", { name: "Day" });
    await userEvent.click(screen.getByRole("button", { name: "The time after" }));
    expect(await screen.findByRole("heading", { name: "1 Mar" })).toBeTruthy();
    expect(router.state.location.search).toBe("?view=weeks&near=2027-03.1.day");
    await userEvent.click(screen.getByRole("button", { name: "Later" }));
    await waitFor(() => expect(asked.some(({ url }) => /\/week\?.*at=2&near=2027-03/.test(url))).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Back out" }));
    expect(await screen.findByRole("heading", { name: "1–7 Mar" })).toBeTruthy();
  });
  it("asks for a day, and not for a week, as long as the days are still in sight on the way out", async () => {
    let come = () => {};
    const late = new Promise<void>((go) => { come = go; });
    const answer = pretend();
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      asked.push({ url, body: undefined });
      if (/\/weeks\?/.test(url) && !url.includes("near=")) await late;
      return answer(url, init);
    });
    open("/overview?view=weeks&near=2027-02.1.day&week=2027-02-26");
    await screen.findByRole("slider", { name: "Day" });
    await waitFor(() => expect(asked.some(({ url }) => /\/week\?.*at=26&near=2027-02/.test(url))).toBe(true));
    asked.length = 0;
    await userEvent.click(screen.getByRole("button", { name: "Back out" }));
    await new Promise((go) => setTimeout(go, 700));
    expect(screen.getByRole("heading", { name: "26 Feb" })).toBeTruthy();
    expect(asked.filter(({ url }) => /\/week\?/.test(url) && !url.includes("near="))).toEqual([]);
    come();
    expect(await screen.findByRole("slider", { name: "Week" })).toBeTruthy();
  });
  it("lays no weeks of one period beside the orders of another", async () => {
    serve([], { "/api/overview/weeks?": weeksIn(stock, 3, 0, 7) });
    open("/overview?view=weeks");
    await waitFor(() => expect(asked.some(({ url }) => url.startsWith("/api/overview/weeks?"))).toBe(true));
    await new Promise((go) => setTimeout(go, 300));
    expect(screen.queryByRole("slider", { name: "Week" })).toBeNull();
  });
  it("says that the days could not be read, and the way out stays", async () => {
    serve([], { "/api/overview/weeks?revision=7&months=6&near=": null });
    open("/overview?view=weeks&near=2027-02.1.day");
    expect(await screen.findByText("The days could not be read")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "All 6 months" }));
    expect(await screen.findByRole("slider", { name: "Week" })).toBeTruthy();
  });
  it("asks for the weeks only when they are looked at", async () => {
    open("/overview");
    await flow();
    expect(asked.some(({ url }) => url.startsWith("/api/overview/week"))).toBe(false);
    await userEvent.click(screen.getByRole("radio", { name: "Week by week" }));
    await screen.findByRole("slider", { name: "Week" });
    expect(asked.some(({ url }) => url.startsWith("/api/overview/weeks"))).toBe(true);
  });
});

describe("what the page says", () => {
  it("names the months, those of the materials too where they are others (p17)", async () => {
    open("/overview");
    expect(await screen.findByText("December 2026 to May 2027, with every open order from before")).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "December" }));
    expect(await screen.findByText("Orders: December 2026, with every open order from before. Materials and suppliers: December 2026 to February 2027.")).toBeTruthy();
  });
  it("has the six figures of page 17, and says of each what it counts", async () => {
    open("/overview");
    await flow();
    const said = (await cards()).map((c) => [...c.querySelectorAll("title")].reduce((says, t) => says.replace(t.textContent, ""), c.textContent!).replace(/\d[\d,]*/g, "#"));
    expect(said).toEqual([
      "Ready Now# Ready Now of # orders# more than in the plan of # Dec #The last # plans", "Uncovered Shortage# Uncovered Shortageorders need more than stock and open deliveries cover",
      "Purchase required# Purchase requiredmaterials need more than stock and open deliveries cover", "Late delivery# Late deliverymaterials are past their delivery day, orders need # of them, and of # it is not known",
      "Expedite delivery# Expedite deliverymaterials come after a Start", "QC hold review# QC hold reviewmaterials have stock on hold that may help",
    ]);
  });
  it("never says that a material to buy has no delivery: many have one that is not enough", async () => {
    const { rows } = (await (await fetch("/api/materials?months=6")).json()) as Materials;
    const buy = new Set(plant.buying(6).actions.filter((a) => a.action === "purchase").map(keyOf));
    expect(rows.filter((m) => buy.has(keyOf(m)) && m.incoming.some(Boolean)).length).toBeGreaterThan(0);
    open("/overview");
    await flow();
    expect((await cards())[2]!.textContent).toMatch(/need more than stock and open deliveries cover/);
    const { now, decide } = ORDERS_STORY;
    const said = [...Object.values(OF_MATERIALS).flatMap(Object.values<string>), OF_SHORT(true), OF_SHORT(false), now.title.short("2", 2), now.why.short, decide.short.why];
    for (const words of said) expect(words).not.toMatch(/no open delivery|not ordered|nobody has ordered|nor ordered/);
  });
  it("has no trend where only one plan is kept, nor for a range that begins later", async () => {
    serve([], { "/api/overview/board?": { ...boardOf(plant, 6, 0, 7), plans: [{ cutoff: "2026-12-20", ready: { "": 1 } }] } });
    open("/overview");
    await flow();
    expect(screen.queryByText(/^The last \d+ plans$/)).toBeNull();
    expect(within(await band()).getByText("stock covers all they need")).toBeTruthy();
    cleanup();
    serve();
    open("/overview?from=2027-01&months=3");
    await flow();
    expect(screen.queryByText(/^The last \d+ plans$/)).toBeNull();
  });
  it("holds Ready Now against an older plan as soon as that is judged with the materials that are excluded now", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { plans, ...of } = boardOf(plant, 6, 0, 7);
      serve([], { "/api/overview/board?": { ...of, plans: plans.slice(-1), pending: true } });
      open("/overview");
      await flow();
      expect(within(await band()).getByText("stock covers all they need")).toBeTruthy();
      // Nexus is away for a moment: what is drawn stays.
      serve([], { "/api/overview/board?": null });
      await act(() => vi.advanceTimersByTimeAsync(31_000));
      expect(asked.filter((a) => a.url.startsWith("/api/overview/board?")).length).toBeGreaterThan(1);
      expect(screen.queryByText("The orders could not be read")).toBeNull();
      expect(await flow()).toBeTruthy();
      serve();
      await act(() => vi.advanceTimersByTimeAsync(31_000));
      expect(await screen.findByText(/ than in the plan of /)).toBeTruthy();
      // Then it is known, and nobody asks any more.
      asked.length = 0;
      await act(() => vi.advanceTimersByTimeAsync(65_000));
      expect(asked.filter((a) => a.url.startsWith("/api/overview/board?"))).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("on a phone the bars of page 12 stand in place of the flow, with the words of C24 inside Data Issue", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: /max-width: (900|640)px/.test(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    open("/overview?group=Power+transformers");
    const chart = await box(/^Readiness of/);
    const bars = within(chart).getAllByRole("listitem");
    expect(bars.map((li) => li.querySelector(".nx-over-bar span")!.textContent)).toEqual(["Data Issue", "Uncovered Shortage", "Late Material", "Covered by Incoming", "Ready Now", "No material lines"]);
    for (const link of within(chart).getAllByRole("link")) expect(rowsAt(link.getAttribute("href")!, MADE).rows).toBe(figure(link.querySelector("b")?.textContent ?? link.textContent));
    expect(within(bars[0]!).getByRole("link", { name: new RegExp(UNCONFIRMED) }).getAttribute("href")).toBe("/orders?months=6&group=Power+transformers&view=data&unconfirmed=1");
    await answersBox();
    expect(screen.queryByRole("region", { name: /for one answer/ })).toBeNull();
  });
  it("draws no orders of other months when those of the new ones cannot be read", async () => {
    open("/overview");
    await flow();
    serve([], { "/api/overview/board?": null });
    await userEvent.click(screen.getByRole("radio", { name: "3 months" }));
    expect(await screen.findByText("The orders could not be read")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /for one answer/ })).toBeNull();
    serve();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    await flow();
  });
  it("is dimmed only while it shows another period, never while it says what could not be read", async () => {
    const dimmed = () => document.querySelector(".nx-over")?.hasAttribute("data-old");
    serve([], { "/api/overview/board?": null });
    open("/overview");
    expect(await screen.findByText("The orders could not be read")).toBeTruthy();
    expect(dimmed()).toBe(false);
    serve();
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    await flow();
    serve(["slow"]);
    await userEvent.click(screen.getByRole("radio", { name: "3 months" }));
    await waitFor(() => expect(dimmed()).toBe(true));
  });
  it("a product group changes what counts orders, and no material or supplier", async () => {
    const router = open("/overview");
    await flow();
    const rest = async () => [...(await cards()).slice(2), screen.getByRole("table", { name: "Overdue suppliers" }), screen.getByRole("table", { name: "Critical materials" })].map((e) => e.outerHTML.replace(" (whole plant)", ""));
    const before = await rest();
    await choose(screen.getByRole("combobox", { name: "Product group" }), "Power transformers");
    expect(router.state.location.search).toBe("?group=Power+transformers");
    const mine = plant.list(6, 7).rows.filter((r) => r.group === "Power transformers");
    const [ready, short] = await cards();
    expect([figure(ready!.querySelector("strong")!.textContent), figure(short!.querySelector("strong")!.textContent)]).toEqual(["ready", "short"].map((s) => mine.filter((r) => r.status === s).length));
    expect(within(ready!).getByText(`of ${mine.length} orders`)).toBeTruthy();
    expect(await rest()).toEqual(before);
    expect(screen.getAllByText(/whole plant/).length).toBeGreaterThan(4);
    expect(asked.filter(({ url }) => url.startsWith("/api/overview"))).toHaveLength(2);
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
    serve([], { "/api/overview?": {
      ...answers.overview,
      critical: { count: 2, rows: [
        { n: 1, code: "ONE", uom: "KG", name: "Wire", orders: 2, first: "2026-12-05", actions: [{ kind: "purchase", qty: 6 }, { kind: "late", qty: 0 }] },
        { n: 2, code: "TWO", uom: "KG", name: "Wire", orders: 1, first: "2026-12-06", actions: [{ kind: "verify", qty: null }] },
      ] },
    } });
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
  it("writes the orders of the page to Excel, of its group alone, and has no button before that is there", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:", revokeObjectURL: () => undefined }));
    for (const [at, body] of [["/overview", { months: 6 }], ["/overview?group=Power+transformers&months=3", { months: 3, group: "Power transformers" }], ["/overview?group=-", { months: 6, group: "" }]] as const) {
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
  });
  it("shows no link to a page that is not released, and every figure all the same", async () => {
    vi.stubEnv("VITE_ON", "overview");
    open("/overview");
    expect((await cards()).flatMap((c) => within(c).queryAllByRole("link"))).toEqual([]);
    await flow();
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
    expect(document.querySelector(".nx-plan")!.textContent).toBe("20 Dec 2026 · 9 days old Upload Odoo files · plan 7");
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
  });
  it("shows several product groups together, in the figures, the drawing and the file", async () => {
    const router = open("/overview");
    await cards();
    const pick = screen.getByRole<HTMLButtonElement>("combobox", { name: "Product group" });
    const sum = async () => figure(/of ([\d,]+) orders?/.exec((await cards())[0]!.textContent!)![1]!);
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
    expect((screen.getByRole("combobox", { name: "Product group" }) as HTMLButtonElement).value).toBe("Nobody");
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
