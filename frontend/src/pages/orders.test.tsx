/** MO Readiness (T060): the list against the real answers of the server (made/answers.ts), and what is done on it against the made-up plant. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import { holds, type OrderRow, type State } from "../api/orders";
import { App } from "../App";
import { answers } from "../made/answers";
import { CUTOFF, Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { NO_DAY, STATE, VIEWS } from "../words/orders";
import { partsOf } from "../several";
import { choose } from "../test-choose";

const REAL = answers.orders.rows as OrderRow[];
const asked: { url: string; body?: string }[] = [];
const serve = (answer: typeof fetch) => vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (asked.push({ url, body: init?.body as string }), answer(url, init))));
const made = (...scenes: Scene[]) => serve(pretend(...scenes));
/** The orders the server really answers, on the day of its files. */
const real = () => {
  const other = pretend();
  serve(async (url, init) => {
    const { pathname, searchParams } = new URL(String(url), "http://here");
    if (pathname === "/api/start") return new Response("Not found", { status: 404 }); // the plans are changed below
    if (pathname === "/api/orders") return Response.json(searchParams.get("material") ? { ...answers.orders, notSearched: 2, rows: [] } : answers.orders);
    const r = await other(url, init);
    if (pathname !== "/api/data") return r;
    const data = await r.json();
    return Response.json({ ...data, today: "2026-12-03", published: data.published.map((b: object) => ({ ...b, cutoff: "2026-12-01" })) });
  });
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "orders");
  forget();
  localStorage.clear();
  asked.length = 0;
  made();
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const table = () => screen.findByRole("table", { name: /MO Readiness/ });
const lines = () => screen.getAllByRole("row").slice(1);
const line = (ref: string) => lines().find((r) => r.textContent!.includes(ref))!;
const refs = () => lines().map((r) => [...r.querySelectorAll("strong, small")].map((e) => e.textContent!).find((t) => t.startsWith("P/"))!);
/** The count at the foot of the table: the list draws only the rows in sight. */
const foot = () => Number(/([\d,]+) orders?$/.exec(document.querySelector(".hd-table-foot")?.textContent?.replace(/100%$/, "") ?? "")?.[1]?.replace(",", "") ?? (screen.queryByText(/^No order/) ? 0 : NaN));
const count = (view: string) => Number(screen.getByRole("tab", { name: new RegExp(`^${view}`) }).textContent!.slice(view.length).replace(",", ""));
const plant = new Plant().list(6, 7).rows;

describe("the list, of the real answers", () => {
  beforeEach(real);
  it.each(VIEWS.map((v) => [v.label, v.id] as const))("%s has as many rows as its number, and they stand by start, then by number", async (label, id) => {
    open(to.orders({ view: id }));
    await table();
    const want = REAL.filter((r) => id === "all" || r.status === id);
    expect(count(label)).toBe(want.length);
    expect(refs()).toEqual(want.map((r) => r.ref)); // the server says them in this order (T053)
    const starts = want.map((r) => r.start ?? "9999");
    expect(starts).toEqual([...starts].sort());
  });
  it("has views that add up to All, and names no step", async () => {
    open("/orders");
    await table();
    expect(VIEWS.slice(1).reduce((sum, v) => sum + count(v.label), 0)).toBe(count("All"));
    expect(screen.getAllByRole("tab").map((t) => t.textContent!.replace(/\d+$/, ""))).toEqual(["All", "Data Issue", "Uncovered Shortage", "Late Material", "Covered by Incoming", "Ready Now", "No material lines"]);
    await userEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(document.body.innerHTML).not.toMatch(/\bsteps?\b/i);
  });
  it("says of each row what holds it, how many more, and why it has no day", async () => {
    open("/orders");
    await table();
    for (const r of REAL) {
      const text = line(r.ref).textContent!;
      expect(text).toContain(STATE[r.status].label);
      if (r.held.length > 1) expect(text).toContain(`+${r.held.length - 1} more`);
      if (r.held[0]?.material) expect(text).toContain(r.held[0].material);
      if (r.why) expect(text).toContain(`— ${NO_DAY(r.why)}`);
      expect(!!r.ready, `${r.ref}: a day, or why not`).toBe(!r.why);
      expect(text).not.toMatch(/undefined|null|NaN/);
    }
  });
  it("shows an order without a SEC item by its number", async () => {
    open("/orders");
    await table();
    const none = REAL.find((r) => !r.sec)!;
    expect(line(none.ref).querySelector("strong")!.textContent).toBe(none.ref);
    expect(line(none.ref).textContent).toContain("No SEC item");
  });
  it("shows only those that wait for a date, under All and Data Issue alone", async () => {
    open("/orders?view=data");
    await table();
    const button = screen.getByRole("button", { name: /^Delivery date unconfirmed/ });
    expect(button.textContent).toBe(`Delivery date unconfirmed ${answers.orders.unconfirmed}`);
    expect(button.title).toContain("Overdue Incoming — Delivery Date Unconfirmed");
    await userEvent.click(button);
    expect(refs()).toEqual(REAL.filter((r) => r.unconfirmed).map((r) => r.ref));
    expect(count("Data Issue")).toBe(answers.orders.unconfirmed);
    expect(VIEWS.slice(1).reduce((sum, v) => sum + count(v.label), 0)).toBe(count("All"));
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("tab", { name: /^Ready Now/ }));
    expect(screen.queryByRole("button", { name: /^Delivery date unconfirmed/ })).toBeNull();
  });
  it("says how many orders could not be searched by component", async () => {
    open("/orders?q=ANY-CODE");
    expect((await screen.findAllByText(/2 orders have no Start, so their components were not searched\./)).length).toBeGreaterThan(0);
    expect(screen.getByText("No order fits")).toBeTruthy();
  });
});

