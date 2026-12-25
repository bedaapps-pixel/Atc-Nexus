/** The map of an order (T130), on the made-up plant: what is drawn, what a press says, and how one comes there. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import type { OrderMap } from "../api/orders";
import { App } from "../App";
import { Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { drawingOf } from "../order-map";
import { choose } from "../test-choose";

const plant = new Plant();
const rows = plant.list(6, 1).rows;
const mapOf = (ref: string) => plant.map(rows.find((r) => r.ref === ref)!.n, 1)!;
/** One that a delivery and a material to buy hold, with something in stock. */
const HELD = rows.map((r) => mapOf(r.ref)).find((d) => d.todo.some((t) => t.supplier) && d.todo.some((t) => t.kind === "buy") && d.lines.some((l) => !l.holds))!;
const FREE = rows.map((r) => mapOf(r.ref)).find((d) => !d.todo.length && d.lines.length)!;
const FOLDED = rows.map((r) => mapOf(r.ref)).find((d) => drawingOf(d, false).rest)!;

const asked: string[] = [];
let change: ((d: OrderMap) => OrderMap) | undefined;
let status = 200;
const serve = (...scenes: Scene[]) => {
  const made = pretend(...scenes);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    asked.push(url);
    if (/\/map\?/.test(url) && status !== 200) return Response.json({ code: "broke", message: "It did not work." }, { status });
    const r = await made(url, init);
    return /\/map\?/.test(url) && r.ok && change ? Response.json(change(await r.json())) : r;
  });
};
const small = (is: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: is && /max-width/.test(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "orders,materials,procurement,shortages");
  forget();
  localStorage.clear();
  sessionStorage.clear();
  asked.length = 0;
  change = undefined;
  status = 200;
  serve();
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const drawing = () => screen.findByRole("group", { name: /^Order map: .+\. / }, { timeout: 5000 });
const pieces = async () => within(await drawing()).getAllByRole("button");
const side = (name: string | RegExp) => screen.findByRole("region", { name });

describe("the drawing", () => {
  it("has every piece of the order, and lights what holds it", async () => {
    open(to.map(HELD.order.ref, 6));
    const d = drawingOf(HELD, false);
    const drawn = await pieces();
    expect(drawn.length).toBe(d.whos.length + d.things.length + d.orders.length + (d.rest ? 1 : 0));
    expect(drawn.filter((b) => b.dataset.is === "thing" && b.dataset.holds).map((b) => b.querySelector("b")!.textContent)).toEqual(d.things.filter((t) => t.holds).map((t) => t.code));
    expect(drawn.filter((b) => b.dataset.worst).length).toBe(d.worst.size);
    const holding = HELD.lines.filter((l) => l.holds).length;
    expect(screen.getByRole("heading", { name: new RegExp(`^${holding} of ${HELD.lines.length} materials holds? it$`) })).toBeTruthy();
  });
  it("says that nothing holds one that can start", async () => {
    open(to.map(FREE.order.ref, 6));
    expect(await screen.findByRole("heading", { name: "Nothing holds it" })).toBeTruthy();
    expect((await pieces()).filter((b) => b.dataset.holds || b.dataset.worst)).toEqual([]);
  });
  it("opens what is folded, and folds it again", async () => {
    open(to.map(FOLDED.order.ref, 6));
    const d = drawingOf(FOLDED, false);
    const n = (await pieces()).length;
    await userEvent.click((await pieces()).find((b) => b.dataset.is === "rest")!);
    expect((await pieces()).length).toBe(n - 1 + d.rest!.things.length);
    await userEvent.click(screen.getByRole("button", { name: "Put those in stock together" }));
    expect((await pieces()).length).toBe(n);
  });
  it("the table says of each material when its own delivery comes, not the worst of its supplier", async () => {
    const both = plant.list(12, 1).rows.map((r) => plant.map(r.n, 1)!).find((d) => d.gives.some((g) => !g.usable && d.gives.some((h) => h.key === g.key && h.usable && h.row !== g.row && !d.gives.some((x) => x.row === h.row && !x.usable))))!;
    const [bad] = both.gives.filter((g) => !g.usable && both.gives.some((h) => h.key === g.key && h.usable && h.row !== g.row));
    const good = both.gives.find((h) => h.key === bad!.key && h.usable && h.row !== bad!.row)!;
    open(to.map(both.order.ref, 12));
    await userEvent.click(await screen.findByRole("button", { name: "Show as a table" }));
    const code = both.lines.find((l) => l.row === good.row)!.code;
    const row = within(await screen.findByRole("table")).getAllByRole("rowheader").find((h) => h.querySelector("strong")!.textContent === code)!.parentElement!;
    expect(row.textContent).toMatch(/Comes .*, (too late|in time)/);
    expect(row.textContent).not.toMatch(/unconfirmed|days late/);
  });
  it("is the same as a table, with every material", async () => {
    open(to.map(FOLDED.order.ref, 6));
    await drawing();
    await userEvent.click(screen.getByRole("button", { name: "Show as a table" }));
    const table = within(await screen.findByRole("table"));
    expect(new Set(table.getAllByRole("rowheader").map((h) => h.querySelector("strong")!.textContent))).toEqual(new Set(FOLDED.lines.map((l) => l.code)));
  });
});

describe("a press on a piece", () => {
  it("says what to do about it, stands in the address, and Escape lets it go", async () => {
    const router = open(to.map(HELD.order.ref, 6));
    expect(within(await side("What to do")).getAllByRole("listitem").length).toBeGreaterThanOrEqual(HELD.todo.length);
    const t = HELD.todo.find((x) => x.supplier)!;
    await userEvent.click((await pieces()).find((b) => b.dataset.is === "who" && b.textContent!.includes(t.supplier))!);
    const box = await side(t.supplier);
    expect(within(box).getByRole("link", { name: `Open the message to ${t.supplier}` })).toBeTruthy();
    expect(document.activeElement).toBe(within(box).getByRole("heading", { name: t.supplier }));
    expect(new URLSearchParams(router.state.location.search).get("open")).toBe(`who:${t.key}`);
    await userEvent.keyboard("{Escape}");
    await side("What to do");
    expect(new URLSearchParams(router.state.location.search).get("open")).toBeNull();
  });
  it("on a material gives its figures and the way to it", async () => {
    const l = HELD.lines.find((x) => x.holds)!;
    open(`${to.map(HELD.order.ref, 6)}&open=${encodeURIComponent(`material:${l.code}|${l.uom}`)}`);
    const box = await side(l.code);
    expect(within(box).getByText("Needs")).toBeTruthy();
    expect(within(box).getByRole("link", { name: "Open the material" }).getAttribute("href")).toBe(to.material(l, 6));
  });
  it("on what is not there opens nothing", async () => {
    open(`${to.map(HELD.order.ref, 6)}&open=material:NOBODY|PC`);
    expect(await side("What to do")).toBeTruthy();
  });
});

describe("on a phone", () => {
  it("is a tree from the order down, and says under the piece what to do", async () => {
    small(true);
    open(to.map(HELD.order.ref, 6));
    await screen.findByRole("heading", { name: /hold it|holds it/ }, { timeout: 5000 });
    const piece = [...document.querySelectorAll<HTMLElement>(".nx-map-tree .nx-piece")].find((b) => b.dataset.is === "thing" && b.dataset.holds)!;
    await userEvent.click(piece);
    expect(piece.closest("li")!.querySelector(":scope > .nx-map-side")).toBeTruthy();
    expect(document.querySelectorAll(".nx-map-side").length).toBe(1);
  });
});

describe("which order", () => {
  it("without one in the address is the first that something holds", async () => {
    open("/orders/map");
    const first = rows.find((r) => r.held.length)!;
    expect((await drawing()).getAttribute("aria-label")).toContain(first.ref);
    expect(screen.getByRole("combobox", { name: "Order" }).textContent).toContain(first.ref);
  });
  it("is chosen from the list, and the address keeps it", async () => {
    const router = open(to.map(HELD.order.ref, 6));
    await drawing();
    await choose(screen.getByRole("combobox", { name: "Order" }), FREE.order.ref);
    await screen.findByRole("heading", { name: "Nothing holds it" });
    expect(new URLSearchParams(router.state.location.search).get("of")).toBe(FREE.order.ref);
  });
  it("that starts after these months is found all the same", async () => {
    const far = rows.find((r) => !plant.list(1, 1).rows.some((x) => x.ref === r.ref))!;
    open(to.map(far.ref, 1));
    expect((await drawing()).getAttribute("aria-label")).toContain(far.ref);
  });
  it("that the plan does not have is said, and another can be chosen", async () => {
    open(to.map("P/MO/0", 6));
    expect(await screen.findByText(/P\/MO\/0 is not/)).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Order" })).toBeTruthy();
  });
});

describe("in every state", () => {
  it.each([["empty", /No order/], ["pending", /works out what each order waits for/], ["never", /cannot be worked out/]] as [Scene, RegExp][])("%s", async (scene, says) => {
    serve(scene);
    open("/orders/map");
    expect(await screen.findByText(says)).toBeTruthy();
  });
  it("says that it could not be read, and reads it again", async () => {
    status = 500;
    open(to.map(HELD.order.ref, 6));
    const again = await screen.findByRole("button", { name: /Try again/i });
    status = 200;
    await userEvent.click(again);
    expect(await drawing()).toBeTruthy();
  });
  it("is not there while its page is off", async () => {
    vi.stubEnv("VITE_ON", "materials");
    open(to.map(HELD.order.ref, 6));
    await waitFor(() => expect(asked.some((u) => u.startsWith("/api/"))).toBe(true));
    await waitFor(() => expect(document.querySelector("main")).toBeTruthy());
    expect(screen.queryByText("Order map")).toBeNull();
    expect(asked.some((u) => u.includes("/map"))).toBe(false);
  });
});

describe("the ways to it and to the comparison", () => {
  it.each([
    ["an order", () => to.order(HELD.order.ref, 6), [to.map(HELD.order.ref, 6), to.compare("order", HELD.order.ref, undefined, 6)]],
    ["a material", () => to.material(HELD.lines.find((l) => l.holds)!, 6), [to.compare("material", `${HELD.lines.find((l) => l.holds)!.code}|${HELD.lines.find((l) => l.holds)!.uom}`, undefined, 6)]],
    ["a supplier", () => to.supplier(HELD.todo.find((t) => t.supplier)!.key, 6), [to.compare("supplier", HELD.todo.find((t) => t.supplier)!.key, undefined, 6)]],
  ])("stand in the panel of %s", async (_, from, hrefs) => {
    open(from());
    const panel = await screen.findByRole("complementary", {}, { timeout: 5000 });
    await waitFor(() => expect([...panel.querySelectorAll(".nx-beside a")].map((a) => a.getAttribute("href"))).toEqual(hrefs));
    cleanup();
  });
});
