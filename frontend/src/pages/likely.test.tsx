/** “Likely late”, the third view of Procurement. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { to } from "../addresses";
import { forget } from "../api/call";
import { aheadAnswers } from "../made/ahead";
import { pretend, type Scene } from "../made/server";
import { EXPORT } from "../words/menu";
import { HABITS, LIKELY } from "../words/likely";

const posted: { url: string; body: Record<string, unknown> }[] = [];
/** `real`: what the tests of the server wrote down. */
const open = (at = to.procurement({ view: "likely" }), scenes: Scene[] = [], real = false) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "POST") posted.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    return real && url.startsWith("/api/likely?") ? Promise.resolve(Response.json(aheadAnswers.likely)) : answer(url, init);
  }));
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  posted.length = 0;
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const row = async (code: string) => (await screen.findByRole("link", { name: code })).closest("tr")!;
const habits = async () => within((await screen.findByRole("heading", { name: HABITS.title })).closest("section")!);

describe("likely late", () => {
  it("says of the server's own answer the likely day, and the orders that rest on the one it says", async () => {
    open(undefined, [], true);
    expect(await screen.findByRole("heading", { name: "2 orders rest on a day that the supplier usually misses" })).toBeTruthy();
    const steel = within(await row("CS-1"));
    expect(steel.getByText("10 days late")).toBeTruthy();
    expect(steel.getByText("16 Dec")).toBeTruthy();
    await userEvent.click(steel.getByRole("button", { name: "2 orders at risk by CS-1" }));
    expect(within(await screen.findByRole("dialog")).getAllByRole("link").map((a) => a.textContent)).toEqual(["MO/2", "MO/3"]);
    const board = within(await row("PB-1"));
    expect(board.getByText(LIKELY.unknown)).toBeTruthy();
    expect(board.queryByRole("button")).toBeNull();
    const who = await habits();
    expect(who.getByText("10 deliveries")).toBeTruthy();
    expect(who.getByText("2 of 10 needed")).toBeTruthy();
  });

  it("stands behind the tabs of Procurement, which keep the focus", async () => {
    const router = open("/procurement?months=3");
    await userEvent.click(await screen.findByRole("tab", { name: LIKELY.tab }));
    expect(await row("SC-1200")).toBeTruthy();
    expect(router.state.location.search).toBe("?months=3&view=likely");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: LIKELY.tab, selected: true }));
    await userEvent.click(screen.getByRole("tab", { name: "By Material" }));
    await screen.findByRole("table", { name: /^Procurement/ });
    expect(router.state.location.search).toBe("?months=3&view=material");
  });

  it("finds a delivery, and takes to Excel what is on the page", async () => {
    open();
    await row("SC-1200");
    await userEvent.type(screen.getByRole("searchbox", { name: LIKELY.search }), "hexley");
    await waitFor(() => expect(screen.queryByRole("link", { name: "SC-1200" })).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: EXPORT }));
    await waitFor(() => expect(posted.at(-1)?.url).toBe("/api/likely.xlsx"));
    expect(posted.at(-1)!.body).toMatchObject({ shown: "Likely late, “hexley”", revision: 7 });
    expect(posted.at(-1)!.body.rows).toHaveLength(2);
  });

  it("says that it is still learning as long as no delivery has come", async () => {
    open(undefined, ["learning"]);
    expect(await screen.findByRole("heading", { name: LIKELY.tooFew("10 deliveries") })).toBeTruthy();
    expect((await habits()).getByText(HABITS.none)).toBeTruthy();
    expect((await habits()).getByText(/^Learned from 1 plan\./)).toBeTruthy();
  });

  it("says what went wrong, and that no order asks", async () => {
    open(undefined, ["failed"]);
    expect(await screen.findByText(LIKELY.failed)).toBeTruthy();
  });

  it("is not there before it is released", async () => {
    vi.stubEnv("VITE_ON", "procurement");
    open();
    await screen.findByRole("table", { name: /^Procurement/ });
    expect(screen.queryByRole("tab", { name: LIKELY.tab })).toBeNull();
  });
});
