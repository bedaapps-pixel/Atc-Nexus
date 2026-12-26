/** My dashboard (T132): what is put there, arranged, shown and taken back is what the server gets, and every figure leads to the very rows it counted. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { forget } from "../api/call";
import { cardsOf, type Card, type Row } from "../dashboard";
import { Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { choicesOf, choose } from "../test-choose";
import { READY } from "../words/dashboard";

/** The small pictures of the ready cards are asked for apart. */
type Asked = { cards: { of: unknown; kind: string }[]; slicers?: Record<string, string[]>; over?: string[]; brief?: boolean };
type Sent = { rows: Row[]; slicers: string[]; version: number };
const asked: { url: string; body?: Record<string, unknown> }[] = [];
let refuse: ((url: string, body?: unknown) => Response | null) | null = null;
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : undefined;
    const no = refuse?.(url, body);
    if (no) return Promise.resolve(no);
    asked.push({ url, body });
    return answer(url, init);
  }));
};
beforeEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked.length = 0;
  refuse = null;
  serve("board");
});
const open = async (at = "/overview?view=mine") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  await waitFor(() => expect(document.querySelector(".nx-mine")).not.toBeNull(), { timeout: 5000 });
  return router;
};
const card = (name: string | RegExp) => screen.findByRole("region", { name });
const kept = () => asked.filter((a) => a.url === "/api/dashboard" && a.body).map((a) => a.body as unknown as Sent);
const looks = () => asked.filter((a) => a.url.startsWith("/api/dashboard/look")).map((a) => a.body as unknown as Asked).filter((a) => !a.brief);
const names = (rows: Row[]) => rows.map((r) => r.cards.map((c) => c.id));
const press = async (name: string | RegExp, within_?: HTMLElement) => userEvent.click(await (within_ ? within(within_) : screen).findByRole("button", { name }));
const inMenu = async (of: string, what: string) => {
  await press(`${of}: more`);
  await userEvent.click(await screen.findByRole("menuitem", { name: what }));
};

