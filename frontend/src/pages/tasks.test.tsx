/** Tasks (T122): the three views, one task opened, giving one, handing it over, and what happens when somebody else is quicker. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../App";
import { forget } from "../api/call";
import { giveTask, tasks, writeOn } from "../api/tasks";
import { pretend, type Scene } from "../made/server";
import { teamAnswers } from "../made/team";
import { FORM, PANEL, TASKS } from "../words/tasks";
import { choicesOf, choose } from "../test-choose";

let asked: { url: string; body?: Record<string, unknown> }[] = [];
/** In place of an answer, once: the connection is gone. */
let lost = "";
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const said = await answer(url, init);
    if (lost && url.endsWith(lost)) {
      lost = "";
      throw new TypeError("no connection");
    }
    return said;
  }));
};
const open = (at = "/tasks") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  [asked, lost] = [[], ""];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const rows = () =>
  waitFor(async () => {
    const all = [...(await screen.findByRole("table", { name: TASKS.title })).querySelectorAll("tbody tr:not([aria-hidden])")].map((r) => [...r.children].map((c) => c.textContent));
    expect(all.length).toBeGreaterThan(0);
    return all;
  });
const panel = (title: string) => screen.findByRole("complementary", { name: title });
const press = async (name: string, where: HTMLElement = document.body) => userEvent.click(await within(where).findByRole("button", { name }));
const dialog = () => screen.findByRole("dialog");
/** The question of the minute, at once. */
const minute = () => window.dispatchEvent(new Event("focus"));

it("My tasks: with whom, for how long, since when, by when and in which state; the longest first, and the menu says how many", async () => {
  serve();
  open();
  const { mine, team, done } = teamAnswers.tasks;
  const all = await rows();
  expect(all.map((r) => r[0])).toEqual(mine.rows.map((r) => r.title));
  expect(all[0]!.slice(1)).toEqual(["P/MO/00002", expect.stringMatching(/Ann Planner$/), "8", "11", "28 Dec 2026", "14 Dec 2026", "Open"]);
  expect(all.find((r) => r[0] === "Has it left?")!.slice(5)).toEqual(["18 Dec 2026", "16 Dec 2026", "Open, day passed"]);
  expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Task", "About", "Pending with", "Pending days", "Days in all", "Wanted by", "Last update", "Status"]);
  expect(screen.getByRole("tab", { name: /My tasks/ }).textContent).toBe(`My tasks${mine.total}`);
  expect(screen.getByRole("tab", { name: /Team/ }).textContent).toBe(`Team tasks${team.total}`);
  expect(screen.getByRole("tab", { name: /Completed/ }).textContent).toBe(`Completed${done.total}`);
  expect(screen.getByRole("link", { name: /^Tasks/ }).textContent).toBe(`Tasks${mine.total}`);
});
it("a phone has the button that gives a task too, outside the folded filters", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: /max-width/.test(query), media: query, addEventListener() {}, removeEventListener() {} }));
  serve();
  open();
  await press(TASKS.give);
  expect((await dialog()).textContent).toContain(FORM.who);
});
it("Team tasks of one person, and what is searched for, stand in the address", async () => {
  serve();
  const router = open("/tasks?view=team");
  await rows();
  await choose(screen.getByRole("combobox", { name: TASKS.person }), "Omar Planner");
  await waitFor(async () => expect((await rows()).map((r) => r[0])).toEqual(["Count it in the store"]));
  expect(router.state.location.search).toBe("?view=team&who=2");
  await choose(screen.getByRole("combobox", { name: TASKS.person }), "Omar Planner", "Ann Planner");
  await waitFor(async () => expect((await rows()).length).toBeGreaterThan(1));
  expect(new Set((await rows()).map((r) => /(Omar|Ann) Planner/.exec(r[2]!)![1]))).toEqual(new Set(["Omar", "Ann"]));
  await choose(screen.getByRole("combobox", { name: TASKS.person }), "Omar Planner");
  await userEvent.type(screen.getByRole("searchbox"), "nothing-like-it");
  await screen.findByText(TASKS.noneFits);
  await press("Take the filters off");
  await waitFor(() => expect(router.state.location.search).toBe("?view=team"));
});
it("Completed: with whom it was last, the day, and nothing more to press but writing", async () => {
  serve();
  open("/tasks?view=done&open=6");
  expect((await rows())[0]![0]).toBe("Order new labels");
  const one = await panel("Order new labels");
  await within(one).findByText(PANEL.history);
  expect(within(one).queryByRole("button", { name: PANEL.complete })).toBeNull();
  expect(within(one).getByRole("textbox", { name: PANEL.write })).toBeTruthy();
});
it("one task: who gave it, both clocks, what it is about then and now, and its whole history signed and dated", async () => {
  serve();
  open("/tasks?open=1");
  const one = await panel("Why does it still wait?");
  await within(one).findByText(PANEL.given("Ann Planner", "10 Dec 2026"));
  expect(within(one).getByRole("link", { name: "P/MO/00002" }).getAttribute("href")).toBe("/orders?view=all&open=P%2FMO%2F00002");
  expect(within(one).getByText(PANEL.then).nextSibling!.textContent).toBe("Late Material");
  const lines = within(one).getAllByRole("listitem").map((l) => l.textContent);
  expect(lines).toHaveLength(4);
  expect(lines[0]).toMatch(/^Ann Planner gave the task10 Dec 2026, \d\d:\d\d$/);
  expect(lines[1]).toContain("before “Why does it wait?”, then “Why does it still wait?”");
  expect(lines[1]).toContain("before 24 Dec 2026, then 28 Dec 2026");
  expect(lines[2]).toContain("From Omar Planner to Ann Planner");
  expect(lines[3]).toContain("They send it on Sunday.");
});
it("whoever has not got it may only write on it, and reads who can do more", async () => {
  serve("reads");
  open("/tasks?view=team&open=2");
  const one = await panel("Count it in the store");
  expect(await within(one).findByText(PANEL.notYours("Omar Planner"))).toBeTruthy();
  for (const name of [PANEL.complete, PANEL.hand, PANEL.change]) expect(within(one).queryByRole("button", { name })).toBeNull();
});

