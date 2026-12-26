/** Notices (T124): the bell on every page, the list, what is unread, and that both agree on it. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createFormat } from "hadi-ui";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { forget } from "./api/call";
import type { Notice } from "./api/notices";
import { pretend, type Scene } from "./made/server";
import { NOTICES, saysOfNotice } from "./words/notices";
import { saysOf } from "./words/tasks";

let asked: { url: string; body?: unknown }[] = [];
/** Said in place of the made-up answer, by the start of its address. */
let instead: Record<string, unknown> = {};
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const other = Object.keys(instead).find((k) => url.startsWith(k));
    return other ? new Response(JSON.stringify(instead[other]), { headers: { "Content-Type": "application/json" } }) : answer(url, init);
  }));
};
const open = (at = "/reports") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  [asked, instead] = [[], {}];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const bell = (says: string) => screen.findByRole("button", { name: says });
const minute = () => window.dispatchEvent(new Event("focus"));
const lists = () => asked.filter((a) => a.url.startsWith("/api/notices?")).length;

it("the bell says how many are unread on any page, and one that is opened leads to its task and is read", async () => {
  serve();
  const router = open();
  await userEvent.click(await bell("Notifications: 2"));
  const all = within(await screen.findByRole("dialog"));
  // Above them stand the tasks: the late one first.
  await waitFor(() => expect(all.getAllByRole("listitem")).toHaveLength(8));
  expect(all.getAllByRole("listitem").slice(0, 4).map((l) => l.querySelector("b")!.textContent)).toEqual(["Has it left?", "Why does it still wait?", "Ask for a day", "Read it with the store"]);
  expect(all.getAllByRole("listitem").slice(4).map((l) => l.textContent)).toEqual([
    expect.stringMatching(/^Omar Planner published the files of 1 Dec 20262 of your tasks speak of something that changed: P\/MO\/00002 is now “Uncovered Shortage”; RM-01 is now “Runs short”\./),
    expect.stringMatching(/^“Read it with the store” is completedBy Omar Planner/),
    expect.stringMatching(/^Omar Planner handed over “Count it in the store” to you/),
    expect.stringMatching(/^Omar Planner wrote on “Why does it still wait\?”Shall I call them\?/),
  ]);
  await userEvent.click(all.getByRole("link", { name: /is completed/ }));
  await waitFor(() => expect(router.state.location).toMatchObject({ pathname: "/tasks", search: "?open=5" }));
  expect(await screen.findByRole("complementary", { name: "Read it with the store" })).toBeTruthy();
  await bell("Notifications: 1");
  expect(asked.filter((a) => a.body)).toEqual([{ url: "/api/notices/read", body: { one: 8 } }]);
});

it("the list and the bell say the same, and all are marked up to the newest that was in sight", async () => {
  serve();
  open("/tasks?view=notices");
  const list = await screen.findByRole("list", { name: NOTICES.title });
  expect(within(list).getAllByText(/^Not read yet/)).toHaveLength(2);
  expect(screen.getByRole("tab", { name: /Notices/ }).textContent).toContain("2");
  expect(screen.getByText(NOTICES.means)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: NOTICES.all }));
  await bell("Notifications");
  await waitFor(() => expect(within(list).queryAllByText(/^Not read yet/)).toHaveLength(0));
  expect(screen.queryByRole("button", { name: NOTICES.all })).toBeNull();
  expect(asked.filter((a) => a.body)).toEqual([{ url: "/api/notices/read", body: { until: 9 } }]);
});

it("what was read on another device is read here with the next minute, and nothing is asked while nothing is new", async () => {
  serve();
  open();
  await bell("Notifications: 2");
  const before = lists();
  minute();
  await waitFor(() => expect(asked.filter((a) => a.url.startsWith("/api/revision")).length).toBeGreaterThan(1));
  await new Promise((r) => setTimeout(r, 30));
  expect(lists()).toBe(before);
  await fetch("/api/notices/read", { method: "POST", body: JSON.stringify({ until: 9 }) });
  minute();
  await bell("Notifications");
  expect(lists()).toBe(before + 1);
});

it("a menu that was left wide, as the account kept it, is narrow", async () => {
  serve();
  await fetch("/api/me/own", { method: "POST", body: JSON.stringify({ own: { "menu.narrow": false } }) });
  open();
  await bell("Notifications: 2");
  expect(document.querySelector(".hd-side")!.hasAttribute("data-narrow")).toBe(true);
});