describe("what stands on it", () => {
  it("begins empty, with every ready card to be put in, and one press puts it there", async () => {
    serve();
    await open();
    expect(await screen.findAllByRole("button", { name: /^Put in/ })).toHaveLength(Object.keys(READY).length);
    await press(/^Put in ?Ready Now/);
    const { rows, version } = (await waitFor(() => { expect(kept()).toHaveLength(1); return kept(); }))[0]!;
    expect([version, cardsOf(rows).map(({ of, kind, title, span }) => ({ of, kind, title, span }))]).toEqual([0, [{ of: "ready", kind: "figure", title: "", span: 12 }]]);
    const ready = new Plant().list(6, 1).rows.filter((r) => r.status === "ready").length;
    await waitFor(async () => expect((await card("Ready Now")).querySelector("strong")!.textContent).toBe(String(ready)));
    // Undo is the page sending what stood before: nothing.
    await press("Undo");
    await waitFor(() => expect(kept().at(-1)).toEqual({ rows: [], slicers: [], version: 1 }));
    expect(await screen.findByRole("button", { name: /^Put in ?Ready Now/ })).toBeTruthy();
  });
  it("asks for the cards once, and each figure opens the rows it counted", async () => {
    await open();
    const rows = new Plant().list(6, 1).rows;
    const starts = await card("Orders by the month they start");
    expect((await within(starts).findByRole("link")).textContent).toBe(`See ${rows.length} orders`);
    expect(looks()).toHaveLength(1);
    const href = (name: string, link: RegExp) => card(name).then((c) => within(c).getByRole("link", { name: link }).getAttribute("href"));
    expect(await href("Ready Now", /^\d/)).toBe("/orders?view=ready&months=6");
    expect(await href("Uncovered Shortage", /^\d/)).toBe("/orders?view=short&months=6");
    expect(await href("Orders by product group", /^Power/)).toBe("/orders?view=all&months=6&group=Power+transformers");
    expect(await href("Late delivery lines by supplier", /^Norrvik/)).toMatch(/^\/procurement\?.*supplier/);
  });
  it("a chart over dates is gone into, asks for that one alone, and comes out again (A146)", async () => {
    await open();
    const starts = within(await card("Orders by the month they start"));
    await starts.findByRole("button", { name: "All 6 months" });
    const bars = () => starts.getAllByRole("button", { name: /: Ready Now / });
    const months = bars().length;
    await userEvent.click(starts.getByRole("button", { name: "Into this time" }));
    await waitFor(() => expect(looks()).toHaveLength(2));
    expect(looks()[1]).toMatchObject({ cards: [{ of: "starts", kind: "bars" }], near: { months: 4, by: "half" } });
    // Nothing stands behind a half month, so it is no button any more; and the way to all orders stays.
    await waitFor(() => expect(starts.getAllByRole("img", { name: /^(1–15|16–\d+) \w+: Ready Now / })).toHaveLength(8));
    expect(starts.getByRole("link").textContent).toMatch(/^See \d+ orders$/);
    await userEvent.click(starts.getByRole("button", { name: "Back out" }));
    await waitFor(() => expect(bars()).toHaveLength(months));
    expect(looks()).toHaveLength(2);
    const below = within(await card("Materials below zero, week by week"));
    await userEvent.click(await below.findByRole("button", { name: "Into this time" }));
    await waitFor(() => expect(below.getAllByRole("listitem").map((x) => x.textContent)).toContain("Days"));
    expect(looks()).toHaveLength(2); // it is read where Week by week reads it
  });
  it("of other choices no half month stays when the right ones do not come, and none is asked for before the card itself", async () => {
    await open();
    const starts = within(await card("Orders by the month they start"));
    const halves = () => starts.queryAllByRole("img", { name: /^(1–15|16–\d+) \w+: / });
    await userEvent.click(await starts.findByRole("button", { name: "Into this time" }));
    await waitFor(() => expect(halves()).toHaveLength(8));
    refuse = (url, body) => (url.startsWith("/api/dashboard/look") && "near" in (body as object) ? new Response(JSON.stringify({ code: "fault", message: "No" }), { status: 500 }) : null);
    await choose(screen.getByRole("combobox", { name: "Product group" }), "Power transformers");
    expect((await starts.findByRole("alert", undefined, { timeout: 3000 })).textContent).toContain("The figures could not be read");
    // Its months stand there, under the choice that is on.
    expect(halves()).toHaveLength(0);
    expect(starts.getByRole("button", { name: /^Feb: / })).toBeTruthy();
    refuse = null;
    asked.length = 0;
    await userEvent.click(starts.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(halves()).toHaveLength(8));
    expect(looks()).toMatchObject([{ near: { by: "half" }, slicers: { group: ["Power transformers"] } }]);
    // The next choice: first the card, then its half months.
    asked.length = 0;
    await choose(screen.getByRole("combobox", { name: "State" }), "Ready Now");
    await waitFor(() => expect(looks().map((a) => "near" in a)).toEqual([false, true]), { timeout: 3000 });
  });
  it("of other months no figure of the weeks stays when the right ones do not come, and the card asks again", async () => {
    await open();
    const below = within(await card("Materials below zero, week by week"));
    await userEvent.click(await below.findByRole("button", { name: "Into this time" }));
    await waitFor(() => expect(below.getAllByRole("listitem").map((x) => x.textContent)).toContain("Days"));
    refuse = (url) => (url.startsWith("/api/overview/weeks") ? new Response(JSON.stringify({ code: "fault", message: "No" }), { status: 500 }) : null);
    await userEvent.click(screen.getByRole("radio", { name: "3 months" }));
    const again = await below.findByRole("button", { name: "Try again" });
    expect(below.queryAllByRole("img")).toHaveLength(0);
    refuse = null;
    await userEvent.click(again);
    await waitFor(() => expect(below.queryAllByRole("img").length).toBeGreaterThan(0));
    expect(below.queryByRole("button", { name: "Try again" })).toBeNull();
  });
  it("says so when a step could not be read, and what stood there stays", async () => {
    refuse = (url, body) => (url.startsWith("/api/dashboard/look") && "near" in (body as object) ? new Response(JSON.stringify({ code: "fault", message: "No" }), { status: 500 }) : null);
    await open();
    const starts = within(await card("Orders by the month they start"));
    await userEvent.click(await starts.findByRole("button", { name: "Into this time" }));
    expect((await starts.findByRole("alert")).textContent).toContain("The figures could not be read");
    expect(starts.getAllByRole("button", { name: /^Feb: Ready Now / })).toHaveLength(1);
    refuse = () => null;
    await userEvent.click(starts.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(starts.getAllByRole("img", { name: /–15 \w+: Ready Now / }).length).toBeGreaterThan(0));
    expect(starts.queryByRole("alert")).toBeNull();
  });
  it("has a table with exactly the columns that were asked for, which is searched like any other", async () => {
    // As many lines are drawn as the window has room for.
    vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(600);
    await open();
    const table = within(await card("Late orders and their deliveries"));
    await waitFor(() => expect(table.getAllByRole("columnheader").map((h) => h.textContent?.trim().split(/\s{2}|Sort/)[0])).toHaveLength(4));
    const line = await waitFor(() => {
      const found = table.getAllByRole("row").find((r) => within(r).queryAllByRole("link").length);
      expect(found).toBeTruthy();
      return found!;
    });
    expect(within(line).getAllByRole("link")).toHaveLength(3);
    const code = within(line).getAllByRole("link")[1]!.textContent!;
    await userEvent.type(table.getByRole("searchbox", { name: "Search this table" }), code);
    await waitFor(() => expect(table.getAllByRole("row").slice(1).every((r) => r.textContent!.includes(code))).toBe(true));
  });
  it("says when a card cannot be worked out, and the others stand", async () => {
    refuse = (url, body) => {
      if (!url.startsWith("/api/dashboard/look")) return null;
      const { cards } = body as { cards: Card[] };
      return new Response(JSON.stringify({ revision: 7, choices: { supplier: [], group: [], state: [], month: [] }, cards: cards.map((c) => (c.of === "ready" ? { refused: "This card is not in this version of Nexus." } : { orders: null })) }));
    };
    await open();
    const ready = await card("Ready Now");
    await waitFor(() => expect(ready.textContent).toContain("not in this version of Nexus")); // the card is there before what it says
    expect(await card("Orders by product group")).toBeTruthy();
  });
  it("what is refused for the moment is asked again, by its button or with the next change", async () => {
    let no = true;
    refuse = (url, body) => {
      if (!no || !url.startsWith("/api/dashboard/look")) return null;
      const { cards } = body as { cards: Card[] };
      return new Response(JSON.stringify({ choices: { supplier: [], group: [], state: [], month: [] }, cards: cards.map((c) => (c.of === "ready" ? { refused: "Wait a moment.", again: true } : { orders: null })) }));
    };
    await open();
    const ready = await card("Ready Now");
    await waitFor(() => expect(ready.textContent).toContain("Wait a moment."));
    no = false;
    await press("Try again", ready);
    await waitFor(() => expect(ready.textContent).not.toContain("Wait a moment."));
    expect(looks().at(-1)!.cards.map((c) => c.of)).toEqual(["ready"]);
  });
  it("waits for what was asked before without a word", async () => {
    let times = 0;
    refuse = (url) => (url.startsWith("/api/dashboard/look") && times++ === 0 ? new Response(JSON.stringify({ code: "wait", message: "Still at it." }), { status: 429, headers: { "Content-Type": "application/json" } }) : null);
    await open();
    const ready = await card("Ready Now");
    await waitFor(() => expect(within(ready).getByRole("link")).toBeTruthy(), { timeout: 4000 });
    expect(times).toBeGreaterThan(1);
  });
  it("what Ask AI puts there is seen also when another chat was opened meanwhile", async () => {
    await open();
    await card("Ready Now");
    await press("Ask AI for one");
    const side = within(await screen.findByRole("complementary", { name: "Ask AI" }));
    await userEvent.type(side.getByRole("textbox"), "Put late delivery lines by supplier on my dashboard{Enter}");
    await side.findByRole("button", { name: "Stop" });
    await userEvent.click(side.getByRole("button", { name: "New chat" }));
    expect(screen.getAllByRole("region", { name: "Late delivery lines by supplier" })).toHaveLength(1);
    await waitFor(() => expect(screen.getAllByRole("region", { name: "Late delivery lines by supplier" })).toHaveLength(2), { timeout: 9000 });
  }, 15000);
});