describe("a link from another page opens exactly its rows", () => {
  const overview = new Plant().overview(6, 7, 99);
  const buying = new Plant().buying(6);
  const links: [string, string, number][] = [
    ["every order", to.orders({ months: 6 }), overview.orders.all],
    ["Ready Now", to.orders({ view: "ready", months: 6 }), overview.orders.ready],
    ["Uncovered Shortage", to.orders({ view: "short", months: 6 }), overview.orders.short],
    ["waiting for a date", to.orders({ view: "data", unconfirmed: true, months: 6 }), overview.orders.unconfirmed],
    ...overview.readiness.map((r): [string, string, number] => [`${r.state} of ${r.group || "no group"}`, to.orders({ view: r.state, group: r.group || "-", months: 6 }), r.orders]),
    ...overview.suppliers.rows.map((s): [string, string, number] => [`beside ${s.key} on Overview`, to.orders({ held: s.key, kind: "confirm", months: 6 }), s.ordersForLate]),
    ...buying.calls.flatMap((c): [string, string, number][] => [
      [`beside ${c.key} in Procurement`, to.orders({ held: c.key, months: 6 }), c.orders],
      [`freed by ${c.key}`, to.orders({ held: c.key, alone: true, months: 6 }), c.frees],
    ]),
  ];
  it.each(links)("%s", async (_, at, n) => {
    open(at);
    await waitFor(() => expect(foot()).toBe(n));
  });
  it("one month, as Overview has it, and nothing falls back to six", async () => {
    open(to.orders({ months: 1 }));
    await waitFor(() => expect(foot()).toBe(new Plant().list(1, 7).rows.length));
    expect(screen.getByRole<HTMLButtonElement>("combobox", { name: "Period" }).textContent).toBe("1 month");
    expect(asked.some((a) => /\/api\/orders\?.*months=1$/.test(a.url))).toBe(true);
  });
  it("the orders that ask for one component", async () => {
    const code = "BL-0010";
    const n = new Plant().list(6, 7, code).rows.length;
    expect(n).toBeGreaterThan(0);
    open(to.orders({ material: code }));
    await waitFor(() => expect(foot()).toBe(n));
    await userEvent.click(screen.getByRole("button", { name: `With ${code}: take this filter off, and show orders without it too` }));
    await waitFor(() => expect(foot()).toBe(plant.length));
  });
  it("one order, whose panel is open", async () => {
    open(to.order(plant[5]!.ref));
    expect(await within(await screen.findByRole("complementary")).findByText(plant[5]!.ref)).toBeTruthy();
  });
  it("says so when the order is not there", async () => {
    open(to.order("P/MO/1"));
    expect(await screen.findByText(/not among the open orders that start within twelve months/)).toBeTruthy();
  });
});

