/** The pages open each other (T066): what a link says is what the page it opens shows. On the made-up plant. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import { App } from "../App";
import { MATERIALS, Plant } from "../made/plant";
import { pretend } from "../made/server";

const rows = new Plant().list(6, 7).rows;
const holding = (code: string) => rows.filter((r) => r.held.some((h) => h.material === code));
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  vi.stubGlobal("fetch", pretend());
  forget();
  localStorage.clear();
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const foot = () => document.querySelector(".nx-list .hd-table-foot")?.textContent ?? "";

describe("from a material to the orders that wait for it", () => {
  const held = MATERIALS.filter((m) => holding(m.code).length);
  it.each([held[0]!, held.at(-1)!].map((m) => [m.code, m] as const))("%s: exactly those, whatever is asked about it", async (code, m) => {
    open(to.material(m, 6));
    const link = await screen.findByRole("link", { name: "Orders that wait" });
    expect(link.getAttribute("href")).toBe(to.waiting(m, 6));
    await userEvent.click(link);
    const n = holding(code).length;
    await waitFor(() => expect(foot()).toMatch(new RegExp(`(^|\\D)${n} orders?`)));
  });
  it("a material that no order waits for has no such link", async () => {
    const m = MATERIALS.find((x) => !x.fault && !holding(x.code).length)!;
    open(to.material(m, 6));
    await within(await screen.findByRole("complementary")).findByRole("heading", { name: /^Orders that need it/ });
    expect(screen.queryByRole("link", { name: "Orders that wait" })).toBeNull();
  });
});

describe("the search of MO Readiness (p18)", () => {
  it("finds a component by a part of its code, and says how many rows are there for it", async () => {
    const code = MATERIALS.find((m) => rows.some((r) => r.held[0]?.material === m.code))!.code;
    open(to.orders({ q: code.slice(0, -1) }));
    await waitFor(() => expect(foot()).toMatch(/\d orders? asks? for a component with “/));
    expect(foot()).toContain(`“${code.slice(0, -1)}”`);
    cleanup();
    // What stands in the row itself needs no such sentence.
    open(to.orders({ q: rows[0]!.ref }));
    await waitFor(() => expect(foot()).toMatch(/(^|\D)1 order/));
    expect(foot()).not.toContain("for a component with");
  });
});
