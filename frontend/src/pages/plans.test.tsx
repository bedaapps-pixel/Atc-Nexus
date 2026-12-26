/** “Earlier plans” of Shortage Analysis (T142), on the made-up plant: the slider, the list under it, the panel and the file. */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import type { Plans } from "../api/plans";
import { App } from "../App";
import { pretend, type Scene } from "../made/server";
import { moveOf, stepsOf, type Move } from "../plans";
import { inList } from "../quantity";
import { choose } from "../test-choose";
import { NO_FILTERS } from "../words";
import { EMPTY, HEADS, MOVE, PANEL, STRIP, TABS, VIEW } from "../words/plans";

const asked: { path: string; body?: Record<string, unknown> }[] = [];
const serve = (...scenes: Scene[]) => {
  const plant = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ path: url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return plant(url, init);
  }));
  return plant;
};
let said: Plans;
beforeEach(async () => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "shortages,plans,excel");
  URL.createObjectURL = () => "blob:made";
  URL.revokeObjectURL = () => undefined;
  forget();
  localStorage.clear();
  said = (await (await serve()("/api/shortages/plans?revision=7&months=6")).json()) as Plans;
  asked.length = 0;
});
const open = (at = "/shortages?view=plans") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const table = (of: string = TABS.all) => screen.findByRole("table", { name: `Shortages, ${of}` });
const rows = async (of?: string) => within(await table(of)).getAllByRole("row").slice(1);
const cells = (row: HTMLElement) => [...row.querySelectorAll("th, td")].map((c) => c.textContent);
const tab = (name: string) => screen.findByRole("tab", { name: new RegExp(`^${name}`) });
const slider = () => screen.findByRole<HTMLInputElement>("slider", { name: STRIP.slide });
const under = (move: Move, at: number) => said.rows.filter((r) => moveOf(r, at) === move);
const last = () => said.plans.length - 1;

