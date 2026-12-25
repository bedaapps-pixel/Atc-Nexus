/** What the ring is about, what stands in it, and what is kept of it. How it opens and looks: e2e/ring.spec.ts. */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { opened, to, type Thing } from "../addresses";
import { App } from "../App";
import { forget } from "../api/call";
import { materials } from "../api/materials";
import { orderRow, orders } from "../api/orders";
import { MOST, type Ring } from "../api/ring";
import { pretend, type Scene } from "../made/server";
import { choose } from "../test-choose";
import { MACROS } from "../words/ring";
import { towards } from "./ActionRing";
import { offered } from "./offers";
import { placed, START } from "./pieces";
import { nameOf, under } from "./things";

beforeAll(() => Promise.all([import("./NexusRing"), import("../pages/OrdersView"), import("../pages/ShortageView"), import("../pages/PlanView")]), 60_000);

/** Answers of a test before those of src/made: a path, and what it says. */
type Says = (body: Ring | undefined) => [number, unknown];
const sent: Ring[] = [];
const serve = (says: Says | null, ...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (!says || new URL(url, "http://nexus").pathname !== "/api/ring") return answer(url, init);
    const body = init?.body ? (JSON.parse(String(init.body)) as Ring) : undefined;
    if (body) sent.push(body);
    const [status, told] = says(body);
    return Promise.resolve(new Response(JSON.stringify(told), { status, headers: { "Content-Type": "application/json" } }));
  }));
};
beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  forget();
  localStorage.clear();
  sent.length = 0;
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const user = userEvent.setup();
/** The ring of the page, by its button. */
const ring = async () => {
  await user.click(await screen.findByRole("button", { name: /^Actions/ }));
  return screen.findByRole("menu", { name: /actions$/ });
};
/** As a screen reader presses it. */
const press = (name: RegExp) => fireEvent.click(screen.getByRole("menuitem", { name }), { detail: 0 });
const pieces = () => screen.getAllByRole("menuitem").map((p) => p.getAttribute("aria-label")!.split(". ")[0]);
const isOff = (piece: HTMLElement) => piece.getAttribute("aria-disabled") === "true";
const macro = (n: number): Ring["macros"][number] => ({ id: `own-${n}`, label: `Mine ${n}`, steps: [{ label: "Orders", href: "/orders" }] });
const changed = (now: Ring) => ({ code: "changed", message: "Changed in another window.", ring: now });

describe("which piece", () => {
  it("lies in the direction of the pointer, the first at the top and then to the right", () => {
    expect([[0, -9], [6, -6], [9, 0], [0, 9], [-9, 0], [-1, -9]].map(([x, y]) => towards(x!, y!, 8))).toEqual([0, 1, 2, 4, 6, 0]);
    expect([towards(-3, -9, 3), towards(9, 5, 3), towards(-9, 5, 3)]).toEqual([0, 1, 2]);
  });
});

describe("what it is about", () => {
  it.each<[string, Thing | null]>([
    ["/orders?view=all&open=P/MO/1", { kind: "order", key: "P/MO/1" }],
    ["/materials?open=A%7CKG", { kind: "material", key: "A|KG" }],
    ["/materials?view=idle&open=A%7CKG", { kind: "material", key: "A|KG", idle: true }],
    ["/procurement?open=supplier:Made up", { kind: "supplier", key: "supplier:Made up" }],
    ["/procurement?view=material&open=A%7CB%7CKG", { kind: "material", key: "A|B|KG" }],
    ["/orders", null],
    ["/tasks?open=4", null],
    ["/data?open=stock", null],
  ])("%s", (address, thing) => expect(opened(address)).toEqual(thing));

  /** What writes an address and what reads it stand side by side: here they are held together. */
  it("is read from every address that Nexus writes for it", () => {
    const of = { code: "A|B", uom: "KG" };
    const material: Thing = { kind: "material", key: "A|B|KG" };
    expect([to.order("P/MO/1", 12), to.supplier("po:P1"), to.supplier("transfer:T1"), to.material(of), to.idle(of), to.plan(of, 12), to.procurement({ view: "material", open: "A|B|KG" })].map(opened)).toEqual([
      { kind: "order", key: "P/MO/1" }, { kind: "supplier", key: "po:P1" }, { kind: "supplier", key: "transfer:T1" }, material, { ...material, idle: true }, material, material,
    ]);
  });
  it("is called as a person calls it", () => {
    expect([nameOf({ kind: "material", key: "A|B|KG" }), nameOf({ kind: "supplier", key: "supplier:Made: up" }), nameOf({ kind: "order", key: "P/MO/1" })]).toEqual(["A|B", "Made: up", "P/MO/1"]);
  });
  it("is the name under the pointer, else the row, else the panel, else the page", () => {
    document.body.innerHTML = `<main id="hd-main"><table><tbody>
      <tr id="row"><td><button><i data-leads="/orders?open=P/MO/1"></i></button></td><td id="cell"></td><td><a id="link" href="/plan?open=A|KG"><b id="in">A</b></a></td></tr></tbody></table>
      <p id="free"></p><aside class="hd-panel"><p id="beside"></p><a id="other" href="/procurement?open=supplier:X">X</a></aside></main>`;
    const of = (id: string, here = "/orders?open=P/MO/9") => under(document.getElementById(id), here);
    expect(of("cell")).toEqual({ of: { kind: "order", key: "P/MO/1" }, row: document.getElementById("row") });
    expect(of("in").of).toEqual({ kind: "material", key: "A|KG" });
    expect(of("beside").of).toEqual({ kind: "order", key: "P/MO/9" });
    expect(of("other").of).toEqual({ kind: "supplier", key: "supplier:X" });
    expect(of("free").of).toEqual({ kind: "page" });
    expect(of("free", "/plan?open=A|KG").of).toEqual({ kind: "material", key: "A|KG" });
    expect(under(null, "/overview").of).toEqual({ kind: "page" });
    document.body.innerHTML = "";
  });
});

