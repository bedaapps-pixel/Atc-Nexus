/** How Nexus counts (T091): the figures of the server, every word of the other pages in its colour, and nothing to change. */
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { App } from "../App";
import { forget } from "../api/call";
import type { Rules } from "../api/rules";
import { answers } from "../made/answers";
import { pretend, type Scene } from "../made/server";
import { CONDITION, GROUPS, LINE, type Tone } from "../words";
import { TO_DO } from "../words/actions";
import { STATE, TODO } from "../words/orders";

const serve = (scenes: Scene[] = [], instead?: Rules) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (instead && url === "/api/rules" ? Promise.resolve(new Response(JSON.stringify(instead))) : answer(url, init))));
};
beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  serve();
});
const open = () => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/settings/rules"] });
  render(<RouterProvider router={router} />);
  return router;
};
const section = async (name: string) => (await screen.findByRole("heading", { name })).closest("section")!;
/** Each word of a section, with its colour. */
const words = async (name: string) =>
  [...(await section(name)).querySelectorAll(".nx-means > div")].map((d) => {
    expect(d.querySelector("dd")!.textContent).toMatch(/\w/);
    return [d.querySelector("dt")!.textContent, d.querySelector("dt [data-tone]")?.getAttribute("data-tone")];
  });
const those = (of: { label: string; tone: Tone }[]) => of.map((w) => [w.label, w.tone]);

it("has every state, step and action of the other pages, with the same word and colour", async () => {
  open();
  expect(await words("The state of an order")).toEqual(those(Object.values(STATE)));
  expect(await words("The state of one material in an order")).toEqual(expect.arrayContaining(those(Object.values(LINE))));
  expect(await words("The state of a material")).toEqual([...GROUPS.map((g) => [g.label, CONDITION[g.of[0]!].tone]), [CONDITION.excluded.label, CONDITION.excluded.tone]]);
  expect(await words("What to do about a material")).toEqual(those(Object.values(TO_DO)));
  expect(await words("What to do about an order")).toEqual(expect.arrayContaining(those(Object.values(TODO))));
  expect(document.querySelectorAll(".nx-means > div")).toHaveLength([STATE, LINE, GROUPS, TO_DO, TODO].reduce((n, of) => n + Object.keys(of).length, 1));
});

it("says the figures that the server says, and no other", async () => {
  const none = answers.rules;
  open();
  const text = async () => (await screen.findByRole("heading", { name: "What is needed" })).closest(".nx-rules")!.textContent!;
  const before = await text();
  for (const said of [`Version of the calculation: ${none.version}.`, "Confirmed, In Progress and To Close", "Consumables and Raw Material", "Due before day 25", "Due on day 25 or later", "0.001", "more than 30 days", "more than 60 days", "More than 4 days", "6 months, and up to 12"]) expect(before).toContain(said);
  cleanup();
  serve([], { ...none, version: 9, orderStates: ["Planned"], materialRoots: ["Paint"], deliveryStatus: "Waiting", tolerance: "0.5", deferralDay: 20, usable: [{ due: "2027-03-19", from: "2027-03-20" }, { due: "2027-03-20", from: "2027-04-01" }], ask: [{ start: "2027-04-09", by: "2027-04-08" }], months: { usual: 1, most: 8 }, staleAfter: 1, oldStart: 45, stillComing: 90 });
  open();
  const after = await text();
  for (const said of ["Version of the calculation: 9.", "Planned", "The categories Paint,", "Waiting in Odoo", "Due before day 20", "Due 19 Mar 2027: from 20 Mar 2027", "Due 20 Mar 2027: from 1 Apr 2027", "Start 9 Apr 2027: 8 Apr 2027", "0.5", "more than 45 days", "more than 90 days", "More than 1 day after", "1 month, and up to 8"]) expect(after).toContain(said);
  expect(after).not.toMatch(/\b(25|30|60|0\.001|2026)\b/);
});

it("cannot be changed, and says so", async () => {
  open();
  const page = (await section("What is needed")).closest<HTMLElement>(".nx-rules")!;
  expect(within(page).getByText(/^These rules are fixed\. Nobody can change them here\./)).toBeTruthy();
  for (const role of ["button", "textbox", "combobox", "checkbox", "switch", "spinbutton"]) expect(within(page).queryAllByRole(role)).toEqual([]);
});

it("says that it could not be read, and reads again", async () => {
  serve(["failed"]);
  open();
  const again = await screen.findByRole("button", { name: /again/i });
  expect(screen.getByText("The rules could not be read")).toBeTruthy();
  serve();
  await userEvent.click(again);
  expect(await section("What is there")).toBeTruthy();
});

it("is there before the first plan too, as a view of Settings, and the other view is a press away", async () => {
  serve(["noplan"]);
  open();
  expect(await section("What is needed")).toBeTruthy();
  cleanup();
  serve();
  const router = open();
  await section("What is needed");
  expect(screen.getByRole("tab", { name: "How Nexus counts" }).getAttribute("aria-selected")).toBe("true");
  await userEvent.click(screen.getByRole("tab", { name: /^Excluded materials/ }));
  expect(router.state.location.pathname).toBe("/settings");
  await userEvent.click(await screen.findByRole("tab", { name: "How Nexus counts" }));
  expect(router.state.location.pathname).toBe("/settings/rules");
});

it("is not there before Settings is released", async () => {
  vi.stubEnv("VITE_ON", "");
  open();
  await screen.findByRole("navigation");
  await vi.waitFor(() => expect(document.querySelector(".hd-loading")).toBeNull());
  expect(screen.queryByRole("heading", { name: "What is needed" })).toBeNull();
});
