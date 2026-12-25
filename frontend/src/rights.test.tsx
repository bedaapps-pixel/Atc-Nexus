/** What a page offers follows from what the person may do, right by right (T117). The server refuses the rest by itself: backend/tests/test_rights.py. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { forget } from "./api/call";
import type { Data } from "./api/data";
import { may, type Right, type User } from "./api/session";
import { pretend, type Scene } from "./made/server";
import { PANEL } from "./words/data";

let rights: Right[] | undefined;
let refuses = "";
/** Beside the plan in use one from before is kept. */
let older = false;
const ALL: Right[] = ["read", "tasks", "export", "assistant", "reasons", "publish", "leave_out", "deduct", "tasks_all", "restore", "accounts", "activity"];
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (refuses && String(url).endsWith(refuses)) return new Response(JSON.stringify({ code: "not_allowed", message: "Your account cannot take Excel files." }), { status: 403 });
    if (url === "/api/start") return new Response("Not found", { status: 404 }); // each part is changed below
    const said = await answer(url, init);
    if (url === "/api/data" && older) {
      const data = (await said.json()) as Data;
      return new Response(JSON.stringify({ ...data, published: [...data.published, { ...data.published[0]!, id: 2, inUse: false }] }));
    }
    if (url !== "/api/me") return said;
    const { csrf, user } = (await said.json()) as { csrf: string; user: User };
    return new Response(JSON.stringify({ csrf, rights, user: rights ? { ...user, mayPublish: rights.includes("publish") } : user }));
  }));
};
const open = (at: string) => render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] })} />);
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  rights = undefined;
  refuses = "";
  older = false;
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const PAGES = ["/overview", "/materials", "/plan", "/orders", "/shortages", "/procurement", "/reports/buy", "/data/twice", "/settings"];
const file = () => screen.queryByRole("button", { name: "Export" });
/** The page is drawn as soon as its line with the day of the files is there. */
const drawn = () => waitFor(() => expect(document.querySelector(".nx-plan")).toBeTruthy());

describe("what a page offers", () => {
  it.each(PAGES)("%s: the file, to whoever has the right and to nobody else", async (at) => {
    serve();
    rights = ["read", "tasks", "export"];
    open(at);
    await screen.findByRole("button", { name: "Export" });
    cleanup();
    forget();
    rights = ["read", "tasks"];
    open(at);
    await drawn();
    expect(file()).toBeNull();
  });
  it.each([
    ["leave_out", "/settings", "button", { name: "Exclude materials" }],
    ["leave_out", "/materials?view=all&open=GL-0100|PC", "link", { name: "Exclude this material" }],
    ["publish", "/data", "group", { name: "New files" }],
    ["restore", "/data", "button", { name: /^Use this plan/ }],
  ] as const)("only %s opens on %s its %s", async (right, at, role, button) => {
    serve("excluded");
    older = true;
    rights = ["read", right];
    open(at);
    expect((await screen.findAllByRole(role, button)).length).toBeGreaterThan(0);
    cleanup();
    forget();
    rights = ALL.filter((r) => r !== right);
    open(at);
    await screen.findAllByRole("table");
    if (at.includes("open=")) await within(await screen.findByRole("complementary")).findByRole("heading", { name: /Orders that need it/ });
    expect(screen.queryByRole(role, button)).toBeNull();
  });
  it.each([
    ["reasons", /^Say why/],
    ["export", /^Export these/],
    ["tasks", /^One task/],
  ] as const)("only %s opens its button over ticked orders, and everybody sees their sum", async (right, name) => {
    const tick = async () => {
      open("/orders?view=late"); // few rows: all of them are drawn
      // The table stands there before its rows do.
      await waitFor(() => expect(document.querySelector("tbody .hd-box")).toBeTruthy());
      await userEvent.click(document.querySelector("tbody .hd-box")!);
      expect(within(screen.getByRole("region", { name: "1 chosen" })).getByText("Quantity")).toBeTruthy();
    };
    serve();
    rights = ["read", right];
    await tick();
    expect(screen.getByRole("button", { name })).toBeTruthy();
    cleanup();
    forget();
    rights = ALL.filter((r) => r !== right);
    await tick();
    expect(screen.queryByRole("button", { name })).toBeNull();
  });
  it("only deduct decides on a pair, and the others read it", async () => {
    serve("confirm");
    rights = ["read", "deduct"];
    const at = "/data/twice?open=P/MO/00001%7CP/PCON/00002";
    open(at);
    expect(await screen.findByRole("button", { name: PANEL.putBefore })).toBeTruthy();
    cleanup();
    forget();
    rights = ALL.filter((r) => r !== "deduct");
    open(at);
    expect(await screen.findByText(PANEL.readers)).toBeTruthy();
    expect(screen.queryByRole("button", { name: PANEL.putBefore })).toBeNull();
  });
});

describe("an account of today", () => {
  const today = (mayPublish: boolean): User => ({ fullName: "Ann", mustChange: false, mayPublish });
  it("sees what it saw, also in the moment in which the version before answers", () => {
    expect(ALL.filter((r) => may(today(false), r))).toEqual(["read", "tasks", "export"]);
    expect(ALL.filter((r) => may(today(true), r))).toEqual(ALL);
    expect(may({ ...today(true), rights: ["read"] }, "publish")).toBe(false); // what the server says stands above it
  });
  it("whose right to the files is taken away while the page is open is told so, and the button goes", async () => {
    serve();
    rights = ["read", "tasks", "export"];
    open("/orders");
    const button = await screen.findByRole("button", { name: "Export" });
    await within(await screen.findByRole("table")).findAllByRole("row");
    refuses = "/api/orders.xlsx";
    rights = ["read", "tasks"];
    await userEvent.click(button);
    expect(await screen.findByText("Your account cannot take Excel files.")).toBeTruthy();
    await waitFor(() => expect(file()).toBeNull());
    expect(screen.getByRole("table")).toBeTruthy();
  });
});