describe("the slicers", () => {
  it("filter every card together, say which card they do not touch, and stand in the address", async () => {
    const router = await open();
    const slicers = within(await screen.findByRole("group", { name: "Slicers" }));
    await waitFor(async () => expect((await choicesOf(slicers.getByRole("combobox", { name: "Product group" }))).length).toBeGreaterThan(2));
    await choose(slicers.getByRole("combobox", { name: "Product group" }), "Power transformers");
    await waitFor(() => expect(looks().at(-1)!.slicers).toEqual({ group: ["Power transformers"] }));
    expect(new URLSearchParams(router.state.location.search).get("by-group")).toBe("Power transformers");
    const some = new Plant().list(6, 1).rows.filter((r) => r.group === "Power transformers");
    await waitFor(async () => expect((await card("Ready Now")).textContent).toContain(`${some.filter((r) => r.status === "ready").length}`));
    await waitFor(async () => expect((await card("Ready Now")).textContent).toContain(`of ${some.length} orders`));
    expect((await card("Late delivery lines")).textContent).toContain("Not by product group");
    expect((await card("Orders by product group")).textContent).not.toContain("Not by");
    // The way keeps what was chosen.
    expect(within(await card("Ready Now")).getByRole("link").getAttribute("href")).toBe("/orders?view=ready&months=6&group=Power+transformers");
    await press("Clear");
    await waitFor(() => expect(looks().at(-1)!.slicers).toEqual({}));
  });
  it("are put on and taken off, and one that is taken off chooses nothing any more", async () => {
    const router = await open("/overview?view=mine&by-supplier=Norrvik+Steel");
    await press("Arrange");
    await press("Take off the slicer Supplier");
    await waitFor(() => expect(kept().at(-1)!.slicers).toEqual(["group", "state", "month"]));
    expect(new URLSearchParams(router.state.location.search).has("by-supplier")).toBe(false);
    await press("Add a slicer");
    await userEvent.click(await screen.findByRole("menuitem", { name: "Supplier" }));
    await waitFor(() => expect(kept().at(-1)!.slicers).toEqual(["group", "state", "month", "supplier"]));
  });
});