it("gives a task: three things to fill in, two of them needed, and one press more gives no second one", async () => {
  serve();
  open("/tasks?view=team");
  await rows();
  await press(TASKS.give);
  const form = await dialog();
  // The fold with more words is closed, so three stand there.
  expect(within(form).getAllByText(/^(What is to be done|Who does it|Wanted by)/)).toHaveLength(3);
  await press(FORM.give, form);
  expect(within(form).getByText(FORM.noTitle)).toBeTruthy();
  expect(within(form).getByText(FORM.noWho)).toBeTruthy();
  await userEvent.type(within(form).getByRole("textbox", { name: FORM.title }), "Ask for the drawing");
  await choose(within(form).getByRole("combobox", { name: FORM.who }), "2");
  lost = "/api/tasks"; // the server had it, and its answer did not arrive
  await press(FORM.give, form);
  await within(form).findByText(/Nexus does not answer/);
  await press(FORM.give, form);
  expect(await screen.findByText(FORM.given("Omar Planner", false))).toBeTruthy();
  const sent = asked.filter((a) => a.url === "/api/tasks" && a.body).map((a) => a.body!);
  expect(sent).toHaveLength(2);
  expect(sent[0]).toEqual(sent[1]);
  expect(sent[0]).toMatchObject({ title: "Ask for the drawing", who: 2, due: null, about: null });
  await waitFor(async () => expect((await rows()).map((r) => r[0])).toContain("Ask for the drawing"));
});
it("writes on a task: it says before that nothing can be changed afterwards", async () => {
  serve();
  open("/tasks?open=1");
  const one = await panel("Why does it still wait?");
  expect(await within(one).findByText(PANEL.writeMeans)).toBeTruthy();
  const box = within(one).getByRole("textbox", { name: PANEL.write });
  await userEvent.type(box, "Seen");
  await press(PANEL.add, one);
  await waitFor(() => expect(within(one).getAllByRole("listitem").at(-1)!.textContent).toContain("Ann Planner wrote"));
  expect(within(one).getAllByRole("listitem").at(-1)!.textContent).toContain("Seen");
  expect((box as HTMLTextAreaElement).value).toBe("");
  // What one did oneself is no news.
  minute();
  await waitFor(() => expect(asked.filter((a) => a.url.startsWith("/api/revision")).length).toBeGreaterThan(2));
  expect(screen.queryByText(TASKS.news)).toBeNull();
});
it("hands it over: the days with the person begin again, and it leaves my list", async () => {
  serve();
  open("/tasks?open=1");
  await press(PANEL.hand, await panel("Why does it still wait?"));
  const form = await dialog();
  const who = within(form).getByRole("combobox", { name: FORM.to });
  await waitFor(async () => expect((await choicesOf(who)).length).toBeGreaterThan(1));
  expect((await choicesOf(who)).filter((name) => name.includes("Ann"))).toEqual([]);
  await choose(who, "2");
  await press(PANEL.hand, form);
  expect(await screen.findByText(FORM.given("Omar Planner", false))).toBeTruthy();
  await waitFor(async () => expect((await rows()).map((r) => r[0])).not.toContain("Why does it still wait?"));
  await waitFor(() => expect(screen.getByRole("link", { name: /^Tasks/ }).textContent).toBe("Tasks3"));
});
it("completes it only after a second word, since nobody can open it again", async () => {
  serve();
  open("/tasks?open=3");
  await press(PANEL.complete, await panel("Ask for a day"));
  await press("Cancel", await screen.findByRole("alertdialog"));
  expect(asked.some((a) => a.url.endsWith("/done"))).toBe(false);
  await press(PANEL.complete, await panel("Ask for a day"));
  await press(PANEL.sure.confirm, await screen.findByRole("alertdialog"));
  expect(await screen.findByText(PANEL.done("Ask for a day"))).toBeTruthy();
  await waitFor(() => expect(screen.getByRole("tab", { name: /Completed/ }).textContent).toBe("Completed2"));
});
it("two windows: the second is told that the first was quicker, and by whom, and sees the task as it is", async () => {
  serve("another");
  open("/tasks?open=1");
  const one = await panel("Why does it still wait?");
  await press(PANEL.hand, one);
  const form = await dialog();
  await waitFor(async () => expect((await choicesOf(within(form).getByRole("combobox"))).length).toBeGreaterThan(1));
  await choose(within(form).getByRole("combobox"), "2");
  await press(PANEL.hand, form);
  expect(await screen.findByText(teamAnswers.tasks.refusals.changed.body.message)).toBeTruthy();
  expect(teamAnswers.tasks.refusals.changed.body.message).toContain("Ann Planner");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});
