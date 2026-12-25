/** The stories of the pages (StoryCard.tsx): each is told to its end, with the figures of its page, and leads to where it is decided. How they look: e2e/story.spec.ts. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createFormat, HadiProvider } from "hadi-ui";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "./api/call";
import type { Following, What } from "./api/marks";
import type { OrderRow } from "./api/orders";
import { App } from "./App";
import { PAGES } from "./kept";
import { pretend, type Scene } from "./made/server";
import { STORIES } from "./stories";
import { ofFollowing } from "./stories/following";
import type { Of, Tale } from "./stories/kit";
import { chapters } from "./story-of";
import { FOLLOWING_STORY } from "./words/stories";
import { BEATS, DECIDE, STORY } from "./words/story";

const serve = (...scenes: Scene[]) => vi.stubGlobal("fetch", vi.fn(pretend(...scenes)));
beforeEach(() => {
  forget();
  localStorage.clear();
  sessionStorage.clear();
  serve();
  // jsdom has no windows of its own
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return () => router.state.location.pathname + router.state.location.search;
};
const tell = async () => userEvent.click(await screen.findByRole("button", { name: STORY.open }, { timeout: 5000 }));
const card = () => within(document.querySelector<HTMLElement>(".nx-story")!);
const title = () => document.querySelector("#nx-story-title")?.textContent ?? "";
const told = () => waitFor(() => { expect(title()).not.toBe(""); expect(title()).not.toBe(STORY.busy); }, { timeout: 5000 });
const PATHS = Object.keys(STORIES);

describe("the stories", () => {
  it("are one tale: every chapter has a story, and every story a chapter", () => expect(chapters().map((c) => c.path)).toEqual(PATHS));

  it.each(PATHS.flatMap((path) => ([undefined, "one", "empty", "calm", "reads"] as const).map((scene) => [path, scene] as const)))("%s is told to its end, scene %s", async (path, scene) => {
    if (scene) serve(scene);
    open(path);
    await tell();
    await told();
    const heads: string[] = [];
    for (const beat of Object.values(BEATS)) {
      await userEvent.click(card().getByRole("button", { name: beat }));
      const now = title() + document.querySelector("#nx-story-text")!.textContent + document.querySelector(".nx-story")!.textContent;
      expect(now).not.toMatch(/undefined|NaN|null|Infinity|\[object/);
      expect(title()).not.toBe(STORY.failed);
      heads.push(title());
    }
    const ways = document.querySelectorAll(".nx-story-ways :is(a, button)").length;
    expect(heads.at(-1)).toBe(DECIDE.title(ways));
    expect(new Set(heads).size).toBe(4);
  });

  it("has the figures of the page, and its ways lead to as many as they say", async () => {
    const at = open("/orders?months=3");
    await tell();
    await told();
    const [, ready, all] = /^(\d+) of (\d+) orders? can start now$/.exec(title())!;
    const tab = (name: string) => screen.getByRole("tab", { name: new RegExp(`^${name}`), hidden: true }).querySelector("b")!.textContent;
    expect([tab("Ready Now"), tab("All")]).toEqual([ready, all]);
    await userEvent.click(card().getByRole("button", { name: BEATS.decide }));
    const start = card().getByRole("link", { name: /Start (it|them), or say why not/ });
    const many = start.querySelector("b")!.textContent;
    await userEvent.click(start);
    expect(document.querySelector(".nx-story")).toBeNull();
    expect(at()).toBe("/orders?view=ready&start=come&months=3");
    await waitFor(() => expect(tab("Ready Now")).toBe(many));
  });

  it("goes on with the next page, which tells its own by itself, for the same months, and once", async () => {
    const at = open("/orders?months=3");
    await tell();
    await told();
    await userEvent.click(card().getByRole("button", { name: BEATS.decide }));
    await userEvent.click(card().getByRole("button", { name: STORY.on("Shortage Analysis") }));
    await waitFor(() => expect(at()).toBe("/shortages?months=3"));
    await waitFor(() => expect(document.querySelector(".nx-story-head")?.textContent).toContain("Shortage Analysis"), { timeout: 5000 });
    await told();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.querySelector(".nx-story")).toBeNull());
  });

  it("counts what the page under it counts, however its months were chosen", async () => {
    const shown = (name: string) => screen.getByRole("tab", { name: new RegExp(`^${name}`), hidden: true }).querySelector("b")!.textContent!;
    // Shortage Analysis has no range: as many months as reach its end
    expect(chapters()[3]!.href("2027-03.2", "2026-12-25")).toBe("/shortages?months=5");
    for (const at of ["/materials?from=2027-02&months=2", "/materials?by=week&months=2", "/materials?months=6"]) {
      open(at);
      await tell();
      await told();
      const short = title() === "No material runs short" ? "0" : /^([\d,]+) of /.exec(title())![1];
      expect([at, short]).toEqual([at, shown("Runs short")]);
      await userEvent.click(card().getByRole("button", { name: BEATS.decide }));
      const check = card().queryByRole("link", { name: /^\d+\s*Put the files right/ })?.querySelector("b")!.textContent;
      expect([at, check ?? "0"]).toEqual([at, shown("To check")]);
      cleanup();
    }
  });

  it("says that it is of the whole plant while the page is filtered", async () => {
    open("/orders");
    await tell();
    await told();
    expect(screen.queryByText(STORY.whole)).toBeNull();
    cleanup();
    for (const [at, says] of [["/orders?q=X", true], ["/orders?view=data&unconfirmed=1", true], ["/plan?q=OM", true], ["/plan?q=OM&open=OM-0001%7CL", false], ["/materials?view=idle&do=buy", false]] as const) {
      open(at);
      await tell();
      await told();
      expect([at, !!screen.queryByText(STORY.whole)]).toEqual([at, says]);
      cleanup();
    }
  });

  it("goes on by itself when the plan has been worked out, and does not call that a failure", async () => {
    serve("pending");
    open("/orders");
    await tell();
    await waitFor(() => expect(title()).toBe(STORY.working), { timeout: 5000 });
    expect(card().queryByRole("button", { name: STORY.retry })).toBeNull();
  });

  it("leads on Data to the place on the page itself", async () => {
    const at = open("/data");
    await tell();
    await told();
    await userEvent.click(card().getByRole("button", { name: BEATS.decide }));
    await userEvent.click(card().getByRole("button", { name: /right in Odoo/ }));
    expect(document.querySelector(".nx-story")).toBeNull();
    expect(at()).toBe("/data");
    await waitFor(() => expect(document.querySelector('[aria-label="Findings in the files"]')!.closest(".hd-section")!.contains(document.activeElement)).toBe(true));
  });

  it("goes by the keys, and does not run over its ends", async () => {
    open("/overview");
    await tell();
    await told();
    const first = title();
    await userEvent.keyboard("{ArrowLeft}");
    expect(title()).toBe(first);
    await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(title()).toMatch(/decision/);
    await waitFor(() => expect(document.activeElement?.textContent).toBe(STORY.on("MO Readiness")));
  });

  it("follows on Material Plan the material that is open", async () => {
    open("/plan?open=" + encodeURIComponent("OM-0001|L"));
    await tell();
    await told();
    expect(title()).toMatch(/^OM-0001 begins with .* L$/);
  });

  it("says so when the figures do not come, and has no sign without a plan or on a page without a story", async () => {
    const answers = pretend();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (String(url).startsWith("/api/overview/board") ? new Response("{}", { status: 500 }) : answers(url, init))));
    open("/overview");
    await tell();
    await waitFor(() => expect(title()).toBe(STORY.failed), { timeout: 5000 });
    serve();
    await userEvent.click(card().getByRole("button", { name: STORY.retry }));
    await waitFor(() => expect(title()).toMatch(/can start/), { timeout: 5000 });
    expect(document.activeElement?.textContent).toBe(STORY.next);
    cleanup();
    open("/guide");
    await screen.findByRole("heading", { name: /guide/i }, { timeout: 5000 });
    expect(screen.queryByRole("button", { name: STORY.open })).toBeNull();
  });

  it("knows every filter of its page: what is kept in a view, but for the periods, the tab and the shape of the list", () => {
    for (const [page, names] of Object.entries(PAGES)) {
      const { filters = [] } = STORIES[`/${page}`]!;
      const known = typeof filters === "function" ? filters(() => "") : filters;
      expect([page, names.filter((n) => !["view", "show", "by", "from", "months"].includes(n) && !known.includes(n))]).toEqual([page, []]);
    }
  });
});

describe("the story of Following", () => {
  const [ready, short, late] = (["ready", "short", "late"] as const).map((status) => ({ ref: `P/${status}`, status, sec: "", unconfirmed: false }) as OrderRow);
  const became = (row: OrderRow | null, what: What | null, key = row?.ref ?? "P/gone") => ({ key, row, change: what && { what, before: { state: "short", start: null, ready: null }, now: row && { state: row.status, start: null, ready: null } } }) as Following["orders"][number];
  const material = (state: "short" | "enough") => ({ key: "RM-1|KG", row: { code: "RM-1", uom: "KG", name: "Copper", conditions: [state] }, change: null }) as unknown as Following["materials"][number];
  const tale = (orders: Following["orders"], materials: Following["materials"] = [], than: Following["than"] = { cutoff: "2026-12-13" }, why: Following["why"] = null) =>
    ofFollowing.tell({ revision: 7, orders, materials, than, why } satisfies Following, { format: createFormat("en-GB", "latn") } as Of);
  const ways = (t: Tale) => { cleanup(); render(<HadiProvider locale="en-GB"><MemoryRouter>{t.decide.drawn}</MemoryRouter></HadiProvider>); return screen.queryAllByRole("link").map((a) => a.querySelector("strong")!.textContent); };

  it("says go on only with an order that is ready, and what holds only of one that is held", () => {
    expect(ways(tale([became(late!, "better")]))).toEqual([]);
    expect(ways(tale([became(ready!, "better")]))).toEqual(["Go on with P/ready"]);
    expect(ways(tale([became({ ...late!, status: "covered" }, "worse")]))).toEqual([]);
    expect(ways(tale([became(short!, "worse")]))).toEqual(["See what holds P/short"]);
  });
  it("speaks of what is followed: orders, materials alone, what has left the plan, and nothing", () => {
    const { means } = FOLLOWING_STORY;
    expect(tale([became(short!, null), became(ready!, null)]).means.title).toBe("1 of your 2 orders cannot start as planned");
    expect(tale([], [material("short")]).means.title).toBe("1 of your 1 material needs something");
    expect(tale([], [material("enough")]).means.title).toBe(means.none);
    expect(tale([became(null, "gone")]).means.title).toBe(means.gone);
    expect(tale([]).means.title).toBe(means.empty);
  });
  it("says what it is held against, or why it is not", () => {
    const { now } = FOLLOWING_STORY;
    const said = (...of: Parameters<typeof tale>) => { const { title, text } = tale(...of).now; return [title, text]; };
    expect(said([became(short!, "worse")])).toEqual(["1 of them is not as before, and 1 got worse", "Held against the files of 13 Dec 2026."]);
    expect(said([became(short!, null)], [], null, "none")).toEqual([now.none, now.noneText]);
    expect(said([became(short!, null)], [], null, "pending")).toEqual([now.none, now.pending]);
    expect(said([became(short!, null)], [], null, "never")).toEqual([now.none, now.never]);
    expect(said([])).toEqual([now.empty, now.emptyText]);
  });
});