describe("what is downloaded", () => {
  it("is what was not there yet: a card that is turned, taken off or brought back asks for nothing, and one that is put on for itself alone", async () => {
    await open();
    await within(await card("Orders by the month they start")).findByRole("link");
    expect(looks().map((l) => [l.cards.length, l.over])).toEqual([[8, ["supplier", "group", "state", "month"]]]);
    await inMenu("Late delivery lines by supplier", "Bars");
    await waitFor(() => expect(kept()).toHaveLength(1));
    await inMenu("Uncovered Shortage", "Take off");
    await waitFor(() => expect(kept()).toHaveLength(2));
    await press("Undo");
    await waitFor(() => expect(kept()).toHaveLength(3));
    expect((await card("Uncovered Shortage")).querySelector("strong")).not.toBeNull();
    expect(looks()).toHaveLength(1);
    await press("Arrange");
    await press(/^Put in ?Materials to buy/);
    await waitFor(() => expect(looks()).toHaveLength(2));
    expect(looks()[1]).toMatchObject({ cards: [{ of: "buy", kind: "list" }], over: [] });
    await press("Done");
    await press("Arrange");
    expect(asked.filter((a) => a.body?.brief)).toHaveLength(1);
  });
  it("is asked once for several ticks that follow each other, and the board of all orders only for a card that is drawn of it", async () => {
    await open();
    const slicers = within(await screen.findByRole("group", { name: "Slicers" }));
    await waitFor(async () => expect((await choicesOf(slicers.getByRole("combobox", { name: "Product group" }))).length).toBeGreaterThan(2));
    const before = looks().length;
    await choose(slicers.getByRole("combobox", { name: "Product group" }), "Power transformers", "Compact substations");
    await waitFor(() => expect(looks()).toHaveLength(before + 1));
    expect(looks().at(-1)).toMatchObject({ slicers: { group: ["Power transformers", "Compact substations"].toSorted() }, over: [] });
    const boards = () => asked.filter((a) => a.url.startsWith("/api/overview/board"));
    expect(boards()).toHaveLength(0);
    await userEvent.keyboard("{Escape}");
    await press("Arrange");
    await press(/^Put in ?What one answer/);
    await waitFor(() => expect(boards()).toHaveLength(1));
    expect(await within(await card("What one answer would free")).findByRole("list")).toBeTruthy();
  });
});

