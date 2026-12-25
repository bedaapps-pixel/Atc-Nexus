/** The three sentences above the first page: what they say, where they lead, and that they stay folded. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { forget } from "./api/call";
import type { Morning } from "./api/morning";
import { pretend, type Scene } from "./made/server";

const PLAIN: Morning = {
  revision: 7, months: 6, cutoff: "2026-12-20", ready: 12, short: 3, before: { cutoff: "2026-12-17", ready: 8, newlyShort: 1 },
  worst: { n: 4, code: "AB-1", uom: "KG", name: "Wire", orders: 1, late: null },
  start: { key: "buy:AB-1|KG", buy: true, supplier: "", n: 4, code: "AB-1", uom: "KG", frees: 0, orders: 2 },
};
const serve = (instead?: Partial<Morning> | "fault", ...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) =>
    instead && url.startsWith("/api/morning")
      ? Promise.resolve(instead === "fault" ? new Response(JSON.stringify({ code: "fault", message: "No." }), { status: 500 }) : new Response(JSON.stringify({ ...PLAIN, ...instead })))
      : answer(url, init)));
};
beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
});
const open = () => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/overview"] });
  render(<RouterProvider router={router} />);
  return router;
};
const strip = () => screen.findByRole("region", { name: "This morning" });
const said = async () => {
  const box = await strip();
  await waitFor(() => expect(within(box).getAllByRole("listitem")).toHaveLength(3));
  return within(box).getAllByRole("listitem").map((li) => li.textContent);
};
const leads = async () => within(await strip()).getAllByRole("link").map((a) => a.getAttribute("href"));

describe("this morning", () => {
  it("says three sentences, and each name opens its rows", async () => {
    serve();
    open();
    const [changed, worst, start] = await said();
    expect(changed).toMatch(/^Changed \d+ orders are ready, 4 more than in the files of 17 Dec 2026\. 2 materials newly run short\.$/);
    expect(worst).toBe("Worst CW-0250 holds 23 orders, its oldest delivery 96 days late.");
    expect(start).toBe("Start with Dune Wire Works: their answer alone frees 12 orders.");
    expect(await leads()).toEqual(["/orders?view=ready&months=6", "/plan?months=6&open=CW-0250%7CKG", "/procurement?months=6&open=supplier%3ADune+Wire+Works"]);
  });

  it("says one, none, fewer and as many as they are", async () => {
    serve({});
    open();
    expect(await said()).toEqual([
      "Changed 12 orders are ready, 4 more than in the files of 17 Dec 2026. 1 material newly runs short.",
      "Worst AB-1 holds 1 order.",
      "Start with the purchase of AB-1: 2 orders wait for it, and for something else as well.",
    ]);
    expect((await leads())[2]).toBe("/procurement?view=material&action=purchase&q=AB-1&months=6");
    cleanup();
    forget();
    serve({ ready: 1, before: { cutoff: "2026-12-17", ready: 3, newlyShort: 0 }, worst: null, start: null });
    open();
    expect(await said()).toEqual(["Changed 1 order is ready, 2 fewer than in the files of 17 Dec 2026. No material newly runs short.", "Worst No material holds an order.", "Start with No order waits for an answer."]);
  });

  it("says how it stands when there is no plan before", async () => {
    serve({ before: null });
    open();
    expect((await said())[0]).toBe("Now 12 orders are ready. 3 materials run short.");
  });

  it("stays folded, and tells of another plan", async () => {
    serve();
    const user = userEvent.setup();
    open();
    await said();
    await user.click(screen.getByRole("button", { name: "Fold the summary" }));
    expect(within(await strip()).queryByRole("list")).toBeNull();
    expect((await strip()).textContent).not.toMatch(/new plan/);
    cleanup();
    localStorage.setItem("hadi.nexus.morning.folded", "6");
    open();
    expect((await strip()).textContent).toMatch(/There is a new plan since you folded this/);
    await user.click(screen.getByRole("button", { name: "Show the summary" }));
    expect(await said()).toHaveLength(3);
  });

  it("offers a question only to who may ask, and opens the assistant", async () => {
    serve();
    open();
    await said();
    await userEvent.setup().click(within(await strip()).getByRole("button", { name: "Ask more" }));
    expect(await screen.findByRole("complementary", { name: "Ask AI" })).toBeTruthy();
    cleanup();
    forget();
    serve(undefined, "reads");
    open();
    await said();
    expect(within(await strip()).queryByRole("button", { name: "Ask more" })).toBeNull();
  });

  it("is not there when it cannot be read, and the page below is", async () => {
    serve("fault");
    open();
    expect(await screen.findByRole("region", { name: "Critical materials" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("region", { name: "This morning" })).toBeNull());
  });
});
