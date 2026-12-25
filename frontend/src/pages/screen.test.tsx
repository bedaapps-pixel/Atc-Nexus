/** The large screen (T143), on the made-up plant: it turns by itself, is held and set up, and its figures are those of the pages. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import type { Board } from "../api/board";
import type { Overview } from "../api/overview";
import type { Plans } from "../api/plans";
import { App } from "../App";
import { pretend, type Scene } from "../made/server";
import { stepsOf } from "../plans";
import { joined } from "../several";
import { STATE } from "../words/orders";
import { MOVE } from "../words/plans";
import { PAGES, SAYS, SCREEN, type PageId } from "../words/screen";

const ids = Object.keys(PAGES) as PageId[];
/** Of these addresses the next answers are faults. */
let broken: RegExp | undefined;
const serve = (...scenes: Scene[]) => {
  const plant = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (broken?.test(url) ? Response.json({ error: "down", message: "Nexus does not answer." }, { status: 500 }) : plant(url, init))));
  return async <T,>(url: string) => (await (await plant(url)).json()) as T;
};
let ask: ReturnType<typeof serve>;
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  broken = undefined;
  ask = serve();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const open = async (at = "/screen") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  await screen.findByRole("toolbar", { name: SCREEN.title });
  return router;
};
const page = () => screen.getByRole("heading", { level: 1 }).textContent;
const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const key = (k: string) => fireEvent.keyDown(document.body, { key: k });
const kept = () => JSON.parse(localStorage.getItem("nexus.screen") ?? "null") as unknown;