describe("Earlier plans", () => {
  it("is the second view of the page, and what is searched for goes along", async () => {
    const router = open("/shortages?q=wire&action=purchase");
    await userEvent.click(await screen.findByRole("radio", { name: VIEW.plans }));
    await slider();
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ view: "plans", q: "wire" });
    await userEvent.click(screen.getByRole("radio", { name: VIEW.now }));
    await screen.findByRole("table", { name: "Shortage Analysis" });
    expect(router.state.location.search).toBe("?q=wire");
  });

  it("begins with the plan in use, and says what it brought", async () => {
    open();
    expect((await slider()).valueAsNumber).toBe(last());
    const strip = screen.getByRole("region", { name: new RegExp(`^${said.plans[last()]!.short} `) });
    const steps = stepsOf(said);
    expect(within(strip).getByText(STRIP.trend(said.plans[0]!.short, said.plans[last()]!.short, said.plans.length, String))).toBeTruthy();
    expect(strip.textContent).toContain(STRIP.inUse);
    expect((await tab(TABS.all)).textContent).toBe(`${TABS.all}${said.plans[last()]!.short}`);
    expect((await tab(MOVE.new.label)).textContent).toBe(`${MOVE.new.label}${steps[last()]!.fresh}`);
    expect((await tab(MOVE.solved.label)).textContent).toBe(`${MOVE.solved.label}${steps[last()]!.solved}`);
  });

  it("shows another plan when the slider is moved, in the address too, and counts every step of a quick hand", async () => {
    const router = open();
    const one = await slider();
    fireEvent.change(one, { target: { value: "4" } });
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get("plan")).toBe(said.plans[4]!.publishedAt));
    await waitFor(async () => expect((await tab(TABS.all)).textContent).toBe(`${TABS.all}${said.plans[4]!.short}`));
    const earlier = screen.getByRole("button", { name: STRIP.earlier });
    fireEvent.click(earlier);
    fireEvent.click(earlier);
    fireEvent.click(earlier);
    expect(one.valueAsNumber).toBe(1);
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get("plan")).toBe(said.plans[1]!.publishedAt));
    fireEvent.change(one, { target: { value: String(last()) } });
    await waitFor(() => expect(router.state.location.search).toBe("?view=plans"));
  });

  it("lists what was new, worse, better or solved in the chosen plan, with the figures of both", async () => {
    const moves = ["worse", "better", "solved"] as const;
    const at = said.plans.findIndex((_, i) => i && moves.every((m) => under(m, i).length));
    open(`/shortages?view=plans&plan=${encodeURIComponent(said.plans[at]!.publishedAt)}`);
    for (const move of moves) {
      await userEvent.click(await tab(MOVE[move].label));
      const mine = under(move, at);
      const drawn = await rows(MOVE[move].label);
      expect(drawn).toHaveLength(mine.length);
      const heads = within(await table(MOVE[move].label)).getAllByRole("columnheader").map((h) => h.textContent);
      const [now, before] = [heads.findIndex((h) => h!.startsWith(HEADS.shortage)), heads.findIndex((h) => h!.startsWith(HEADS.before))];
      for (const r of drawn.map(cells)) {
        const row = mine.find((x) => x.code === r[0])!;
        expect([r[now], r[before]]).toEqual([inList(row.shortage[at]), inList(row.shortage[at - 1])]);
      }
    }
  });

  it("asks the oldest plan for no plan before it", async () => {
    open(`/shortages?view=plans&plan=${encodeURIComponent(said.plans[0]!.publishedAt)}`);
    expect(await screen.findByText(STRIP.oldest)).toBeTruthy();
    expect(screen.queryByRole("tab", { name: new RegExp(`^${MOVE.new.label}`) })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: STRIP.earlier }).disabled).toBe(true);
    expect(within(await table()).queryByRole("columnheader", { name: new RegExp(HEADS.before) })).toBeNull();
  });

  it("falls back to all that is short where the plan has nothing of the chosen kind, and finds it again", async () => {
    open("/shortages?view=plans&moved=new");
    await table(MOVE.new.label);
    fireEvent.change(await slider(), { target: { value: "0" } });
    expect(await rows()).toHaveLength(said.plans[0]!.short);
    fireEvent.change(await slider(), { target: { value: String(last()) } });
    expect(await table(MOVE.new.label)).toBeTruthy();
  });

  it("stays with what was chosen when a search leaves none of it", async () => {
    const name = MOVE.unknown.label;
    open("/shortages?view=plans&moved=unknown");
    const all = await rows(name);
    expect(all).toHaveLength(under("unknown", last()).length);
    await userEvent.type(screen.getByRole("searchbox", { name: "Search the materials" }), "no such thing");
    expect(await screen.findByText("No material fits")).toBeTruthy();
    expect((await tab(name)).getAttribute("aria-selected")).toBe("true");
  });

  it("does not ask again for a plan that cannot be judged any more", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const plant = serve();
      let times = 0;
      vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        const answer = await plant(url, init);
        if (!url.startsWith("/api/shortages/plans?")) return answer;
        times += 1;
        const of = (await answer.json()) as Plans;
        return Response.json({ ...of, plans: of.plans.map((p) => ({ ...p, orders: null, pending: false })) });
      }));
      open();
      await slider();
      await vi.advanceTimersByTimeAsync(95_000);
      expect(times).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks again while the orders of a plan are still being judged, and does not keep that answer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const plant = serve();
      let judged = false;
      vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
        const answer = await plant(url, init);
        if (judged || !url.startsWith("/api/shortages/plans?")) return answer;
        const of = (await answer.json()) as Plans;
        return Response.json({ ...of, plans: of.plans.map((p, i) => (i < last() ? { ...p, orders: null, pending: true } : p)) });
      }));
      open(`/shortages?view=plans&plan=${encodeURIComponent(said.plans[3]!.publishedAt)}`);
      await slider();
      const { short, all } = said.plans[3]!.orders!;
      expect(screen.queryByText(new RegExp(`^${short} of ${all} orders`))).toBeNull();
      judged = true;
      await vi.advanceTimersByTimeAsync(31_000);
      expect(await screen.findByText(new RegExp(`^${short} of ${all} orders`))).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("plays from the oldest plan to the one in use, and stops there", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      open();
      const one = await slider();
      fireEvent.click(screen.getByRole("button", { name: STRIP.play }));
      expect(one.valueAsNumber).toBe(0);
      for (let i = 1; i <= last(); i++) {
        await vi.advanceTimersByTimeAsync(1600);
        await waitFor(() => expect(one.valueAsNumber).toBe(i));
      }
      expect(await screen.findByRole("button", { name: STRIP.play })).toBeTruthy();
      await vi.advanceTimersByTimeAsync(5000);
      expect(one.valueAsNumber).toBe(last());
    } finally {
      vi.useRealTimers();
    }
  });

  it("opens one material over all the plans, also one that nobody asks for any more", async () => {
    const gone = said.rows.find((r) => r.code === "CW-0315")!;
    open(`/shortages?view=plans&open=${encodeURIComponent(`${gone.code}|${gone.uom}`)}`);
    const panel = within(await screen.findByRole("complementary"));
    const why = within(await panel.findByRole("region", { name: PANEL.why })).getAllByRole("row").slice(1);
    expect(why).toHaveLength(said.plans.length);
    expect(why[0]!.textContent).toContain(PANEL.notAsked); // the newest on top
    expect(why.at(-1)!.textContent).toContain(inList(gone.shortage[0]));
  });

  it("writes into the file what stands in the list, and says which plan and which tab", async () => {
    open(`/shortages?view=plans&moved=solved`);
    await rows(MOVE.solved.label);
    await userEvent.click(await screen.findByRole("button", { name: /Excel|Export/ }));
    await waitFor(() => expect(asked.some((a) => a.path === "/api/shortages/plans.xlsx")).toBe(true));
    const { body } = asked.find((a) => a.path === "/api/shortages/plans.xlsx")!;
    expect(new Set((body!.rows as string[][]).map((r) => r.join()))).toEqual(new Set(under("solved", last()).map((r) => `${r.code},${r.uom}`)));
    expect(body).toMatchObject({ revision: said.revision, months: 6 });
    expect(body!.shown).toContain(MOVE.solved.label);
  });

  it("keeps a category, and says so when nothing fits", async () => {
    const router = open();
    await table();
    await choose(screen.getByRole("combobox", { name: "Category" }), "Consumables");
    await waitFor(async () => expect(await rows()).toHaveLength(said.rows.filter((r) => r.category === "Consumables" && r.shortage.at(-1)).length || 1));
    const second = said.rows.find((r) => r.category !== "Consumables" && r.shortage.at(-1))!.category;
    await choose(screen.getByRole("combobox", { name: "Category" }), "Consumables", second);
    await waitFor(async () => expect(await rows()).toHaveLength(said.rows.filter((r) => ["Consumables", second].includes(r.category) && r.shortage.at(-1)).length));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search the materials" }), "no such thing");
    await userEvent.click(await screen.findByRole("button", { name: NO_FILTERS }));
    await waitFor(() => expect(router.state.location.search).toBe("?view=plans"));
  });

  it("tells whoever has a first plan that there is none before it, without a slider or a file", async () => {
    serve("alone");
    open();
    expect(await screen.findByText(EMPTY.first)).toBeTruthy();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByRole("button", { name: /Excel|Export/ })).toBeNull();
  });

  it("is not there before it is released", async () => {
    vi.stubEnv("VITE_ON", "shortages");
    open();
    await screen.findByRole("table", { name: "Shortage Analysis" });
    expect(screen.queryByRole("radio", { name: VIEW.plans })).toBeNull();
  });
});
