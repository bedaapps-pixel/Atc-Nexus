/** “What’s new” (News.tsx): to whom it comes, when, and that it comes once. And that each release says something in words/news.ts. How it looks: e2e/news.spec.ts. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isOpen, to } from "./addresses";
import { forget } from "./api/call";
import type { User } from "./api/session";
import { App } from "./App";
import { pretend, type Scene } from "./made/server";
import { newest, unread } from "./unread";
import type { Own } from "./own";
import { AI } from "./words/ask";
import { PAGE } from "./words/menu";
import { BEGAN, NEWS, RELEASES, type Release } from "./words/news";
import { SAYS, TOUR } from "./words/tour";

const NEWEST = newest(RELEASES);
const kept: Own[] = [];
/** `own`: what the account has kept, in place of what the scene says. */
const serve = (scenes: Scene[], own?: Own) => {
  const answers = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url) === "/api/me/own") kept.push(JSON.parse(String(init!.body)).own);
    const r = await answers(url, init);
    return own && String(url) === "/api/me" ? new Response(JSON.stringify({ ...(await r.json()), own })) : r;
  }));
};
beforeEach(() => {
  vi.unstubAllGlobals();
  forget();
  localStorage.clear();
  kept.length = 0;
  // jsdom has no windows of its own
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
/** The first six stand there, and the others when they are asked for. */
const whole = async (dialog: HTMLElement) => {
  const more = within(dialog).queryByRole("button", { name: /^Show \d+ more/ });
  if (more) await userEvent.click(more);
  return within(dialog);
};
const news = () => screen.findByRole("dialog", { name: NEWS.title }, { timeout: 5000 });
const there = async (page: string) => screen.findByRole("heading", { level: 1, name: page }, { timeout: 5000 });
const gone = () => waitFor(() => expect(screen.queryByRole("dialog", { name: NEWS.title })).toBeNull());
/** Longer than the window waits before it comes. */
const quiet = async () => {
  await new Promise((r) => setTimeout(r, 900));
  expect(screen.queryByRole("dialog", { name: NEWS.title })).toBeNull();
};
const fromMenu = async () => {
  await userEvent.click(await screen.findByRole("button", { name: /^Account of/ }, { timeout: 5000 }));
  await userEvent.click(await screen.findByRole("menuitem", { name: NEWS.title }));
  return news();
};

describe("the window", () => {
  it("comes by itself after a release, tells only what is new, and is kept as seen", async () => {
    serve([], { tour: 1, news: RELEASES[1]!.at });
    open("/orders");
    const it_ = within(await news());
    expect(it_.getByText(RELEASES[0]!.notes[0]!.title)).toBeTruthy();
    expect(it_.queryByText(RELEASES[1]!.notes[0]!.title)).toBeNull();
    await userEvent.click(it_.getByRole("button", { name: "Got it" }));
    await gone();
    // At once, and not when the hand rests: the page may be loaded again right after it.
    await waitFor(() => expect(kept).toEqual([{ news: NEWEST }]), { timeout: 500 });
  });

  it("is kept as seen when Escape closes it, and does not come again on the next page", async () => {
    serve(["news"]);
    const router = open("/orders");
    await news();
    await userEvent.keyboard("{Escape}");
    await gone();
    await router.navigate("/materials");
    await quiet();
    await waitFor(() => expect(kept).toEqual([{ news: NEWEST }]), { timeout: 3000 });
  });

  it("tells whoever missed several releases all of them, the newest first", async () => {
    serve([], { tour: 1, news: RELEASES[2]!.at });
    open("/orders");
    const titles = (await whole(await news())).getAllByRole("listitem").map((li) => li.querySelector("b")!.textContent);
    expect(titles).toEqual([...RELEASES[0]!.notes, ...RELEASES[1]!.notes].map((n) => n.title));
  });

  it("does not come to whoever has seen it", async () => {
    serve([], { tour: 1, news: NEWEST });
    open("/orders");
    await there(PAGE.orders);
    await quiet();
    expect(kept).toEqual([]);
  });

  it("does not come while the version before answers, which cannot say what was seen", async () => {
    serve(["news"]);
    const now = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const r = await now(url, init);
      if (String(url) !== "/api/me") return r;
      return new Response(JSON.stringify({ ...(await r.json()), own: undefined }));
    }));
    open("/orders");
    await there(PAGE.orders);
    await quiet();
  });

  it("a newcomer has the tour instead, and nothing of that day is news to them afterwards", async () => {
    serve(["first"]);
    open("/overview");
    await screen.findByRole("dialog", { name: SAYS.day.title }, { timeout: 5000 });
    await userEvent.click(screen.getByRole("button", { name: TOUR.skip }));
    await quiet();
    await waitFor(() => expect(kept).toEqual([{ news: NEWEST, tour: 1 }]), { timeout: 3000 });
  });

  it("whoever is told and never had the tour has seen it only when they close it", async () => {
    serve([], { news: RELEASES[1]!.at });
    open("/orders");
    await news();
    await new Promise((r) => setTimeout(r, 1200)); // longer than what is set waits before it is sent
    expect(kept).toEqual([]);
  });

  it("a newcomer who comes by a link to another page is told from the next release on", async () => {
    serve(["first"]);
    open("/orders");
    await there(PAGE.orders);
    await quiet();
    await waitFor(() => expect(kept).toEqual([{ news: NEWEST }]), { timeout: 3000 });
  });

  it.each([
    ["a window", <div key="x" role="dialog" />],
    ["a list that is open", <div key="x" role="menu" />],
    ["steps that are carried out", <div key="x" className="nx-macro" />],
  ])("does not come over %s, and comes on the next page", async (_, what) => {
    serve(["news"]);
    const over = render(what);
    const router = open("/orders");
    await there(PAGE.orders);
    await quiet();
    expect(kept).toEqual([]); // nothing counts as seen before it was
    over.unmount();
    await router.navigate("/materials");
    await news();
  });

  it("waits until a newer tour is over", async () => {
    serve([], { tour: 0, news: RELEASES[1]!.at });
    open("/overview");
    await screen.findByRole("dialog", { name: SAYS.day.title }, { timeout: 5000 });
    await quiet();
    await userEvent.click(screen.getByRole("button", { name: TOUR.skip }));
    await news();
  });

  it("does not come over what somebody writes, and comes on the next page", async () => {
    serve(["news"]);
    const box = document.createElement("input");
    document.body.append(box);
    box.focus();
    const router = open("/orders");
    await there(PAGE.orders);
    await quiet();
    box.remove();
    await router.navigate("/materials");
    await news();
  });

  it("stands in the menu of the account with every release, and a way to each page closes it", async () => {
    serve([], { tour: 1, news: NEWEST });
    const router = open("/materials");
    const it_ = await whole(await fromMenu());
    expect(it_.getAllByRole("listitem")).toHaveLength(RELEASES.flatMap((r) => r.notes).length);
    await userEvent.click(it_.getByRole("link", { name: NEWS.open(PAGE.following) }));
    await gone();
    await waitFor(() => expect(router.state.location.pathname).toBe("/following"));
    expect(kept).toEqual([]);
  });

  it("tells nobody of what their account may not use", async () => {
    serve(["reads"], { tour: 1, news: NEWEST });
    open("/materials");
    const it_ = await whole(await fromMenu());
    expect(it_.queryByText(`${AI.name} keeps your chats`)).toBeNull();
    expect(it_.getByText("Orders over the dates")).toBeTruthy();
  });
});