describe("the seven places", () => {
  it("are the first ones until somebody chooses, and one that is gone gives its place to the next that stands nowhere", () => {
    expect(placed([], () => true)).toEqual(START);
    const chosen = ["own-1", "morning", "go", "show", "excel", "search", "last"];
    expect(placed(chosen, () => true)).toEqual(chosen);
    expect(placed(chosen, (id) => id !== "own-1")).toEqual(["ai", ...chosen.slice(1)]);
  });
});

describe("a ring of one's own", () => {
  it("is there without what the server keeps, and offers no choice then", async () => {
    serve(() => [404, { code: "not_found", message: "Not found." }]);
    open("/shortages");
    await ring();
    expect(pieces()).toEqual(["Ask AI", "My morning", "Go to", "Show", "Export the list", "Search", "Last opened", "Macros"]);
    press(/^Macros/);
    expect(isOff(screen.getByRole("menuitem", { name: /^Choose my ring/ }))).toBe(true);
    expect(isOff(screen.getByRole("menuitem", { name: /^New macro/ }))).toBe(true);
  });

  it("changes places, lets a macro go, and is sent with its version", async () => {
    let now: Ring = { places: ["own-1", ...START.slice(1)], macros: [macro(1), macro(2)], version: 4 };
    serve((body) => [200, (now = body ? { ...body, version: body.version + 1 } : now)]);
    open("/shortages");
    await ring();
    expect(pieces()[0]).toBe("Mine 1");
    press(/^Macros/);
    press(/^Choose my ring/);
    const box = within(await screen.findByRole("dialog"));
    const at = (n: number) => box.getByRole<HTMLButtonElement>("combobox", { name: `Place ${n}` });
    await choose(at(2), "show");
    expect([at(2).value, at(3).value]).toEqual(["show", "go"]);
    await user.click(box.getByRole("button", { name: "Delete Mine 1" }));
    expect(at(1).value).toBe("ai");
    await user.click(at(1));
    expect(screen.queryByRole("option", { name: "Mine 1" })).toBeNull();
    expect(screen.getByRole("option", { name: "Mine 2" })).toBeTruthy();
    await user.keyboard("{Escape}");
    await user.click(box.getByRole("button", { name: "Save my ring" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(sent).toEqual([{ places: ["ai", "show", "go", "morning", ...START.slice(4)], macros: [macro(2)], version: 4 }]);
    await ring();
    expect(pieces().slice(0, 3)).toEqual(["Ask AI", "Show", "Go to"]);
  });

  it("is not written over when another window changed it: that one is shown, and saved over only then", async () => {
    const other: Ring = { places: ["late", ...START.slice(1, 6), "ai"], macros: [], version: 7 };
    let kept = other;
    serve((body) => {
      if (!body) return [200, { places: [], macros: [], version: 0 }];
      return body.version === kept.version ? [200, (kept = { ...body, version: 8 })] : [409, changed(kept)];
    });
    open("/shortages");
    await ring();
    press(/^Macros/);
    press(/^Choose my ring/);
    const box = within(await screen.findByRole("dialog"));
    await choose(box.getByRole("combobox", { name: "Place 1" }), "ready");
    await user.click(box.getByRole("button", { name: "Save my ring" }));
    await box.findByText("Changed in another window.");
    expect(box.getByRole<HTMLButtonElement>("combobox", { name: "Place 1" }).value).toBe("late");
    await choose(box.getByRole("combobox", { name: "Place 1" }), "ready");
    await user.click(box.getByRole("button", { name: "Save my ring" }));
    await waitFor(() => expect(kept.places[0]).toBe("ready"));
    expect(sent.map((s) => s.version)).toEqual([0, 7]);
  });

  it("takes a macro that is made here beside those of another window, and no more than three", async () => {
    let kept: Ring = { places: [], macros: [macro(1)], version: 2 };
    serve((body) => {
      if (!body) return [200, { places: [], macros: [], version: 0 }];
      return body.version === kept.version ? [200, (kept = { ...body, version: body.version + 1 })] : [409, changed(kept)];
    });
    open("/orders?view=ready");
    await screen.findByRole("table", { name: /^MO Readiness/ });
    await ring();
    press(/^Macros/);
    press(/^New macro/);
    const bar = within(await screen.findByRole("form", { name: "New macro" }));
    await user.click(bar.getByRole("button", { name: "Add this page" }));
    await user.type(bar.getByRole("textbox"), "Two");
    await user.click(bar.getByRole("button", { name: "Keep it" }));
    await bar.findByText("Changed in another window.");
    await user.click(bar.getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(kept.macros.map((m) => m.id)).toEqual(["own-1", "own-2"]));
    expect(kept.macros[1]).toEqual({ id: "own-2", label: "Two", steps: [{ label: "MO Readiness, Ready Now", href: "/orders?view=ready" }] });
    expect(MOST.macros).toBe(3);
  });

  it("is kept once when the answer was lost and the person presses again", async () => {
    let now: Ring = { places: [], macros: [], version: 0 };
    serve((body) => {
      if (!body) return [200, now];
      if (body.version !== now.version) return [409, changed(now)];
      // The database gives the names of a step in its own turn.
      now = { version: 1, places: body.places, macros: body.macros.map((m) => ({ steps: m.steps.map(({ href, label }) => ({ href, label })), label: m.label, id: m.id })) };
      return [502, {}];
    });
    open("/shortages");
    await ring();
    press(/^Macros/);
    press(/^New macro/);
    const bar = within(await screen.findByRole("form", { name: "New macro" }));
    await user.click(bar.getByRole("button", { name: "Add this page" }));
    await user.type(bar.getByRole("textbox"), "Once");
    await user.click(bar.getByRole("button", { name: "Keep it" }));
    await bar.findByRole("alert");
    await user.click(bar.getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "New macro" })).toBeNull());
    expect(now.macros.map((m) => m.label)).toEqual(["Once"]);
    expect(sent).toHaveLength(2);
  });

  it("takes no file of another page when the person goes there meanwhile", async () => {
    const one: Ring["macros"][number] = { id: "own-1", label: "Mine 1", steps: [{ label: "Orders", href: "/orders?view=all", do: "excel" }] };
    serve(() => [200, { places: [], macros: [one], version: 1 }]);
    const answers = fetch;
    const never = new Promise<Response>(() => undefined);
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (url.startsWith("/api/orders?") ? never : answers(url, init))));
    const router = open("/shortages");
    await ring();
    press(/^Macros/);
    press(/^Mine 1/);
    await waitFor(() => expect(router.state.location.pathname).toBe("/orders"));
    await new Promise((done) => setTimeout(done, 200)); // its list is still being read
    await act(() => router.navigate("/materials?view=all"));
    expect(await screen.findByText(MACROS.went)).toBeTruthy();
    await waitFor(() => expect(offered("list")).toMatchObject({ at: "/materials?view=all", state: "ready" }));
    const asked = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(asked.filter((url) => url.endsWith(".xlsx"))).toEqual([]);
  });

  it("a macro that Ask AI keeps leaves the one that is being made alone", async () => {
    let now: Ring = { places: [], macros: [], version: 0 };
    serve((body) => [200, (now = body ? { ...body, version: body.version + 1 } : now)]);
    open("/shortages");
    await ring();
    press(/^Macros/);
    press(/^New macro/);
    const bar = within(await screen.findByRole("form", { name: "New macro" }));
    await user.click(bar.getByRole("button", { name: "Add this page" }));
    await user.type(bar.getByRole("textbox"), "Half done");
    await act(() => offered("macro")!("Its own", macro(1).steps));
    expect(now.macros.map((m) => m.label)).toEqual(["Its own"]);
    expect((bar.getByRole("textbox") as HTMLInputElement).value).toBe("Half done");
  });

  it("lets no other macro begin while one is made", async () => {
    serve(() => [200, { places: [], macros: [], version: 0 }]);
    open("/shortages");
    await ring();
    press(/^Macros/);
    press(/^New macro/);
    await screen.findByRole("form", { name: "New macro" });
    await ring();
    expect(isOff(screen.getByRole("menuitem", { name: "My morning. Keep the new macro first, or cancel it" }))).toBe(true);
  });

  it("with three macros says where to delete one", async () => {
    serve(() => [200, { places: [], macros: [macro(1), macro(2), macro(3)], version: 3 }]);
    open("/shortages");
    await ring();
    press(/^Macros/);
    expect(pieces()).toEqual(["My morning", "Supplier round", "Before the meeting", "Mine 1", "Mine 2", "Mine 3", "New macro", "Choose my ring"]);
    expect(isOff(screen.getByRole("menuitem", { name: "New macro. You have 3. Delete one under Choose my ring first" }))).toBe(true);
  });
});

