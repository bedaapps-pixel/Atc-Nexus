/** A task from where the question arises (T123): what is open about a thing stands beside it, and one more is given from there. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { to } from "../addresses";
import { forget } from "../api/call";
import { giveTask, type AboutKind } from "../api/tasks";
import { Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { ABOUT, FORM, TASKS } from "../words/tasks";
import { choicesOf, choose } from "../test-choose";

let asked: { url: string; body?: Record<string, unknown> }[] = [];
/** What the server says of tasks about a thing, in place of the made-up one. */
let instead: (() => Promise<Response>) | undefined;
let rights: string[] | undefined;
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (instead && url.startsWith("/api/tasks/about")) return instead();
    const said = await answer(url, init);
    return url === "/api/me" && rights ? Response.json({ ...(await said.json()), rights }) : said;
  }));
};
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  [asked, instead, rights] = [[], undefined, undefined];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const plant = new Plant();
const ORDER = plant.list(6, 7).rows.find((r) => r.status === "short")!.ref;
const CALL = plant.buying(6).calls.find((c) => c.key.startsWith("supplier:") && c.dates)!;
const LATE = plant.supplier(CALL.key, 6)!.deliveries.find((d) => d.days !== null)!;
const TO_BUY = plant.buying(6).actions.find((r) => r.action === "purchase")!;
const DELIVERY = { key: `${LATE.transfer}|${LATE.material}|${LATE.uom}`, label: `${LATE.transfer}, ${LATE.material}` };

