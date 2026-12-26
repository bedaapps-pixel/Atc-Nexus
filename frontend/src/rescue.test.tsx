/** The rescue plan in the panel of an order, on the made-up plant. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { to } from "./addresses";
import { forget } from "./api/call";
import type { Rescue } from "./api/rescue";
import { App } from "./App";
import { pretend } from "./made/server";
import { choicesOf, choose } from "./test-choose";
import { GIVE, RESCUE } from "./words/rescue";

const HARD = "P/MO/26271";
let sent: { url: string; body: Record<string, unknown> }[] = [];
/** `change`: what the plan says in place of the made-up one. `refuse`: the task that does not arrive the first time. */
const serve = (change: (r: Rescue) => Rescue = (r) => r, refuse = 0) => {
  const made = pretend();
  let tasks = 0;
  sent = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST" && url.endsWith("/api/tasks")) {
      sent.push({ url, body: JSON.parse(String(init.body)) });
      if (++tasks === refuse) return Response.json({ code: "fault", message: "Nexus could not do that. Try again." }, { status: 500 });
    }
    const r = await made(url, init);
    return /\/rescue\?/.test(url) && r.ok ? Response.json(change(await r.json())) : r;
  });
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  serve();
});
const open = async (part = "rescue") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [to.orders({ view: "all", open: HARD, part })] });
  render(<RouterProvider router={router} />);
  // The panel that waits is another one than the panel that is there.
  await screen.findByRole("heading", { name: part ? /^Rescue plan for/ : "What to do" });
  return router;
};
const panel = () => within(screen.getByRole("complementary"));
const steps = () => panel().getAllByRole("listitem").map((x) => x.textContent);

it("opens from what is to be done, and goes back to the order", async () => {
  const router = await open("");
  await userEvent.click(await panel().findByRole("button", { name: RESCUE.open }));
  expect(await screen.findByText("Its planned start")).toBeTruthy();
  expect(router.state.location.search).toContain("part=rescue");
  await userEvent.click(panel().getByRole("button", { name: RESCUE.back }));
  expect(await screen.findByRole("heading", { name: "What to do" })).toBeTruthy();
});

it("says each step in turn, why, and whom it touches", async () => {
  await open();
  await panel().findByText("If all 4 steps come through by 8 Jan 2027");
  const said = steps();
  expect(said[0]).toMatch(/^1\. Move 1 PC of BM-0170 from order P\/MO\/26243.*waits for RB-0025 in any case and stays Data Issue\. It then lacks 1 PC, to be bought\./);
  expect(said[1]).toMatch(/^2\. Call Norrvik Steel, for 551\.6 KG of CS-0023.*P02988 is 33 days late.*13 other orders wait for the same delivery, so it helps them too/);
  expect(said[2]).toMatch(/^3\. Buy 7 PC of BM-0360, here by 8 Jan 2027.*Not enough of it is ordered/);
  expect(panel().getByText(RESCUE.note)).toBeTruthy();
});

it("compares both orders of a move where it stands", async () => {
  await open();
  await userEvent.click(await panel().findByRole("button", { name: RESCUE.compare }));
  expect(await panel().findByRole("table", { name: /1 PC of BM-0170 from P\/MO\/26243/ })).toBeTruthy();
});

it("names no day while something is wrong in the files, or when it is too late", async () => {
  serve((r) => ({ ...r, then: { day: null, by: null, why: "check" } }));
  await open();
  expect(await panel().findByText("Not known yet")).toBeTruthy();
});

it("opens pages that look as far as the start of this order", async () => {
  serve((r) => ({ ...r, months: 14 }));
  await open();
  await panel().findByText("If all 4 steps come through by 8 Jan 2027");
  const doors = [RESCUE.message, RESCUE.request].flatMap((name) => panel().getAllByRole("link", { name }));
  expect(doors).toHaveLength(3);
  for (const door of doors) expect(door.getAttribute("href")).toMatch(/[?&]months=14\b/);
});

it("says what the supplier promised already", async () => {
  serve((r) => ({ ...r, steps: r.steps.map((s) => (s.do === "call" ? { ...s, promised: ["2027-01-04", "2027-01-22"] } : s)) }));
  await open();
  expect(await panel().findByText(/They promised it for 4 Jan 2027 and 22 Jan 2027, which the files do not have yet\./)).toBeTruthy();
});

it("gives every step to a person, and only what is ticked", async () => {
  await open();
  await userEvent.click(await panel().findByRole("button", { name: GIVE.open(4) }));
  const form = within(await screen.findByRole("dialog"));
  await userEvent.click(form.getAllByRole("checkbox")[0]!);
  await userEvent.click(form.getByRole("button", { name: GIVE.save(3) }));
  expect(form.getAllByText(GIVE.noWho)).toHaveLength(3);
  expect(sent).toHaveLength(0);
  for (const who of form.getAllByRole("combobox")) await choose(who, (await choicesOf(who)).at(-1)!);
  await userEvent.click(form.getByRole("button", { name: GIVE.save(3) }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent.map((s) => [s.body.title, s.body.due, s.body.about, s.body.names])).toEqual([
    ["Ask Norrvik Steel for a day for 551.6 KG of CS-0023 (P02988)", "2027-01-08", { kind: "order", key: HARD }, ["CS-0023"]],
    ["Buy 7 PC of BM-0360, here by 8 Jan 2027", "2027-01-08", { kind: "order", key: HARD }, ["BM-0360"]],
    ["Buy 633.67 KG of PK-0120, here by 8 Jan 2027", "2027-01-08", { kind: "order", key: HARD }, ["PK-0120"]],
  ]);
  expect(new Set(sent.map((s) => s.body.key)).size).toBe(3);
});

it("gives none twice when one of them fails, and goes on from there", async () => {
  serve(undefined, 2);
  await open();
  await userEvent.click(await panel().findByRole("button", { name: GIVE.open(4) }));
  const form = within(await screen.findByRole("dialog"));
  for (const who of form.getAllByRole("combobox")) await choose(who, (await choicesOf(who)).at(-1)!);
  await userEvent.click(form.getByRole("button", { name: GIVE.save(4) }));
  expect(await form.findByText(/Nexus could not do that\. Try again\. 1 of 4 are given/)).toBeTruthy();
  await userEvent.click(form.getByRole("button", { name: GIVE.save(3) }));
  await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  // The one that failed carries the same key both times, so the server writes it once.
  expect(sent.map((s) => s.body.title)).toHaveLength(5);
  expect(sent[1]!.body.key).toBe(sent[2]!.body.key);
});
