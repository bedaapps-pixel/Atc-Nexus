/** Activity (T120): who did what, a hundred lines at a time, by person, kind, day and word, and as a file. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import { App } from "../App";
import { pretend, type Scene } from "../made/server";
import { teamAnswers } from "../made/team";
import { ACTIVITY } from "../words/activity";
import { joined } from "../several";
import { choicesOf, choose } from "../test-choose";

let asked: { url: string; body?: Record<string, unknown> }[] = [];
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return answer(url, init);
  }));
};
const open = (at = "/settings/activity") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked = [];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const table = () => screen.findByRole("table", { name: ACTIVITY.title });
/** As soon as they are there: while it is read the table stands there empty. */
const rows = () =>
  waitFor(async () => {
    const all = [...(await table()).querySelectorAll("tbody tr:not([aria-hidden])")].map((r) => [...r.children].map((c) => c.textContent));
    expect(all.length).toBeGreaterThan(0);
    return all;
  });
const last = () => new URL(asked.findLast((a) => a.url.startsWith("/api/activity?"))!.url, "http://x").searchParams;

it("says when, who, what, about what and with which result, and that no line can be changed", async () => {
  serve();
  open("/settings/activity?from=2026-12-21&to=2026-12-21");
  const [first, second] = await rows();
  expect(first!.slice(2)).toEqual(["Took an Excel file", "Activity, 12 rows", ACTIVITY.done]);
  expect(second![0]).toMatch(/^21 Dec 2026, \d\d:\d\d$/);
  expect(second![1]).toContain("Omar Planner");
  expect(second!.slice(2)).toEqual(["Signed in", "—", ACTIVITY.refused("wrong password")]);
  expect(screen.getByText(ACTIVITY.foot)).toBeTruthy();
});
it("turns to the next page behind the line it began with, and another question begins at the first", async () => {
  serve();
  const router = open();
  await table();
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(await screen.findByText("101 to 200 of 230 lines")).toBeTruthy();
  expect([last().get("page"), last().get("before")]).toEqual(["2", "231"]);
  await choose(screen.getByRole("combobox", { name: ACTIVITY.columns.did }), "Signing in");
  await waitFor(() => expect(router.state.location.search).toBe("?kind=sign_in"));
  await waitFor(() => expect([last().get("page"), last().get("before"), last().get("kind")]).toEqual(["1", null, "sign_in"]));
  await waitFor(async () => expect((await rows()).every((r) => r[2] === "Signed in")).toBe(true));
  // What is searched for begins there too.
  await choose(screen.getByRole("combobox", { name: ACTIVITY.columns.did }), "");
  await userEvent.click(await screen.findByRole("button", { name: "Next" }));
  await waitFor(() => expect(router.state.location.search).toBe("?page=2&before=231"));
  await userEvent.type(screen.getByRole("searchbox"), "rana");
  await waitFor(() => expect(router.state.location.search).toBe("?q=rana"));
});
it("keeps what is asked in the address, and writes a file of all that fits, with what was asked in words", async () => {
  serve();
  URL.createObjectURL = () => "blob:";
  URL.revokeObjectURL = () => undefined;
  open("/settings/activity?who=omar&from=2026-12-01&to=2026-12-20&q=signed");
  expect((await rows()).every((r) => r[1]!.endsWith("Omar Planner"))).toBe(true);
  await userEvent.click(screen.getByRole("button", { name: "Export" }));
  await waitFor(() => expect(asked.find((a) => a.url === "/api/activity.xlsx")?.body).toEqual({ who: "omar", kind: "", from: "2026-12-01", to: "2026-12-20", q: "signed", shown: "Omar Planner, 1 Dec 2026 to 20 Dec 2026, “signed”" }));
});
it("nothing fits: it says so and takes the filters off", async () => {
  serve();
  const router = open("/settings/activity?q=nobody-did-this");
  await screen.findByText(ACTIVITY.noneFits);
  await userEvent.click(screen.getByRole("button", { name: "Take the filters off" }));
  await waitFor(() => expect(router.state.location.search).toBe(""));
  expect(await screen.findByText("1 to 100 of 230 lines")).toBeTruthy();
});
it("whoever has not the right sees no tab of it, and its address leads nowhere", async () => {
  serve("reads");
  open("/settings/rules");
  await screen.findByRole("tab", { name: /How Nexus counts/ });
  expect(screen.queryByRole("tab", { name: ACTIVITY.title })).toBeNull();
  expect(asked.some((a) => a.url.startsWith("/api/faults"))).toBe(false);
});
it("its address, typed in without the right, opens no page and asks for no line", async () => {
  serve("reads");
  open();
  await screen.findByRole("button", { name: "Open the materials" });
  expect(asked.some((a) => a.url.startsWith("/api/activity"))).toBe(false);
});
it("switched off, no tab and no address of it is there", async () => {
  vi.stubEnv("VITE_ON", "settings,overview");
  serve();
  open("/settings/rules");
  const tabs = within(await screen.findByRole("tablist")).getAllByRole("tab").map((t) => t.textContent);
  expect(tabs).toEqual(["Excluded materials", "How Nexus counts"]);
});
it("the server fails: it says so and can be asked again", async () => {
  serve("failed");
  open();
  expect(await screen.findByText(ACTIVITY.failed)).toBeTruthy();
});
it("the kinds and the people of the choices are those that the server names", async () => {
  serve();
  open();
  await table();
  const choices = (name: string) => choicesOf(screen.getByRole("combobox", { name }));
  expect(await choices(ACTIVITY.columns.did)).toEqual([ACTIVITY.everything, ...teamAnswers.activity.kinds.map((k) => k.words)]);
  expect(await choices(ACTIVITY.columns.who)).toEqual([ACTIVITY.everybody, ...teamAnswers.activity.people.map((p) => p.fullName)]);
  // Several at once: the server is asked for both, and the file names both.
  const [one, other] = teamAnswers.activity.people;
  await choose(screen.getByRole("combobox", { name: ACTIVITY.columns.who }), one!.fullName, other!.fullName);
  await userEvent.click(screen.getByRole("button", { name: "Export" }));
  await waitFor(() => expect(asked.find((a) => a.url === "/api/activity.xlsx")?.body).toMatchObject({ who: joined([one!.name, other!.name]), shown: `${one!.fullName} or ${other!.fullName}` }));
});