describe("the search and the filters", () => {
  const some = plant.find((r) => r.sec && r.held[0]?.material)!;
  it.each([["a number", some.ref, (r: OrderRow) => r.ref === some.ref], ["a sales line", some.soLine.toLowerCase(), (r: OrderRow) => r.soLine === some.soLine], ["a SEC item", some.sec, (r: OrderRow) => r.sec === some.sec], ["a product", "1500 transformer", (r: OrderRow) => /Transformer 1500/.test(r.product)]] as const)("finds %s", async (_, text, fits) => {
    open(`/orders?q=${encodeURIComponent(text)}`);
    await waitFor(() => expect(foot()).toBe(plant.filter(fits).length));
  });
  it("finds a component by its whole code, also where stock covers it", async () => {
    const router = open("/orders");
    await table();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search the orders" }), "bl-0010");
    const want = new Plant().list(6, 7, "BL-0010");
    await waitFor(() => expect(foot()).toBe(want.rows.length));
    expect(want.rows.some((r) => !r.held.some((h) => h.material === "BL-0010"))).toBe(true);
    expect(document.querySelector(".hd-table-foot")!.textContent).toContain(`${want.notSearched} orders have no Start`);
    expect(router.state.location.search).toBe("?q=bl-0010");
  });
  it("finds a supplier and a material under what holds it, with how many each holds", async () => {
    const router = open("/orders?view=data");
    await table();
    const pick = async (type: string, label: RegExp) => {
      const off = screen.queryByRole("button", { name: "What holds it: take this filter off" });
      if (off) await userEvent.click(off);
      await userEvent.click(screen.getByRole("combobox", { name: "What holds it" }));
      await userEvent.type(await screen.findByRole("combobox", { name: "Search: What holds it" }), type);
      const option = screen.getByRole("option", { name: label });
      const n = Number(/(\d+)$/.exec(option.textContent!)![1]);
      await userEvent.click(option);
      await waitFor(() => expect(foot()).toBe(n));
      await userEvent.keyboard("{Escape}");
      return n;
    };
    const data = plant.filter((r) => r.status === "data");
    expect(await pick("hexley", /^Hexley Gauges/)).toBe(data.filter((r) => holds(r, "supplier:Hexley Gauges")).length);
    expect(new URLSearchParams(router.state.location.search).get("held")).toBe("supplier:Hexley Gauges");
    expect(await pick("bl-0010", /^BL-0010/)).toBe(data.filter((r) => r.held.some((h) => h.material === "BL-0010")).length);
    expect(await pick("components", /^Order without components/)).toBe(data.filter((r) => r.held.some((h) => h.cause === "no_components")).length);
  });
  it("counts what holds an order as it filters, also while only those with one thing are shown", async () => {
    open("/orders?alone=1");
    await table();
    await userEvent.click(screen.getByRole("combobox", { name: "What holds it" }));
    const many = screen.getAllByRole("option").slice(1, 40).map((o) => [o.dataset.value!, Number(o.querySelector("b")!.textContent)] as const);
    await userEvent.keyboard("{Escape}");
    const kinds = ["supplier:", "material:", "cause:"].flatMap((kind) => many.filter(([value]) => value.startsWith(kind)).slice(0, 3));
    expect(kinds.length).toBeGreaterThan(4);
    for (const [value, n] of kinds) {
      await choose(screen.getByRole("combobox", { name: "What holds it" }), value);
      await waitFor(() => expect([value, foot()]).toEqual([value, n]));
    }
  });
  it("takes several of one filter: any of them, and what the other filters leave of those", async () => {
    const router = open("/orders?held=supplier%3AHexley+Gauges&kind=confirm");
    await table();
    const of = (name: string) => screen.getByRole<HTMLButtonElement>("combobox", { name });
    // A link names the kind apart. With a second one each keeps its own.
    await userEvent.click(of("What holds it"));
    await userEvent.click(screen.getAllByRole("option").find((o) => o.dataset.value!.startsWith("material:"))!);
    const [first = "", second = ""] = partsOf(new URLSearchParams(router.state.location.search).get("held")!).sort();
    expect([first, new URLSearchParams(router.state.location.search).get("kind")]).toEqual(["confirm supplier:Hexley Gauges", null]);
    const [code, uom] = second.slice(9).split("|");
    const either = plant.filter((r) => holds(r, "supplier:Hexley Gauges", "confirm") || r.held.some((h) => h.material === code && h.uom === uom));
    await waitFor(() => expect(foot()).toBe(either.length));
    expect(of("What holds it").textContent).toBe("2 things");
    await userEvent.keyboard("{Escape}");
    const months = [...new Set(either.flatMap((r) => (r.start ? [r.start.slice(0, 7)] : [])))].sort().slice(0, 2);
    expect(months).toHaveLength(2);
    await choose(of("Start"), ...months);
    await waitFor(() => expect(foot()).toBe(either.filter((r) => months.includes(r.start?.slice(0, 7) ?? "")).length));
    await choose(of("Start"));
    await waitFor(() => expect(foot()).toBe(either.length));
  });
  it("says beside each choice how many orders it leaves, with all else that is chosen", async () => {
    open("/orders?view=ready&start=come");
    await table();
    for (const name of ["Start", "State in Odoo", "Product group"]) {
      if (name === "State in Odoo") await userEvent.click(screen.getByRole("button", { name: "Filters" }));
      const box = screen.getByRole("combobox", { name });
      await userEvent.click(box);
      const many = screen.getAllByRole("option").flatMap((o) => (o.dataset.value ? [[o.dataset.value, Number(o.querySelector("b")!.textContent)] as const] : []));
      await userEvent.keyboard("{Escape}");
      expect(many.length).toBeGreaterThan(0);
      for (const [value, n] of many) {
        await choose(screen.getByRole("combobox", { name }), value);
        await waitFor(() => expect([name, value, foot()]).toEqual([name, value, n]));
      }
      // The one that leaves most stays, so that the next filter counts under it.
      await choose(screen.getByRole("combobox", { name }), many.toSorted((a, b) => b[1] - a[1])[0]![0]);
    }
  });
  it("narrows by the month of the start, by how long ago it was, by group and by the state in Odoo", async () => {
    open("/orders");
    await table();
    const start = screen.getByRole("combobox", { name: "Start" });
    for (const [value, fits] of [
      ["2027-01", (r: OrderRow) => r.start?.startsWith("2027-01")],
      ["old", (r: OrderRow) => r.old],
      ["recent", (r: OrderRow) => !!r.passed && !r.old],
      ["come", (r: OrderRow) => !!r.start && r.start <= CUTOFF],
      ["soon", (r: OrderRow) => !!r.start && r.start <= "2027-01-19"],
      ["later", (r: OrderRow) => !!r.start && r.start > "2027-01-19"],
      ["none", (r: OrderRow) => !r.start],
      ["", () => true],
    ] as const) {
      await choose(start, value);
      await waitFor(() => expect([value, foot()]).toEqual([value, plant.filter(fits).length]));
    }
    await userEvent.click(screen.getByRole("button", { name: "Filters" }));
    await choose(screen.getByRole("combobox", { name: "State in Odoo" }), "In Progress");
    const group = plant.find((r) => r.group && r.state === "In Progress")!.group;
    await choose(screen.getByRole("combobox", { name: "Product group" }), group);
    await waitFor(() => expect(foot()).toBe(plant.filter((r) => r.group === group && r.state === "In Progress").length));
    expect(screen.getByRole("button", { name: "Filters2" })).toBeTruthy();
    // Every number follows the filters.
    expect(VIEWS.slice(1).reduce((sum, v) => sum + count(v.label), 0)).toBe(count("All"));
  });
  it("offers the way back when nothing fits", async () => {
    const router = open("/orders?view=late&group=Nobody&q=xyz");
    await userEvent.click(await screen.findByRole("button", { name: "Take the filters off" }));
    await waitFor(() => expect(foot()).toBe(plant.filter((r) => r.status === "late").length));
    expect(router.state.location.search).toBe("?view=late");
  });
});

