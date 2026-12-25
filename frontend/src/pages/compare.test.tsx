/** Two orders, two materials or two suppliers side by side (T131), on the made-up plant: the figures are those of their own pages. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import { App } from "../App";
import { materialAnswers } from "../made/materials";
import { MATERIALS, Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { Stockroom } from "../made/stock";
import { quantity } from "../quantity";
import { bothWaitFor, freedBy, needBoth } from "../side-by-side";
import { choicesOf, choose } from "../test-choose";
import { EXCLUDED } from "../words";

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
const facing = async () => {
  await waitFor(() => expect(document.querySelector(".nx-vs-verdict")?.textContent).toMatch(/\w/), { timeout: 5000 });
  return screen.getByRole("table", { name: /^Side by side: / });
};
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

describe("two orders of which something is not known", () => {
  const blank = rows.find((r) => !r.start)!;
  it("are not the better ones for it", async () => {
    open(to.compare("order", blank.ref, ONE.order.ref, 6));
    const f = await facts();
    for (const name of ["Materials that hold it", "Materials to buy"]) {
      expect(f[name]![0]).toBe("Not known");
      expect(await better(name)).toBeNull();
    }
    expect(await better("Answers it waits for")).toBeNull();
    expect(screen.getByText(/asks for is not known/)).toBeTruthy();
  });
  it("have no tick for buying nothing where the files disagree (C43)", async () => {
    const differ = plant.list(12, 1).rows.map((r) => plant.one(r.n, 1)!).find((d) => d.lines.some((l) => l.holds && l.missing && l.check?.cause === "incoming_differs") && !d.todo.some((t) => t.kind === "buy"))!;
    const buys = rows.map((r) => plant.one(r.n, 1)!).find((d) => d.todo.some((t) => t.kind === "buy"))!;
    open(to.compare("order", differ.order.ref, buys.order.ref, 12));
    expect((await facts())["Materials to buy"]![0]).toBe("0");
    expect(await better("Materials to buy")).toBeNull();
  });
});

describe("never one with itself", () => {
  const first = { order: rows.find((r) => r.held.length)!.ref, supplier: calls[0]!.key };
  it.each(["order", "supplier"] as const)("of the kind %s: with only the second in the address, or twice the same one", async (kind) => {
    const router = open(to.compare(kind, undefined, first[kind], 6));
    await facing();
    const name = (side: string) => screen.getByRole("combobox", { name: `${side} ${kind}` }).getAttribute("value");
    expect(name("Second")).toBe(first[kind]);
    expect(name("First")).not.toBe(first[kind]);
    await router.navigate(to.compare(kind, first[kind], first[kind], 6));
    await waitFor(() => expect(name("First")).toBe(first[kind]));
    expect(name("Second")).not.toBe(first[kind]);
  });
  it("another one is chosen: the other side stays, also the one that the page chose", async () => {
    const router = open(to.compare("supplier", first.supplier, undefined, 6));
    await facing();
    const was = screen.getByRole("combobox", { name: "Second supplier" }).getAttribute("value");
    await choose(screen.getByRole("combobox", { name: "First supplier" }), calls.find((c) => c.key !== first.supplier && c.key !== was)!.key);
    await waitFor(() => expect(chosen(router)[1]).toBe(was));
  });
  it("whoever chooses by the keyboard keeps their place while the figures are read", async () => {
    open(to.compare("order", ONE.order.ref, TWO.order.ref, 6));
    await facing();
    const swap = screen.getByRole("button", { name: "Change sides" });
    swap.focus();
    await userEvent.keyboard("{Enter}");
    await facing();
    expect(swap.isConnected).toBe(true);
    expect(document.activeElement).toBe(swap);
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
  it("of which one cannot be known say so, and not that it is enough", async () => {
    const blind = MATERIALS.map((m) => stock.detail(m.n, 6)!).find((m) => m.fault && m.lowest === null)!;
    open(to.compare("material", `${blind.code}|${blind.uom}`, `${a!.code}|${a!.uom}`, 6));
    expect((await facts())["Runs short in"]![0]).toBe("Not known");
    expect(verdict()).toContain(`Nobody can say whether ${blind.code} runs short.`);
    expect(verdict()).not.toMatch(/does not/);
    expect(document.querySelectorAll(".nx-vs-chart .nx-over-box").length).toBe(1);
  });
  it("an excluded one is nowhere: it is not there to be chosen, and an order says only how many it leaves out (R042, R043)", async () => {
    serve("excluded");
    const m = MATERIALS.find((m) => m.code === "FB-1660")!;
    open(to.compare("material", undefined, undefined, 6));
    await facing();
    expect((await choicesOf(screen.getByRole("combobox", { name: "First material" }))).join(" ")).not.toContain(m.code);
    const out = new Plant({ excluded: new Set([m.code]) });
    const one = out.list(12, 1).rows.find((r) => r.leftOut && r.held.length)!;
    cleanup();
    open(to.compare("order", one.ref, undefined, 12));
    await facing();
    expect(document.querySelector(".nx-vs-two")!.textContent).toContain(EXCLUDED.materials(one.leftOut));
    expect(document.querySelector("main")!.textContent).not.toContain(m.code);
  });
  it("late quantities are whole also where these months begin after the files", async () => {
    const { list, detail } = materialAnswers.cut.month;
    const late = list.rows.find((r) => r.credit && detail.find((d) => d.n === r.n)?.months.every((t) => !t.credit))!;
    const other = list.rows.find((r) => r.n !== late.n && detail.some((d) => d.n === r.n))!;
    open(`${to.compare("material", `${late.code}|${late.uom}`, `${other.code}|${other.uom}`)}&from=2027-01&months=6`);
    expect((await facts())["Late, no new date"]![0]).toBe(`${quantity(late.credit)} ${late.uom}`);
  });
  it("without its unit in the address it is named whole", async () => {
    open("/materials/compare?a=BM-0170&b=BL-0010|PC");
    expect(await screen.findByText(/BM-0170 is not in these months/)).toBeTruthy();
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