it("stays open while its page writes down in its own address how it stands, and goes with the page", async () => {
  serve(null);
  const router = open("/orders");
  await ring();
  await act(() => router.navigate("/orders?q=MO", { replace: true }));
  expect(screen.queryByRole("menu", { name: /actions$/ })).not.toBeNull();
  await act(() => router.navigate("/orders?view=late"));
  expect(screen.queryByRole("menu", { name: /actions$/ })).toBeNull();
  await ring();
  await act(() => router.navigate("/shortages", { replace: true }));
  expect(screen.queryByRole("menu", { name: /actions$/ })).toBeNull();
});

it("shows more months as the page itself does: the material that is open stays open", async () => {
  serve(null);
  const { rows } = await materials(7, 6);
  const { code, uom } = rows[0]!;
  const router = open(to.plan({ code, uom }));
  await screen.findByRole("heading", { name: code });
  await ring();
  press(/^The page/);
  press(/^Show/);
  press(/^12 months/);
  await waitFor(() => expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ open: `${code}|${uom}`, months: "12" }));
});

describe("what an order waits for", () => {
  const revision = 7; // of src/made
  const asked = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url)).filter((url) => url.startsWith("/api/orders"));
  it("is asked of this order alone, and of nobody when a list was read already", async () => {
    serve(null);
    const { rows } = await orders(revision, 12);
    const { ref } = rows[0]!;
    expect(await orderRow(ref, revision, 6)).toEqual(rows[0]);
    expect(asked()).toHaveLength(1);
    forget();
    expect(await orderRow(ref, revision, 6)).toEqual(rows[0]);
    expect(asked()[1]).toContain(`ref=${encodeURIComponent(ref)}`);
    expect(await orderRow("P/MO/none", revision, 6)).toBeNull();
  });
});