describe("why an order did not start", () => {
  // A long list draws the rows that fit; jsdom has no heights, so here is one that fits these.
  beforeEach(() => {
    const height = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(4000);
    return () => height.mockRestore();
  });
  const ready = plant.filter((r) => r.status === "ready" && r.passed && (!r.note || r.note.choice === "back"));
  it("asks “Still needed?” after 30 days, and the others “Say why”", async () => {
    open("/orders?view=ready");
    await table();
    expect([ready.some((r) => r.old), ready.some((r) => !r.old)]).toEqual([true, true]);
    for (const r of ready.slice(0, 15)) expect(within(line(r.ref)).getByRole("button", { name: `${r.old ? "Still needed?" : "Say why"}: ${r.ref}` })).toBeTruthy();
    const said = plant.find((r) => r.status === "ready" && r.note?.choice === "waits")!;
    expect(line(said.ref).textContent).toContain("Waits for a part or a machineThe tank is still being painted");
    const later = plant.find((r) => r.status === "ready" && !r.passed)!;
    expect([later.held, later.note]).toEqual([[], null]);
  });
  it("writes one", async () => {
    open("/orders?view=ready");
    await table();
    const { ref } = ready[0]!;
    await userEvent.click(within(line(ref)).getByRole("button", { name: new RegExp(`^(Say why|Still needed\\?): ${ref}$`) }));
    const dialog = await screen.findByRole("dialog", { name: `Why did ${ref} not start?` });
    await userEvent.click(within(dialog).getByRole("button", { name: `Write it for ${ref}` }));
    expect(within(dialog).getByText("Choose one of them.")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("radio", { name: "Another reason" }));
    await userEvent.click(within(dialog).getByRole("button", { name: `Write it for ${ref}` }));
    expect(within(dialog).getByText("Write the reason in your own words.")).toBeTruthy();
    expect(asked.filter((a) => a.url.includes("/notes/"))).toEqual([]);
    await userEvent.type(within(dialog).getByRole("textbox"), "The hall is closed");
    await userEvent.click(within(dialog).getByRole("button", { name: `Write it for ${ref}` }));
    await waitFor(() => expect(line(ref).textContent).toContain("Another reasonThe hall is closed"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("says “12 orders” before it writes to 12", async () => {
    open("/orders?view=ready");
    await table();
    const twelve = refs().slice(0, 12);
    for (const ref of twelve) await userEvent.click(within(line(ref)).getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Say why 12 orders did not start" }));
    const dialog = await screen.findByRole("dialog", { name: "Why did 12 orders not start?" });
    expect(within(dialog).getByText(/^2 of them already have a reason/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("radio", { name: "Postponed" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Write it for 12 orders" }));
    expect(await screen.findByText("The reason of 12 orders is written.")).toBeTruthy();
    await waitFor(() => expect(twelve.every((ref) => line(ref).textContent!.includes("Postponed"))).toBe(true));
    const sent = JSON.parse(asked.find((a) => a.url === "/api/notes/reasons")!.body!) as { orders: { ref: string; version: number }[]; choice: string };
    expect(sent.orders.map((o) => o.ref)).toEqual(twelve);
    expect(sent.orders.filter((o) => o.version > 0)).toHaveLength(plant.filter((r) => twelve.includes(r.ref) && r.note).length);
    expect(screen.queryByText("12 chosen")).toBeNull();
  }, 20_000);
  it("says which order somebody else changed, writes nothing, and writes over it only when asked again", async () => {
    made("changed");
    open("/orders?view=ready");
    await table();
    const two = ready.slice(0, 2).map((r) => r.ref);
    for (const ref of two) await userEvent.click(within(line(ref)).getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Say why 2 orders did not start" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("radio", { name: "Postponed" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Write it for 2 orders" }));
    const there = await within(dialog).findByRole("listitem");
    expect(there.textContent).toMatch(new RegExp(`^${two[0]}: Started, Odoo is not up to date, Omar Planner, `));
    expect(within(dialog).getByText(/so nothing was written/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Write it over that, for 2 orders" }));
    expect(await screen.findByText("The reason of 2 orders is written.")).toBeTruthy();
  });
  it("shows whoever only reads the reasons, and no button, also of ticked orders", async () => {
    made("reads");
    open("/orders?view=ready");
    await table();
    expect(screen.queryByRole("button", { name: /^(Say why|Still needed)/ })).toBeNull();
    expect(screen.getByText("Waits for a part or a machine")).toBeTruthy();
    const ticks = (await table()).querySelectorAll<HTMLElement>("tbody input[type=checkbox]");
    await userEvent.click(ticks[0]!);
    expect(screen.getByText("1 chosen")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Compare the two" })).toBeNull();
    await userEvent.click(ticks[1]!);
    expect(screen.getByRole("link", { name: "Compare the two" }).getAttribute("href")).toMatch(/^\/orders\/compare\?.*a=.+&b=.+/);
    expect(screen.queryByRole("button", { name: /^(Say why|Still needed)/ })).toBeNull();
  });
});

describe("the page in every state", () => {
  it.each([
    ["empty", "No order is open"],
    ["failed", "The orders could not be read"],
    ["pending", "Nexus works out what each order waits for"],
    ["never", "What the orders of this plan wait for cannot be worked out"],
    ["noplan", "No plan yet"],
    ["old", "9 days old"],
  ] as const)("%s", async (scene, words) => {
    made(scene);
    open("/orders");
    expect(await screen.findByText(new RegExp(words))).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bsteps?\b/i);
  });
  it("calm: a view that has none says so", async () => {
    made("calm");
    open("/orders?view=short");
    expect(await screen.findByText("No order has an uncovered shortage")).toBeTruthy();
  });
  it("shows no number before it is known", async () => {
    serve((() => new Promise(() => undefined)) as unknown as typeof fetch);
    const answer = pretend();
    serve((url, init) => (String(url).startsWith("/api/orders") ? new Promise(() => undefined) : answer(url, init)));
    open("/orders");
    expect((await screen.findAllByRole("tab")).map((t) => t.textContent)).toEqual(VIEWS.map((v) => v.label));
  });
});

it("every state has its words", () => {
  for (const s of ["data", "short", "late", "covered", "ready", "none"] satisfies State[]) expect(STATE[s].means + STATE[s].none).not.toMatch(/step/i);
});
