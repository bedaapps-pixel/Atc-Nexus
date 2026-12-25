/** Errors (T125): what broke in Nexus itself, looked at by a Super Admin, and the number for whoever's page broke. */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import { broke } from "../api/faults";
import { App } from "../App";
import { pretend, type Scene } from "../made/server";
import { FAULTS, TELL } from "../words/faults";

let asked: { url: string; body?: Record<string, unknown> }[] = [];
/** In place of one answer: what a page cannot read. */
let nonsense = "";
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return nonsense && url === nonsense ? Promise.resolve(new Response('{"orderStates": 7}')) : answer(url, init);
  }));
};
const open = (at = "/settings/errors") => render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] })} />);
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked = [];
  nonsense = "";
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const row = async (number: string) => (await screen.findByText(number)).closest("tr")!;

it("says the number, where, what, how often, and who looked at it", async () => {
  serve();
  open();
  expect((await row("E-1")).textContent).toMatch(/^E-121 Dec 2026, \d\d:\d\d3KeyError\/api\/orders · planning\/views\.py:120/);
  expect((await row("E-2")).textContent).toContain("Ann Planner");
  expect(screen.getByRole("tab", { name: /Errors/ }).textContent).toBe("Errors2");
});
it("is marked as looked at with how often it had happened, and the number beside the tab goes down", async () => {
  serve();
  open();
  await userEvent.click(await screen.findByRole("button", { name: FAULTS.lookOf("E-1") }));
  await waitFor(() => expect(screen.queryByRole("button", { name: FAULTS.lookOf("E-1") })).toBeNull());
  expect(asked.find((a) => a.url === "/api/faults/1/seen")?.body).toEqual({ count: 3 });
  await waitFor(() => expect(screen.getByRole("tab", { name: /Errors/ }).textContent).toBe("Errors1"));
});
it("it happened again meanwhile: the page says so and reads the list again", async () => {
  serve("another");
  open();
  await userEvent.click(await screen.findByRole("button", { name: FAULTS.lookOf("E-3") }));
  expect(await screen.findByText(/It happened again since this page was read/)).toBeTruthy();
  await waitFor(() => expect(asked.filter((a) => a.url === "/api/faults")).toHaveLength(2));
});
it("nothing went wrong", async () => {
  serve("calm");
  open();
  expect(await screen.findByText(FAULTS.none)).toBeTruthy();
});
it("a page that breaks tells it to the server without its words, and the person reads the number", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined); // React says it too
  nonsense = "/api/rules";
  serve();
  open("/settings/rules");
  expect(await screen.findByText(new RegExp(TELL("E-4")))).toBeTruthy();
  const told = asked.find((a) => a.url === "/api/faults" && a.body)!.body!;
  expect(Object.keys(told).sort()).toEqual(["at", "kind", "page"]);
  expect(told.kind).toBe("TypeError");
  expect(told.at).toMatch(/^[\w.-]+\.(js|tsx?):\d+:\d+$/);
});
it("tells only the name and the place of a fault, and has no number when the server does not take it", async () => {
  serve();
  const fault = Object.assign(new RangeError("RM-01 is short by 7"), { stack: "RangeError: RM-01 is short by 7\n    at Read (http://nexus/assets/RulesView-4f2a.js:1:2048)\n    at x (index.js:9:9)" });
  expect(await broke("/plan", fault)).toBe("E-4");
  expect(asked[0]!.body).toEqual({ page: "/plan", kind: "RangeError", at: "RulesView-4f2a.js:1:2048" });
  vi.stubGlobal("fetch", vi.fn(async () => new Response('{"code":"sign_in","message":"Sign in."}', { status: 403 })));
  expect(await broke("/plan", "a word")).toBeNull();
});