const panel = () => screen.findByRole("complementary");
const press = async (name: string | RegExp, where: HTMLElement) => userEvent.click((await within(where).findAllByRole("button", { name }))[0]!);
const give = async (words: string) => {
  const form = await screen.findByRole("dialog", { name: TASKS.give });
  await userEvent.type(within(form).getByRole("textbox", { name: FORM.title }), words);
  const who = within(form).getByRole("combobox", { name: FORM.who });
  await waitFor(async () => expect((await choicesOf(who)).some((name) => name.startsWith("Omar"))).toBe(true));
  await choose(who, "2");
  await userEvent.click(within(form).getByRole("button", { name: FORM.give }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};
const sent = () => asked.filter((a) => a.url === "/api/tasks" && a.body).map((a) => a.body!);

interface Place { it: string; at: string; kind: AboutKind; key: string; /** What has to be opened first, in what. */ first?: () => Promise<HTMLElement> }
const PLACES: Place[] = [
  { it: "an order", at: to.order(ORDER), kind: "order", key: ORDER },
  { it: "a material", at: to.material({ code: "BM-0170", uom: "PC" }), kind: "material", key: "BM-0170|PC" },
  { it: "a supplier", at: to.supplier(CALL.key), kind: "supplier", key: CALL.key },
  { it: "what is to be bought", at: to.procurement({ view: "material", open: `${TO_BUY.code}|${TO_BUY.uom}` }), kind: "material", key: `${TO_BUY.code}|${TO_BUY.uom}` },
  {
    it: "a delivery of a supplier", at: to.supplier(CALL.key), kind: "delivery", key: DELIVERY.key,
    first: async () => { const p = await panel(); await press(ABOUT.of(DELIVERY.label), p); return within(p).getAllByRole("button", { name: ABOUT.of(DELIVERY.label) })[0]!.closest("li")!; },
  },
  {
    it: "a delivery of a material", at: to.material({ code: LATE.material, uom: LATE.uom }), kind: "delivery", key: DELIVERY.key,
    first: async () => { const p = await panel(); await press(ABOUT.of(DELIVERY.label), p); return within(p).getAllByRole("button", { name: ABOUT.of(DELIVERY.label) })[0]!.closest("li")!; },
  },
  { it: "a report", at: to.report("late"), kind: "report", key: "late", first: async () => { await press(new RegExp(`^${TASKS.title}`), await screen.findByRole("main")); return screen.findByRole("dialog"); } },
];

describe("a task from", () => {
  it.each(PLACES)("$it: it knows what it is about, stands there at once, the menu counts it, and it leads back", async ({ at, kind, key, first }) => {
    serve();
    const router = open(at);
    const where = await (first ?? panel)();
    await within(where).findByText(ABOUT.none);
    await press(TASKS.give, where);
    const before = asked.length;
    await give("See to it");
    expect(sent()).toEqual([expect.objectContaining({ title: "See to it", who: 2, about: { kind, key } })]);
    // The frame asks at once, so the menu and the bell are right.
    await waitFor(() => expect(asked.slice(before).some((a) => a.url === "/api/revision?team=1")).toBe(true));
    const there = first && kind === "report" ? await first() : where;
    const link = await within(there).findByRole("link", { name: "See to it" });
    expect(there.textContent).toContain(ABOUT.with("Omar Planner", "0 days"));
    await userEvent.click(link);
    await waitFor(() => expect(router.state.location.search).toMatch(/^\?view=team&open=\d+$/));
    const back = await within(await screen.findByRole("complementary", { name: "See to it" })).findAllByRole("link");
    expect(back.map((a) => a.getAttribute("href"))).toContain(to.about({ kind, key }));
    // Back: the panel is open again, at the same address.
    await router.navigate(-1);
    await waitFor(() => expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(at));
  });
});

it("the panel says how many are open, with whom and for how long, the first five and the others after a press", async () => {
  serve();
  await fetch("/api/me"); // whoever is signed in
  for (const n of [1, 2, 3, 4, 5, 6, 7]) await giveTask({ title: `Thing ${n}`, words: "", due: n === 1 ? "2027-01-04" : null }, 2, { kind: "order", key: ORDER }, crypto.randomUUID());
  open(to.order(ORDER));
  const p = await panel();
  await within(p).findByRole("heading", { name: ABOUT.open(7) });
  expect(within(p).getAllByRole("link", { name: /^Thing/ })).toHaveLength(5);
  expect(within(p).getByRole("link", { name: "Thing 1" }).closest("li")!.textContent).toContain("With Omar Planner for 0 days. Wanted by 4 Jan 2027");
  await press(ABOUT.others(2), p);
  expect(within(p).getAllByRole("link", { name: /^Thing/ })).toHaveLength(7);
});

it("the panel does not wait for the tasks", async () => {
  instead = () => new Promise(() => undefined);
  serve();
  open(to.order(ORDER));
  const p = await panel();
  expect(await within(p).findByRole("heading", { name: /What holds it/ })).toBeTruthy();
  expect(within(p).getByRole("heading", { name: TASKS.title })).toBeTruthy();
  expect(within(p).getByRole("button", { name: TASKS.give })).toBeTruthy();
});
it("the panel stands without them when they do not come, and nothing else says so", async () => {
  instead = async () => Response.json({ code: "fault", message: "Nexus could not do that." }, { status: 500 });
  serve();
  open(to.order(ORDER));
  const p = await panel();
  expect(await within(p).findByText(ABOUT.failed)).toBeTruthy();
  expect(within(p).getByRole("heading", { name: /What holds it/ })).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  await press(TASKS.give, p); // it can be given all the same
  await give("See to it");
  expect(sent()).toHaveLength(1);
});
it("nothing of it stands there for whoever takes no part in tasks", async () => {
  rights = ["read"];
  serve();
  open(to.order(ORDER));
  const p = await panel();
  await within(p).findByRole("heading", { name: /What holds it/ });
  expect(within(p).queryByRole("button", { name: TASKS.give })).toBeNull();
  expect(asked.some((a) => a.url.startsWith("/api/tasks/about"))).toBe(false);
});
it("nothing of it stands there before the team is released", async () => {
  vi.stubEnv("VITE_ON", "overview,materials,orders,hands");
  serve();
  open(to.order(ORDER));
  const p = await panel();
  await within(p).findByRole("heading", { name: /What holds it/ });
  expect(within(p).queryByRole("button", { name: TASKS.give })).toBeNull();
  expect(asked.some((a) => a.url.startsWith("/api/tasks"))).toBe(false);
});
