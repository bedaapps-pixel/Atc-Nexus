/** Two orders, two materials or two suppliers side by side (T130), on the made-up plant: the figures are those of their own pages. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import { App } from "../App";
import { MATERIALS, Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { Stockroom } from "../made/stock";
import { quantity } from "../quantity";
import { bothWaitFor, freedBy, needBoth } from "../side-by-side";
import { choicesOf, choose } from "../test-choose";

const plant = new Plant();
const stock = new Stockroom(plant);
const rows = plant.list(6, 1).rows;
const calls = plant.buying(6).calls;
let broken = "";
const serve = (...scenes: Scene[]) => {
  const made = pretend(...scenes);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (broken && url.includes(broken) ? Response.json({ code: "broke", message: "It did not work." }, { status: 500 }) : made(url, init)));
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "orders,materials,procurement,shortages");
  forget();
  localStorage.clear();
  sessionStorage.clear();
  broken = "";
  serve();
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const chosen = (router: ReturnType<typeof open>) => { const q = new URLSearchParams(router.state.location.search); return [q.get("a"), q.get("b")]; };
const facing = () => screen.findByRole("table", { name: /^Side by side: / }, { timeout: 5000 });
/** What stands left and right of the name of a fact. */
const facts = async () => Object.fromEntries(within(await facing()).getAllByRole("row").slice(1).map((r) => { const [a, name, b] = [...r.children] as HTMLElement[]; return [name!.textContent!, [a!, b!].map((c) => c.querySelector(".nx-vs-said")!.childNodes[0]!.textContent!)]; }));
const better = async (name: string) => within(await facing()).getByRole("rowheader", { name }).parentElement!.querySelector<HTMLElement>("[data-better]")?.dataset.side ?? null;
const verdict = () => document.querySelector(".nx-vs-verdict")!.textContent!;

/** Two that wait for the same answer. */
const [ONE, TWO] = (() => {
  const all = rows.filter((r) => r.held.length).map((r) => plant.one(r.n, 1)!);
  for (const a of all) for (const b of all) if (a !== b && a.order.sec !== b.order.sec && bothWaitFor(a, b).length === 1 && a.order.ready && b.order.ready && a.order.ready < b.order.ready) return [a, b] as const;
  for (const a of all) for (const b of all) if (a !== b && bothWaitFor(a, b).length === 1) return [a, b] as const;
  throw new Error("none");
})();

describe("two orders", () => {
  it("say what each panel says, and what both wait for", async () => {
    open(to.compare("order", ONE.order.ref, TWO.order.ref, 6));
    const f = await facts();
    expect(f["Answers it waits for"]).toEqual([ONE, TWO].map((d) => String(new Set(d.todo.map((t) => t.key)).size)));
    expect(f["Materials that hold it"]).toEqual([ONE, TWO].map((d) => `${d.lines.filter((l) => l.holds).length} of ${d.lines.length}`));
    expect(f["Quantity"]).toEqual([ONE, TWO].map((d) => `${quantity(d.order.qty)} ${d.order.uom}`));
    expect(document.querySelectorAll(".nx-vs-shared").length).toBe(2);
    expect(verdict().length).toBeGreaterThan(20);
  });
  it("change places, and the figures with them", async () => {
    const router = open(to.compare("order", ONE.order.ref, TWO.order.ref, 6));
    const before = await facts();
    await userEvent.click(screen.getByRole("button", { name: "Change sides" }));
    await waitFor(async () => expect((await facts())["Answers it waits for"]).toEqual(before["Answers it waits for"]!.toReversed()));
    expect(chosen(router)).toEqual([TWO.order.ref, ONE.order.ref]);
  });
  it("without any in the address are two that are worth it, and another is one press away", async () => {
    const router = open(to.compare("order", undefined, undefined, 6));
    await facing();
    const hints = [...document.querySelectorAll<HTMLButtonElement>(".nx-vs-hints button")];
    expect(hints.map((h) => h.getAttribute("aria-pressed"))).toEqual(["true", ...hints.slice(1).map(() => "false")]);
    await userEvent.click(hints[1]!);
    await waitFor(() => expect(chosen(router)[1]).toBeTruthy());
  });
  it("are never the same one: it cannot be pressed on the other side", async () => {
    open(to.compare("order", ONE.order.ref, TWO.order.ref, 6));
    await facing();
    const box = screen.getByRole("combobox", { name: "Second order" });
    expect((await choicesOf(box)).length).toBeGreaterThan(10);
    await userEvent.click(box);
    const same = within(document.getElementById(box.getAttribute("aria-controls")!)!).getAllByRole("option").find((o) => o.dataset.value === ONE.order.ref)!;
    expect(same.getAttribute("aria-disabled")).toBe("true");
  });
  it("say that one is gone, and choose again", async () => {
    open(to.compare("order", "P/MO/0", TWO.order.ref, 6));
    expect(await screen.findByText(/P\/MO\/0/)).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Choose one" }));
    expect(await facing()).toBeTruthy();
  });
});

