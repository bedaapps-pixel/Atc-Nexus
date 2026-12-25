/** A page is found as it was left (`useStay` in hooks.ts), and says how many filters are on. In a browser, with the place in the list: e2e/stays.spec.ts. */
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { forget } from "./api/call";
import { pretend, type Scene } from "./made/server";
import { choose } from "./test-choose";

let server: typeof fetch;
const serve = (...scenes: Scene[]) => {
  server = pretend(...scenes);
  vi.stubGlobal("fetch", server);
};
beforeEach(() => {
  vi.unstubAllGlobals();
  forget();
  localStorage.clear();
  sessionStorage.clear();
  history.replaceState(null, "");
  serve();
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  const where = () => router.state.location.pathname + decodeURIComponent(router.state.location.search).replaceAll("+", " ");
  return Object.assign(router, { where });
};
const list = (name: RegExp) => screen.findByRole("table", { name });
const menu = async (page: string, name: RegExp) => {
  await userEvent.click(within(screen.getByRole("navigation", { name: "Menu" })).getByRole("link", { name: page }));
  return list(name);
};
const [ORDERS, BUYING] = [/^MO Readiness/, /^Procurement/];
const codes = () => [...document.querySelectorAll("tbody button.hd-open")].map((b) => b.textContent);
const clears = () => screen.queryByRole("button", { name: /^Clear \d+: / });
const sort = async () => userEvent.click(screen.getByRole("button", { name: "Quantity" }));

describe("a page that somebody comes back to", () => {
  it("has its filters, search and order again from the menu, also on the second time", async () => {
    const router = open("/orders");
    await list(ORDERS);
    await userEvent.click(screen.getByRole("tab", { name: /^Late/ }));
    await choose(screen.getByRole("combobox", { name: "Start" }), "Start has come");
    await userEvent.type(screen.getByRole("searchbox", { name: "Search the orders" }), "MO");
    await waitFor(() => expect(router.where()).toContain("q=MO"));
    await sort();
    const [at, rows] = [router.where(), codes()];
    expect(rows.length).toBeGreaterThan(1);
    for (let i = 0; i < 2; i++) {
      await menu("Procurement", BUYING);
      expect(router.where()).toBe("/procurement");
      await menu("Readiness", ORDERS);
      await waitFor(() => expect(router.where()).toBe(at));
      expect(codes()).toEqual(rows);
      expect(screen.getByRole("columnheader", { name: /Quantity/ }).getAttribute("aria-sort")).toMatch(/ending$/);
    }
    expect(screen.getByRole<HTMLInputElement>("searchbox", { name: "Search the orders" }).value).toBe("MO");
  });
  it("opens as a link says that has choices of its own, or none, and Back finds what was there", async () => {
    const router = open("/orders?view=late&months=3");
    await list(ORDERS);
    await menu("Procurement", BUYING);
    await act(() => router.navigate("/orders?view=ready"));
    await list(/Ready/);
    expect(router.where()).toBe("/orders?view=ready");
    await menu("Procurement", BUYING);
    await act(() => router.navigate("/orders")); // such as “all orders” on another page
    await list(ORDERS);
    expect(router.where()).toBe("/orders");
    await act(() => router.navigate(-2));
    await waitFor(() => expect(router.where()).toBe("/orders?view=ready"));
  });
  it("keeps what somebody chose when a link only shows them one order", async () => {
    const router = open("/orders?view=late&months=3");
    await list(ORDERS);
    await waitFor(() => expect(codes().length).toBeGreaterThan(0));
    const one = codes()[0]!;
    await menu("Procurement", BUYING);
    await act(() => router.navigate(`/orders?view=all&open=${encodeURIComponent(one)}`));
    await list(ORDERS);
    await menu("Procurement", BUYING);
    await menu("Readiness", ORDERS);
    await waitFor(() => expect(router.where()).toBe("/orders?view=late&months=3"));
    // Whoever goes on from there has chosen something new.
    await menu("Procurement", BUYING);
    await act(() => router.navigate("/orders?view=all&open=nobody"));
    await list(ORDERS);
    await userEvent.click(screen.getByRole("tab", { name: /^Ready/ }));
    await menu("Procurement", BUYING);
    await menu("Readiness", ORDERS);
    await waitFor(() => expect(router.where()).toBe("/orders?view=ready"));
  });
  it("begins anew when its own entry in the menu is pressed on it", async () => {
    const router = open("/orders?view=late&months=3");
    await list(ORDERS);
    await menu("Readiness", ORDERS);
    await waitFor(() => expect(router.where()).toBe("/orders"));
    await menu("Procurement", BUYING);
    await menu("Readiness", ORDERS);
    expect(router.where()).toBe("/orders");
  });
  it("does not ask again what was open in Settings", async () => {
    const router = open("/settings?open=add");
    await screen.findByRole("complementary");
    await menu("Procurement", BUYING);
    await userEvent.click(within(screen.getByRole("navigation", { name: "Menu" })).getByRole("link", { name: "Settings" }));
    await screen.findByRole("tab", { name: /^Excluded materials/ });
    await waitFor(() => expect(router.where()).toBe("/settings"));
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

describe("a reload", () => {
  const left = async () => {
    open("/orders?view=late&months=3");
    await list(ORDERS);
    await sort();
    await menu("Procurement", BUYING);
    window.dispatchEvent(new Event("pagehide"));
    cleanup(); // what was in the window is gone with it
    forget();
  };
  it("finds the other pages as they were left too", async () => {
    await left();
    const router = open("/procurement");
    await list(BUYING);
    await menu("Readiness", ORDERS);
    await waitFor(() => expect(router.where()).toBe("/orders?view=late&months=3"));
    expect(screen.getByRole("columnheader", { name: /Quantity/ }).getAttribute("aria-sort")).toMatch(/ending$/);
  });
  // Both are the first step of their load, which the router calls by one name.
  it("gives a page that is opened by its address nothing of the page before it, and that page still has its own", async () => {
    open("/orders");
    await list(ORDERS);
    await sort();
    window.dispatchEvent(new Event("pagehide"));
    cleanup();
    forget();
    const router = open("/shortages");
    await list(/^Shortage/);
    expect(document.querySelector("th[aria-sort$=ending]")?.textContent ?? "").not.toMatch(/^Quantity/);
    expect(clears()).toBeNull();
    const kept = () => JSON.parse(sessionStorage.getItem("nexus.stays")!) as { stays: [string, { key: string }][] };
    window.dispatchEvent(new Event("pagehide"));
    expect(new Set(kept().stays.map(([, { key }]) => key)).size).toBe(2);
    await menu("Readiness", ORDERS);
    expect(router.where()).toBe("/orders");
    expect(screen.getByRole("columnheader", { name: /Quantity/ }).getAttribute("aria-sort")).toMatch(/ending$/);
  });
  it("tells nothing to somebody else, and nothing after a sign-out", async () => {
    await left();
    const kept = sessionStorage.getItem("nexus.stays")!;
    sessionStorage.setItem("nexus.stays", JSON.stringify({ ...(JSON.parse(kept) as object), who: 999 }));
    const router = open("/procurement");
    await list(BUYING);
    await menu("Readiness", ORDERS);
    expect(router.where()).toBe("/orders");
    await userEvent.click(screen.getByRole("button", { name: /^Account of/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(sessionStorage.getItem("nexus.stays")).toBeNull());
  });
  it("begins anew where the browser holds something that nobody can read", async () => {
    sessionStorage.setItem("nexus.stays", "{");
    const router = open("/procurement");
    await list(BUYING);
    await menu("Readiness", ORDERS);
    expect(router.where()).toBe("/orders");
  });
});

describe("filters that are on", () => {
  it.each([
    ["/orders?view=late&q=MO&start=late", "2", "/orders?view=late"],
    ["/shortages?q=a&months=3", "1", "/shortages?months=3"],
    ["/materials?view=all&category=x&do=purchase", "2", "/materials?view=all"],
    ["/procurement?action=late&origin=import&q=a", "3", "/procurement"],
    ["/reports/late?q=a", "1", "/reports/late"],
    ["/settings/activity?q=a&kind=x", "2", "/settings/activity"],
    ["/tasks?view=all&q=a", "1", "/tasks?view=all"],
  ])("%s says how many, and one press takes them off", async (at, many, then) => {
    const router = open(at);
    const clear = await screen.findByRole("button", { name: `Clear ${many}: take the filters off` });
    expect(clear.textContent).toBe(`Clear ${many}`);
    await userEvent.click(clear);
    await waitFor(() => expect(router.where()).toBe(then));
    expect(clears()).toBeNull();
  });
  it("says nothing where none is on", async () => {
    open("/orders?view=late&months=3");
    await list(ORDERS);
    expect(clears()).toBeNull();
  });
});
