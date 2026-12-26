/** The tour of the first sign-in (Tour.tsx): when it comes, how it goes and that it comes once. How it looks: e2e/tour.spec.ts. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "./api/call";
import { App } from "./App";
import { pretend, type Scene } from "./made/server";
import { newest } from "./unread";
import { besideOf } from "./tour-place";
import { RELEASES } from "./words/news";
import { SAYS, TOUR } from "./words/tour";

const kept: Record<string, unknown>[] = [];
let answers: typeof fetch;
const serve = (...scenes: Scene[]) => {
  answers = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url) === "/api/me/own") kept.push(JSON.parse(String(init!.body)).own);
    return answers(url, init);
  }));
};
beforeEach(() => {
  vi.unstubAllGlobals();
  forget();
  localStorage.clear();
  kept.length = 0;
  serve("first");
  // jsdom has no windows of its own
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return () => router.state.location.pathname + router.state.location.search;
};
const fromMenu = async (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  await userEvent.click(await screen.findByRole("button", { name: /^Account of/ }, { timeout: 5000 }));
  await userEvent.click(await screen.findByRole("menuitem", { name: TOUR.menu }));
  await card(SAYS.day.title);
  return router;
};
const card = (title: string) => screen.findByRole("dialog", { name: title }, { timeout: 5000 });
const press = async (name: string) => userEvent.click(within(document.querySelector<HTMLElement>(".nx-tour")!).getByRole("button", { name }));
const gone = () => waitFor(() => expect(document.querySelector(".nx-tour")).toBeNull());
const STEPS = [[SAYS.day, "/overview"], [SAYS.orders, "/orders"], [SAYS.suppliers, "/procurement"], [SAYS.files, "/overview"], [SAYS.find, "/overview"]] as const;

describe("the tour", () => {
  it("comes by itself at the first sign-in, opens the page of each step, and is kept as seen", async () => {
    const at = open("/overview");
    for (const [n, [says, page]] of STEPS.entries()) {
      await card(says.title);
      await waitFor(() => expect(at()).toBe(page));
      expect(screen.getByRole("img", { name: TOUR.of(n + 1, STEPS.length) })).toBeTruthy();
      await press(n === STEPS.length - 1 ? TOUR.done : TOUR.next);
    }
    await gone();
    await waitFor(() => expect(kept).toEqual([{ news: newest(RELEASES), tour: 1 }]), { timeout: 3000 });
  });

  it("goes back a step, and by the keys", async () => {
    open("/overview");
    await card(SAYS.day.title);
    await userEvent.keyboard("{ArrowLeft}{ArrowRight}");
    await card(SAYS.orders.title);
    await press(TOUR.back);
    await card(SAYS.day.title);
  });

  it.each(["the button", "Escape"])("is skipped by %s, and the person stands where they were", async (how) => {
    const at = open("/overview?months=3");
    await card(SAYS.day.title);
    await press(TOUR.next);
    await waitFor(() => expect(at()).toBe("/orders"));
    await (how === "Escape" ? userEvent.keyboard("{Escape}") : press(TOUR.skip));
    await gone();
    await waitFor(() => expect(at()).toBe("/overview?months=3"));
    await waitFor(() => expect(kept).toEqual([{ news: newest(RELEASES), tour: 1 }]), { timeout: 3000 });
  });

  it("ends with the Back of the browser, which leads to where the person was", async () => {
    serve();
    const router = await fromMenu("/orders?view=all");
    await press(TOUR.next);
    await press(TOUR.next);
    await waitFor(() => expect(router.state.location.pathname).toBe("/procurement"));
    void router.navigate(-1);
    await gone();
    expect(router.state.location.pathname + router.state.location.search).toBe("/orders?view=all");
  });

  it("ends with the Back of the browser also at its first step, when it opened no page yet", async () => {
    const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/orders", "/overview"] });
    render(<RouterProvider router={router} />);
    await card(SAYS.day.title);
    void router.navigate(-1);
    await gone();
    expect(router.state.location.pathname).toBe("/orders");
  });

  it("keeps the focus and the keys at every step, also after going back to the first", async () => {
    open("/overview");
    await card(SAYS.day.title);
    await press(TOUR.next);
    await card(SAYS.orders.title);
    await press(TOUR.back);
    await card(SAYS.day.title);
    expect(document.activeElement?.textContent).toBe(TOUR.next);
    await userEvent.keyboard("{Control>}k{/Control}{ArrowRight}");
    await card(SAYS.orders.title);
    expect(document.querySelector(".hd-palette, .hd-command")).toBeNull();
  });

  it("does not come over another page, and comes on the first page afterwards", async () => {
    open("/orders");
    await screen.findByRole("table", {}, { timeout: 5000 });
    expect(document.querySelector(".nx-tour")).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: "Overview" }));
    await card(SAYS.day.title);
  });

  it("does not come again to whoever saw it, and opens from the menu of the account on any page", async () => {
    serve();
    const at = open("/orders");
    await screen.findByRole("table", {}, { timeout: 5000 });
    await userEvent.click(screen.getByRole("link", { name: "Overview" }));
    await waitFor(() => expect(at()).toBe("/overview"));
    expect(document.querySelector(".nx-tour")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Account of/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: TOUR.menu }));
    await card(SAYS.day.title);
  });

  it("speaks of new files only to whoever may bring them", async () => {
    serve("first", "reads");
    open("/overview");
    await card(SAYS.day.title);
    for (let n = 0; n < 3; n++) await press(TOUR.next);
    await card(SAYS.files.title);
    expect(screen.queryByText(new RegExp(SAYS.upload))).toBeNull();
  });

  it("waits until there is a plan to show", async () => {
    serve("first", "noplan");
    open("/overview");
    await screen.findByText("No plan yet", {}, { timeout: 5000 });
    expect(document.querySelector(".nx-tour")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Account of/ }));
    expect(screen.queryByRole("menuitem", { name: TOUR.menu })).toBeNull();
  });
});

describe("where its card stands", () => {
  const room = { card: { width: 380, height: 200 }, width: 1440, height: 900 };
  it("stands under what is lit, or over it, or at one side, and never on it while there is room", () => {
    expect(besideOf({ left: 100, top: 50, width: 600, height: 100 }, room)).toEqual({ left: 100, top: 164 });
    expect(besideOf({ left: 100, top: 50, width: 600, height: 100 }, room, true)).toEqual({ left: 320, top: 164 });
    expect(besideOf({ left: 100, top: 750, width: 600, height: 100 }, room)).toEqual({ left: 100, top: 536 });
    expect(besideOf({ left: 0, top: 100, width: 80, height: 780 }, room)).toEqual({ left: 94, top: 100 });
    expect(besideOf({ left: 1300, top: 100, width: 100, height: 780 }, room)).toEqual({ left: 906, top: 100 });
  });
  it("stands in the middle when nothing is lit, at the foot when all is, and never out of the window", () => {
    expect(besideOf(null, room)).toEqual({ left: 530, top: 350 });
    expect(besideOf({ left: 0, top: 0, width: 1440, height: 900 }, room)).toEqual({ left: 530, top: 688 });
    expect(besideOf({ left: 1400, top: 50, width: 40, height: 40 }, room)).toEqual({ left: 1048, top: 104 });
  });
});