it("other rights lead to My account, and are read then", async () => {
  serve("reads");
  const router = open("/tasks?view=notices");
  const list = within(await screen.findByRole("list", { name: NOTICES.title }));
  expect(list.getByText("You are Viewer now.")).toBeTruthy();
  await userEvent.click(list.getByRole("link", { name: /Ann Planner changed your rights/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/account"));
  expect(asked.some((a) => a.url === "/api/notices/read" && a.body)).toBe(true);
});

it("whoever has none is told what would stand there", async () => {
  serve("calm");
  open("/tasks?view=notices");
  expect(await screen.findByText(NOTICES.none)).toBeTruthy();
  await bell("Notifications");
});

it("the next page follows the last one", async () => {
  const one = (id: number) => ({ id, kind: "done", at: "2026-12-21T07:00:00Z", read: true, by: { id: 2, fullName: "Omar Planner", photo: null }, task: { id, title: `Task ${id}` }, of: {} });
  instead = { "/api/notices?before=5": { rows: [one(4)], next: null, unread: 0, newest: null }, "/api/notices?": { rows: [one(5)], next: 5, unread: 0, newest: null } };
  serve();
  open("/tasks?view=notices");
  await userEvent.click(await screen.findByRole("button", { name: NOTICES.more }));
  await waitFor(() => expect(within(screen.getByRole("list", { name: NOTICES.title })).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/tasks?open=5", "/tasks?open=4"]));
  expect(screen.queryByRole("button", { name: NOTICES.more })).toBeNull();
});

it("while the team is not switched on there is no bell and nothing is asked", async () => {
  vi.stubEnv("VITE_ON", "");
  serve();
  open("/materials");
  await screen.findByRole("button", { name: /^Account of/ });
  await waitFor(() => expect(asked.some((a) => a.url.startsWith("/api/materials"))).toBe(true));
  expect(screen.queryByRole("button", { name: /^Notifications/ })).toBeNull();
  expect(asked.filter((a) => /notices|team=1/.test(a.url))).toEqual([]);
});

it("every kind says who, what and where to, and of a plan what changed", () => {
  const format = createFormat("en-GB", "latn");
  const of = (kind: Notice["kind"], more: object, task: Notice["task"] = { id: 3, title: "Count it" }) =>
    saysOfNotice({ id: 1, kind, at: "2026-12-21T07:00:00Z", read: false, by: { id: 2, fullName: "Omar Planner", photo: null }, task, of: more } as Notice, format);
  expect(of("given", { due: "2026-12-23" })).toEqual({ title: "Omar Planner gave you “Count it”", body: "Wanted by 23 Dec 2026", href: "/tasks?open=3" });
  expect(of("shown", {}, null)).toEqual({ title: "Omar Planner shows you their dashboard", body: "You look at it with your own rights, and it stays theirs to change.", href: "/overview?view=mine&of=2" });
  expect(of("taken", { to: "Lena Buyer" }).title).toBe("Omar Planner handed over “Count it” to Lena Buyer");
  expect(of("rights", { role: "Viewer", given: ["Take Excel files"] }, null)).toEqual({ title: "Omar Planner changed your rights", body: "You are Viewer now. Given to you by name: Take Excel files.", href: "/account" });
  const things = [{ kind: "order", label: "P/MO/1", now: "gone" }, { kind: "material", label: "RM-1", now: "idle" }, { kind: "supplier", label: "Vendor", now: "on_time" }];
  expect(of("plan", { did: "used_again", cutoff: "2026-12-01", tasks: 5, things, more: 2 }, null)).toEqual({
    title: "Omar Planner went back to the files of 1 Dec 2026",
    body: "5 of your tasks speak of something that changed: P/MO/1 is not in this plan; no open order asks for RM-1 now; Vendor has nothing late; 2 more.",
    href: "/tasks",
  });
  expect(of("plan", { did: "published", cutoff: "2026-12-01", tasks: 1, things: [{ kind: "delivery", label: "IN/1, RM-1", now: "day" }], more: 0 }).body).toBe("One of your tasks speaks of something that changed: IN/1, RM-1 has another day.");
  // What an older version wrote of a material that was excluded then; and nothing is left when all of it is excluded now.
  expect(of("plan", { did: "published", cutoff: "2026-12-01", tasks: 1, things: [{ kind: "material", label: "RM-1", now: "excluded" }], more: 0 }).body).toContain("RM-1 is now “Excluded”.");
  expect(of("plan", { did: "published", cutoff: "2026-12-01", tasks: 0, things: [], more: 0 }).body).toBe("");
  expect(saysOf("material", { there: true, label: "RM-1", facts: { conditions: ["excluded"] } } as never, format)).toBe("Excluded");
});