describe("the large screen", () => {
  it("turns through its pages by itself, each as long as the others, and begins again", async () => {
    await open();
    for (const id of [...ids, ids[0]!]) {
      expect(page()).toBe(PAGES[id].label);
      await pass(20.1);
    }
  });

  it("stands while it is held, and goes on", async () => {
    await open();
    press(SCREEN.pause);
    await pass(70);
    expect(page()).toBe(PAGES.stand.label);
    press(SCREEN.go);
    await pass(20.1);
    expect(page()).toBe(PAGES.weeks.label);
  });

  it("is turned by keys, and Escape leads back to the first page with the months and the product group it had", async () => {
    const router = await open("/screen?months=3");
    key("ArrowRight");
    key("PageDown");
    expect(page()).toBe(PAGES[ids[2]!].label);
    key("ArrowLeft");
    expect(page()).toBe(PAGES[ids[1]!].label);
    key(" ");
    await pass(45);
    expect(page()).toBe(PAGES[ids[1]!].label);
    key("Escape");
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe("/overview?months=3"));
    expect(await screen.findByRole("navigation")).toBeTruthy();
  });

  it("is set up for this browser: pages, seconds and colours, and is found like that again", async () => {
    await open();
    press(SCREEN.setUp);
    const box = within(screen.getByRole("region", { name: SCREEN.setUp }));
    fireEvent.click(box.getByRole("checkbox", { name: new RegExp(`^${PAGES.weeks.label}`) }));
    fireEvent.click(box.getByRole("radio", { name: "10" }));
    fireEvent.click(box.getByRole("radio", { name: SCREEN.light }));
    expect(kept()).toEqual({ off: ["weeks"], every: 10, theme: "light" });
    await pass(60);
    expect(page()).toBe(PAGES.stand.label); // nobody loses the page while they set it up
    fireEvent.keyDown(box.getByRole("checkbox", { name: new RegExp(`^${PAGES.weeks.label}`) }), { key: "Escape" });
    expect(screen.queryByRole("region", { name: SCREEN.setUp })).toBeNull();
    await pass(10.1);
    expect(page()).toBe(PAGES.critical.label);
    cleanup();
    forget();
    await open();
    await pass(10.1);
    expect(page()).toBe(PAGES.critical.label);
  });

  it("keeps one page at least, and begins afresh with what it cannot read", async () => {
    localStorage.setItem("nexus.screen", JSON.stringify({ off: ids.slice(1), every: 7, theme: "pink" }));
    await open();
    await pass(65);
    expect(page()).toBe(PAGES.stand.label);
    press(SCREEN.setUp);
    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: new RegExp(`^${PAGES.stand.label}`) }).disabled).toBe(true);
    expect(screen.getByRole("radio", { name: "20" }).getAttribute("aria-checked")).toBe("true");
    cleanup();
    localStorage.setItem("nexus.screen", "{ not to be read");
    await open();
    expect(page()).toBe(PAGES.stand.label);
  });

  it("has the figures of the pages", async () => {
    const [now, plans] = await Promise.all([ask<Overview>("/api/overview?revision=7&months=6"), ask<Plans>("/api/shortages/plans?revision=7&months=6")]);
    await open();
    const ready = now.readiness.reduce((n, x) => n + (x.state === "ready" ? x.orders : 0), 0);
    const main = () => screen.getByRole("main").textContent;
    await waitFor(() => expect(main()).toContain(String(ready)));
    for (const n of [now.pairs.purchase, now.pairs.late, now.pairs.expedite, now.pairs.hold]) expect(main()).toContain(String(n));
    fireEvent.click(screen.getByRole("button", { name: PAGES.critical.label }));
    const first = within(await screen.findByRole("table")).getAllByRole("row")[1]!;
    expect(first.textContent).toContain(now.critical.rows[0]!.code);
    expect(first.textContent).toContain(String(now.critical.rows[0]!.orders));
    fireEvent.click(screen.getByRole("button", { name: PAGES.plans.label }));
    const last = stepsOf(plans).at(-1)!;
    await waitFor(() => expect(main()).toContain(`${SAYS.fresh}: ${last.fresh}`));
    expect(main()).toContain(`${MOVE.solved.label}: ${last.solved}`);
    expect(main()).toContain(String(plans.plans.at(-1)!.short));
  });

  it("counts several product groups together, as the first page does", async () => {
    const now = await ask<Overview>("/api/overview?revision=7&months=6");
    const [one, two] = [...new Set(now.readiness.map((x) => x.group))].filter(Boolean) as [string, string];
    await open(`/screen?${new URLSearchParams({ group: joined([one, two]) })}`);
    const of = (state?: string) => now.readiness.reduce((n, x) => n + ([one, two].includes(x.group!) && (!state || x.state === state) ? x.orders : 0), 0);
    await waitFor(() => expect(screen.getByRole("main").textContent).toContain(`${STATE.ready.label}${of("ready")} of ${of()} orders`));
    expect(screen.getByText(`${one}, ${two}`)).toBeTruthy();
  });

  it("goes back once when it is left out of the full screen, which says so a second time", async () => {
    let whole: Element | null = null;
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => whole });
    document.exitFullscreen = async () => { whole = null; document.dispatchEvent(new Event("fullscreenchange")); };
    whole = document.documentElement;
    const router = await open();
    const went = vi.fn();
    router.subscribe(({ location }) => { if (location.pathname === "/overview") went(location.key); });
    press(SCREEN.leave);
    await waitFor(() => expect(router.state.location.pathname).toBe("/overview"));
    expect(new Set(went.mock.calls.flat()).size).toBe(1);
    Reflect.deleteProperty(document, "fullscreenElement");
  });
  it("says that the plan is still being worked out where that is so", async () => {
    ask = serve("pending");
    await open();
    expect(await screen.findByText(/working out/)).toBeTruthy();
    expect(screen.queryByText(SAYS.failed)).toBeNull();
  });
  it("leaves the plans out while there is only one, and can have nothing but it", async () => {
    serve("alone");
    localStorage.setItem("nexus.screen", JSON.stringify({ off: ids.filter((p) => p !== "plans") }));
    await open();
    await waitFor(() => expect(screen.queryByRole("button", { name: PAGES.plans.label })).toBeNull());
    expect(page()).toBe(PAGES.stand.label);
  });

  it("tries again by itself when a page could not be read", async () => {
    broken = /shortages\/plans/;
    await open();
    fireEvent.click(screen.getByRole("button", { name: PAGES.plans.label }));
    press(SCREEN.pause);
    expect(await screen.findByText(SAYS.failed)).toBeTruthy();
    broken = undefined;
    await pass(31);
    await waitFor(() => expect(screen.queryByText(SAYS.failed)).toBeNull());
    expect(screen.getByRole("main").textContent).toContain(SAYS.fresh);
  });

  it.each([["who it is", /api\/me/], ["the plan", /api\/(data|start)/]])("opens by itself when Nexus did not answer at first: %s", async (_, address) => {
    broken = address;
    render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/screen"] })} />);
    expect(await screen.findByRole("button", { name: /Try again|Retry/ })).toBeTruthy();
    await pass(31);
    expect(screen.queryByRole("toolbar", { name: SCREEN.title })).toBeNull();
    broken = undefined;
    await pass(31);
    expect(await screen.findByRole("toolbar", { name: SCREEN.title })).toBeTruthy();
  });

  it("holds Ready Now against no older plan while that answer is of another period or is missing", async () => {
    broken = /overview\/board/;
    await open();
    press(SCREEN.pause);
    expect(await screen.findByText(/^stock covers all/)).toBeTruthy();
    expect(screen.queryByText(/than in the plan of/)).toBeNull();
    broken = undefined;
    await pass(31);
    expect(await screen.findByText(/than in the plan of/)).toBeTruthy();
  });

  it("takes an older plan in as soon as it is judged with the materials that are excluded now", async () => {
    const plant = pretend();
    let judged = false;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const answer = await plant(url, init);
      if (judged || !url.startsWith("/api/overview/board?")) return answer;
      const of = (await answer.json()) as Board;
      return Response.json({ ...of, plans: of.plans.slice(-1), pending: true });
    }));
    await open();
    press(SCREEN.pause);
    expect(await screen.findByText(/^stock covers all/)).toBeTruthy();
    judged = true;
    await pass(31);
    expect(await screen.findByText(/than in the plan of/)).toBeTruthy();
  });

  it("says of which months it is, and of which the materials are where those are others", async () => {
    await open("/screen?months=1");
    const main = () => screen.getByRole("main").textContent;
    expect(await screen.findByText("December 2026")).toBeTruthy();
    await waitFor(() => expect(main()).toContain(`(${SAYS.until("February 2027")})`));
    fireEvent.click(screen.getByRole("button", { name: PAGES.critical.label }));
    expect(screen.getByText("December 2026 to February 2027")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: PAGES.plans.label }));
    expect(screen.getByText(SCREEN.each(1))).toBeTruthy();
  });

  it("shows nothing but itself, and is not there before it is released", async () => {
    await open();
    expect(screen.queryByRole("navigation")).toBeNull();
    cleanup();
    vi.stubEnv("VITE_ON", "overview,materials");
    const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/screen"] });
    render(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open the materials" }));
    expect(screen.queryByRole("toolbar", { name: SCREEN.title })).toBeNull();
    await act(() => router.navigate("/overview"));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(screen.queryByRole("button", { name: SCREEN.button })).toBeNull();
  });
});

it("is opened from the first page, with what is chosen there", async () => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/overview?months=3"] });
  render(<RouterProvider router={router} />);
  fireEvent.click(await screen.findByRole("button", { name: SCREEN.button }));
  await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe("/screen?months=3"));
});