describe("two materials", () => {
  const [a, b] = MATERIALS.map((m) => stock.detail(m.n, 6)!).filter((m) => m.shortFrom);
  it("say what their panels say, and which orders need both", async () => {
    open(to.compare("material", `${a!.code}|${a!.uom}`, `${b!.code}|${b!.uom}`, 6));
    const f = await facts();
    expect(f["Lowest balance"]).toEqual([a, b].map((m) => `${quantity(m!.lowest)} ${m!.uom}`));
    expect(await better("Lowest balance")).toBe(a!.uom !== b!.uom || a!.lowest === b!.lowest ? null : a!.lowest! > b!.lowest! ? "a" : "b");
    const both = needBoth(a!, b!);
    if (both.length) expect(screen.getByRole("heading", { name: new RegExp(`\\(${both.length}\\)$`) })).toBeTruthy();
    expect(document.querySelectorAll(".nx-vs-chart").length).toBe(2);
  });
  it("in two units hold no quantity against the other, and say so", async () => {
    const other = MATERIALS.map((m) => stock.detail(m.n, 6)!).find((m) => m.uom !== a!.uom)!;
    open(to.compare("material", `${a!.code}|${a!.uom}`, `${other.code}|${other.uom}`, 6));
    await facing();
    expect(await better("Lowest balance")).toBeNull();
    expect(screen.getByText(new RegExp(`${a!.uom}.*${other.uom}`), { selector: ".nx-vs > p" })).toBeTruthy();
  });
});

describe("two suppliers", () => {
  const pair = calls.flatMap((x) => calls.map((y) => [x, y] as const)).find(([x, y]) => x !== y && freedBy(plant.supplier(x.key, 6)!, y, plant.supplier(y.key, 6)!).both.length)!;
  it("say how many orders each frees alone, and how many together", async () => {
    const [x, y] = pair;
    const free = freedBy(plant.supplier(x.key, 6)!, y, plant.supplier(y.key, 6)!);
    open(to.compare("supplier", x.key, y.key, 6));
    await facing();
    const all = free.a.length + free.b.length + free.both.length;
    expect(verdict()).toContain(`${all} order`);
    expect([...document.querySelectorAll(".nx-vs-frees li b")].map((e) => Number.parseInt(e.textContent!))).toEqual([free.a.length, free.both.length, free.b.length]);
    expect((await facts())["Late lines"]).toEqual([x, y].map((c) => String(c.dates)));
  });
  it("are changed from the list, and the address keeps them", async () => {
    const router = open(to.compare("supplier", undefined, undefined, 6));
    await facing();
    const third = calls.at(-1)!;
    await choose(screen.getByRole("combobox", { name: "Second supplier" }), third.key);
    await waitFor(() => expect(chosen(router)[1]).toBe(third.key));
  });
});

describe("in every state", () => {
  it.each(["order", "material", "supplier"] as const)("two of the kind %s could not be read, and are read again", async (kind) => {
    broken = { order: "/api/orders?", material: "/api/materials?", supplier: "/api/buying?" }[kind];
    open(to.compare(kind, undefined, undefined, 6));
    const again = await screen.findByRole("button", { name: /Try again/i });
    broken = "";
    await userEvent.click(again);
    expect(await facing()).toBeTruthy();
  });
  it.each(["order", "supplier"] as const)("with nothing of the kind %s there says so", async (kind) => {
    serve("empty");
    open(to.compare(kind, undefined, undefined, 6));
    expect(await screen.findByText(/two/i, { selector: ".hd-empty *" })).toBeTruthy();
  });
});