it("stops the supplier round for good, also when its answer is still on its way", async () => {
  serve(null);
  const answer = fetch;
  let arrive = () => undefined as void;
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (url.startsWith("/api/buying") ? new Promise((done) => { arrive = () => done(answer(url, init)); }) : answer(url, init))));
  const router = open("/shortages");
  await ring();
  press(/^Macros/);
  press(/^Supplier round/);
  await user.click(await screen.findByRole("button", { name: "Stop" }));
  arrive();
  await new Promise((done) => setTimeout(done, 50));
  expect(router.state.location.pathname).toBe("/shortages");
  expect(screen.queryByRole("region", { name: /^Macro/ })).toBeNull();
});

describe("what an account may not", () => {
  it("is grey with its reason, and nothing is asked of the server for it", async () => {
    serve(null, "reads", "nofiles");
    open("/orders?view=late");
    (await screen.findAllByRole("button", { name: /P\/MO\/\d+$/ }))[0]!.focus();
    await user.keyboard("{Shift>}{F10}{/Shift}");
    expect(isOff(await screen.findByRole("menuitem", { name: "Say why. Your account cannot write reasons" }))).toBe(true);
    press(/^Say why/);
    expect(screen.queryByRole("dialog")).toBeNull();
    press(/^The page/);
    expect(isOff(screen.getByRole("menuitem", { name: "Export the list. Your account may not take Excel files" }))).toBe(true);
  });
});

it("is not there where it is switched off", async () => {
  vi.stubEnv("VITE_ON", "materials,plan,orders,shortages,procurement");
  serve(null);
  open("/shortages");
  await screen.findByRole("table", { name: /^Shortage/ });
  expect(screen.queryByRole("button", { name: /^Actions/ })).toBeNull();
  await user.keyboard("{Control>}.{/Control}");
  expect(screen.queryByRole("menu")).toBeNull();
});