it("a page that is left open says that somebody changed something, shows it, and keeps what is being typed", async () => {
  serve();
  open("/tasks?open=1");
  const one = await panel("Why does it still wait?");
  const box = (await within(one).findByRole("textbox", { name: PANEL.write })) as HTMLTextAreaElement;
  await userEvent.type(box, "Half a sen");
  expect(screen.queryByText(TASKS.news)).toBeNull();
  await writeOn(1, "It came this morning.", crypto.randomUUID()); // in another window
  await giveTask({ title: "Another one", words: "", due: null }, 1, null, crypto.randomUUID());
  minute();
  expect(await screen.findByText(TASKS.news)).toBeTruthy();
  expect(await within(one).findByText("It came this morning.")).toBeTruthy();
  await waitFor(async () => expect((await rows()).map((r) => r[0])).toContain("Another one"));
  expect(box.value).toBe("Half a sen");
  expect((await tasks("mine")).total).toBe(5);
});

it("nothing there, no connection, a task that is not there: each is said", async () => {
  serve("calm");
  const { unmount } = render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/tasks"] })} />);
  expect(await screen.findByText(TASKS.none.mine)).toBeTruthy();
  unmount();
  serve("failed");
  open();
  expect(await screen.findByText(TASKS.failed)).toBeTruthy();
});
it("the number of a task that nobody gave", async () => {
  serve();
  open("/tasks?open=999");
  expect(await panel(PANEL.gone)).toBeTruthy();
});
it("before the first plan the tasks are there too", async () => {
  serve("noplan");
  open();
  expect((await rows())[0]![0]).toBe("Why does it still wait?");
});
it("switched off: no page, no entry in the menu, and the question of the minute asks for nothing more", async () => {
  vi.stubEnv("VITE_ON", "overview,settings");
  serve();
  const router = open();
  await waitFor(() => expect(router.state.location.pathname).toBe("/materials"));
  expect(screen.queryByRole("link", { name: /^Tasks/ })).toBeNull();
  expect(asked.some((a) => /revision|tasks|people/.test(a.url) && !a.url.includes("revision="))).toBe(false);
  minute();
  await waitFor(() => expect(asked.some((a) => a.url === "/api/revision")).toBe(true));
});