const USER = { fullName: "Ann", mustChange: false, mayPublish: false, rights: ["read"] } satisfies User as User;
describe("who is told what", () => {
  const releases: Release[] = [
    { at: "2030-01-03T10:00", notes: [{ title: "c", text: "" }, { title: "d", text: "", right: "assistant" }] },
    { at: "2030-01-02T10:00", notes: [], quiet: "Nothing to see" },
    { at: "2030-01-01T10:00", notes: [{ title: "a", text: "" }] },
  ];
  const titles = (kept?: Parameters<typeof unread>[1], user = USER) => unread(user, kept, releases).map((n) => n.title);
  it.each([
    ["from the menu", undefined, ["c", "a"]],
    ["was here before Nexus told of it", { tour: 1 }, ["c", "a"]],
    ["has seen the first", { tour: 1, news: "2030-01-01T10:00" }, ["c"]],
    ["has seen all", { tour: 1, news: "2030-01-03T10:00" }, []],
    ["has seen a release that was taken back since", { tour: 1, news: "2031-01-01T10:00" }, []],
    ["kept what nobody understands", { tour: 1, news: 7 }, ["c", "a"]],
    ["is new", {}, []],
  ])("%s", (_, kept, says) => expect(titles(kept)).toEqual(says));
  it("a right brings its line", () => expect(titles(undefined, { ...USER, rights: ["read", "assistant"] })).toEqual(["c", "d", "a"]));
});

describe("what is written with each release", () => {
  it("is in its order, and no moment is used twice", () => {
    const at = RELEASES.map((r) => r.at);
    for (const one of at) expect(new Date(`${one}Z`).toISOString().slice(0, 16)).toBe(one);
    expect(at).toEqual([...new Set(at)].sort().reverse());
    expect(newest(RELEASES) > BEGAN).toBe(true);
  });
  it.each(RELEASES)("of $at says something, or why there is nothing to say", ({ notes, quiet }) => {
    if (!notes.length) return expect(quiet?.length).toBeGreaterThan(20);
    expect(quiet).toBeUndefined();
    for (const { title, text, page, href } of notes) {
      expect(title.length, title).toBeLessThanOrEqual(60);
      expect(text, title).toMatch(/[.?!”]$/);
      expect(text.length, title).toBeLessThanOrEqual(200);
      expect(`${title} ${text}`).not.toMatch(/ATC|undefined|\bPR\b|#\d/);
      if (page) expect(isOpen((href ?? to[page]()).split("?")[0]!), title).toBe(true);
      else expect(href, title).toBeUndefined();
    }
  });
});