describe("arranging without a pointer", () => {
  it("moves, turns, widens and takes off from the menu of a card, and each is sent in its turn", async () => {
    await open();
    await inMenu("Late delivery lines by supplier", "Bars");
    await waitFor(() => expect(cardsOf(kept().at(-1)!.rows).find((c) => c.id === "late")!.kind).toBe("bars"));
    await inMenu("Late delivery lines by supplier", "Wider");
    await waitFor(() => expect(kept().at(-1)!.rows[1]!.cards.map((c) => c.span)).toEqual([6, 6]));
    await inMenu("Uncovered Shortage", "Take off");
    await waitFor(() => expect(names(kept().at(-1)!.rows)[0]).toEqual(["ready", "late_lines"]));
    expect(kept().map((k) => k.version)).toEqual([1, 2, 3]);
    await inMenu("Ready Now", "Move down");
    await waitFor(() => expect(names(kept().at(-1)!.rows)).not.toEqual(names(kept().at(-2)!.rows)));
  });
  it("shows the dashboard as it is now when another window changed it, and says so", async () => {
    await open();
    await card("Ready Now");
    refuse = (url, body) =>
      url === "/api/dashboard" && body
        ? new Response(JSON.stringify({ code: "changed", message: "Your dashboard was changed in another window, so nothing was saved. You see it as it is now.", dashboard: { rows: [{ high: 136, cards: [{ id: "x", of: "short", kind: "figure", title: "", span: 12 }] }], slicers: [], version: 9, shownTo: [], others: [] } }), { status: 409 })
        : null;
    await inMenu("Ready Now", "Take off");
    expect(await screen.findByText(/changed in another window/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Ready Now" })).toBeNull();
    expect(await card("Uncovered Shortage")).toBeTruthy();
    refuse = null;
  });
  it("keeps what was changed when it could not be saved, and sends it again", async () => {
    await open();
    await card("Ready Now");
    refuse = (url, body) => (url === "/api/dashboard" && body ? new Response(JSON.stringify({ code: "fault", message: "It did not work." }), { status: 500 }) : null);
    await inMenu("Ready Now", "Take off");
    expect(await screen.findByText(/Not saved. It did not work./)).toBeTruthy();
    expect(document.querySelector("[data-unsaved]")).toBeTruthy(); // so the page is not loaded again under it
    refuse = null;
    await press("Try again");
    await waitFor(() => expect(names(kept().at(-1)!.rows)[0]).toEqual(["short", "late_lines"]));
    await waitFor(() => expect(screen.queryByText(/Not saved/)).toBeNull());
  });
});

describe("nothing that was changed is lost", () => {
  const changed = (dashboard: object) => new Response(JSON.stringify({ code: "changed", message: "Your dashboard was changed in another window, so nothing was saved. You see it as it is now.", dashboard: { shownTo: [], others: [], ...dashboard } }), { status: 409 });
  const saves = (url: string, body?: unknown) => url === "/api/dashboard" && !!body;
  it("another window was before me: mine is one Undo away", async () => {
    await open();
    await card("Ready Now");
    refuse = (url, body) => (saves(url, body) ? changed({ rows: [{ high: 136, cards: [{ id: "x", of: "short", kind: "figure", title: "", span: 12 }] }], slicers: [], version: 1 }) : null);
    await inMenu("Ready Now", "Take off");
    expect(await screen.findByText(/changed in another window/)).toBeTruthy();
    refuse = null;
    await press("Undo");
    await waitFor(() => expect(names(kept().at(-1)!.rows)[0]).toEqual(["short", "late_lines"]));
  });
  it("only the answer was lost: what stands there is what I had sent, and nothing is said", async () => {
    await open();
    await card("Ready Now");
    refuse = (url, body) => (saves(url, body) ? changed({ ...(body as Sent), version: 9 }) : null);
    await inMenu("Ready Now", "Take off");
    await waitFor(() => expect(screen.queryByRole("region", { name: "Ready Now" })).toBeNull());
    const versions: number[] = [];
    refuse = (url, body) => {
      if (!saves(url, body)) return null;
      versions.push((body as Sent).version);
      return new Response(JSON.stringify({ ...(body as Sent), version: 10, shownTo: [], others: [] }));
    };
    await inMenu("Uncovered Shortage", "Take off");
    await waitFor(() => expect(versions).toEqual([9]));
    expect(screen.queryByText(/changed in another window/)).toBeNull();
  });
  it("it was shown to somebody in another window: this one sees to whom before it gives or takes", async () => {
    await open();
    await card("Ready Now");
    refuse = (url) => (url === "/api/dashboard/show" ? changed({ rows: [{ high: 136, cards: [{ id: "x", of: "short", kind: "figure", title: "", span: 12 }] }], slicers: [], version: 9, shownTo: [2, 3] }) : null);
    await press("Share");
    await userEvent.click(await screen.findByRole("checkbox", { name: /Omar Planner/ }));
    expect(await screen.findByRole("button", { name: "Shared with 2", hidden: true })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Ready Now", hidden: true })).toBeNull();
  });
  it("one that is emptied says who still sees it, and can be taken back", async () => {
    serve();
    await open();
    await press(/^Put in ?Ready Now/);
    await press("Share");
    await userEvent.click(await screen.findByRole("checkbox", { name: /Omar Planner/ }));
    expect(await screen.findByRole("button", { name: "Shared with 1", hidden: true })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await inMenu("Ready Now", "Take off");
    await press("Shared with 1");
    await userEvent.click(await screen.findByRole("checkbox", { name: /Omar Planner/ }));
    await waitFor(() => expect(asked.filter((a) => a.url === "/api/dashboard/show").at(-1)!.body).toEqual({ who: [], version: 3 }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Shared? ?w?/, hidden: true })).toBeNull());
  });
});

describe("when the figures do not come", () => {
  it("those of other choices do not stand under the new ones, and nothing leads on from them", async () => {
    await open();
    const ready = async () => card("Ready Now");
    await waitFor(async () => expect((await ready()).querySelector(".nx-figure")).not.toBeNull());
    refuse = (url) => (url.startsWith("/api/dashboard/look") ? new Response(JSON.stringify({ code: "fault", message: "It did not work." }), { status: 500 }) : null);
    const slicers = within(await screen.findByRole("group", { name: "Slicers" }));
    await choose(slicers.getByRole("combobox", { name: "Product group" }), "Power transformers");
    await waitFor(async () => expect((await ready()).textContent).toContain("The figures could not be read"));
    expect((await ready()).querySelector(".nx-figure")).toBeNull();
    expect(within(await ready()).queryByRole("link")).toBeNull();
    expect(await screen.findByText(/It did not work/)).toBeTruthy();
    refuse = null;
    await userEvent.keyboard("{Escape}");
    await press("Try again");
    await waitFor(async () => expect((await ready()).querySelector(".nx-figure")).not.toBeNull());
  });
  it("one month is asked for, and the cards of the materials cover the three of the first page", async () => {
    await open("/overview?view=mine&months=1");
    await card("Ready Now");
    await waitFor(() => expect(looks()).toHaveLength(1));
    expect(looks()[0]).toMatchObject({ months: 1, materials: 3 });
  });
});

describe("shown to colleagues", () => {
  it("each tick is sent with everybody who may look, and the press says how many", async () => {
    await open();
    await press("Share");
    await userEvent.click(await screen.findByRole("checkbox", { name: /Omar Planner/ }));
    await waitFor(() => expect(asked.at(-1)).toMatchObject({ url: "/api/dashboard/show", body: { who: [2], version: 1 } }));
    expect(await screen.findByRole("button", { name: "Shared with 1", hidden: true })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /Ann Planner/ })).toBeNull(); // oneself
  });
  it("that of a colleague is looked at: nothing on it can be changed, and it can be copied", async () => {
    await open("/overview?view=mine&of=2");
    expect(await screen.findByText(/Omar Planner shows it to you/)).toBeTruthy();
    await card("Materials to buy");
    for (const name of [/^Arrange/, /^Share/, /: more$/, /^Take off/]) expect(screen.queryByRole("button", { name })).toBeNull();
    // It takes the place of one's own, so it asks first.
    await press("Copy it to mine");
    await press("Cancel", await screen.findByRole("alertdialog"));
    expect(kept()).toHaveLength(0);
    await press("Copy it to mine");
    await press("Replace mine", await screen.findByRole("alertdialog"));
    await waitFor(() => expect(names(kept().at(-1)!.rows)).toEqual([["o1", "o2"], ["o3", "o4"], ["o5"], ["o6"]]));
    expect(await screen.findByRole("button", { name: "Arrange" })).toBeTruthy();
  });
  it("says so when it is not shown any more", async () => {
    await open("/overview?view=mine&of=77");
    expect(await screen.findByText(/not shown to you, or not any more/)).toBeTruthy();
    expect(await screen.findByRole("combobox", { name: "Whose dashboard" })).toBeTruthy();
  });
});

it("offers to ask only where Ask AI has the tools for it", async () => {
  await open();
  expect(await screen.findByRole("button", { name: "Ask AI for one" })).toBeTruthy();
  cleanup();
  vi.stubEnv("VITE_ON", "overview,orders,procurement,plan,shortages,team,assistant");
  await open();
  await card("Ready Now");
  expect(screen.queryByRole("button", { name: "Ask AI for one" })).toBeNull();
});
