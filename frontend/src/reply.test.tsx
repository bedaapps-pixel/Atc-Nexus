/** The reply of a supplier, from the paste to the promise beside its delivery, on the made-up plant. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { to } from "./addresses";
import { forget } from "./api/call";
import type { Reply, Row } from "./api/reply";
import { App } from "./App";
import { pretend, type Scene } from "./made/server";
import { also, DOUBT, PROMISED, REPLY, TWO, UNREAD } from "./words/reply";

const KEY = "supplier:Norrvik Steel";
let sent: { url: string; body: unknown }[] = [];
let answers: typeof fetch;
const serve = (scenes: Scene[] = [], change: (r: Reply) => Reply = (r) => r) => {
  answers = pretend(...scenes);
  sent = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") sent.push({ url, body: init.body instanceof FormData ? Object.fromEntries(init.body) : JSON.parse(String(init.body)) });
    const r = await answers(url, init);
    return /\/replies\/[\w-]+$/.test(url) && r.ok ? Response.json(change(await r.json())) : r;
  });
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  serve();
});
const open = async (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
/** Written on the server before the page opens it: it is read by then. */
const there = async (change?: (r: Reply) => Reply, scenes: Scene[] = []) => {
  serve(scenes, change);
  const body = new FormData();
  body.set("key", "00000000-0000-4000-8000-000000000001");
  body.set("supplier", KEY);
  body.set("text", "Dear Ann");
  const r = (await (await answers("/api/replies", { method: "POST", body })).json()) as Reply;
  for (let i = 0; i < 2; i++) await answers(`/api/replies/${r.key}`);
  const router = await open(to.reply({ key: r.key }));
  await screen.findByRole("heading", { name: "What they wrote" });
  return router;
};
const lines = () => within(screen.getByRole("heading", { name: REPLY.lines }).closest("section")!);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const lastRows = (end: string) => (sent.filter((s) => s.url.endsWith(end)).at(-1)?.body as { rows: Row[] } | undefined)?.rows;

it("is asked for in the panel of the supplier, and sent once as words", async () => {
  const router = await open(to.supplier(KEY));
  await userEvent.click(await screen.findByRole("button", { name: REPLY.open }));
  expect(await screen.findByRole("heading", { name: "A reply from Norrvik Steel" })).toBeTruthy();
  expect((screen.getByRole("button", { name: REPLY.read }) as HTMLButtonElement).disabled).toBe(true);
  await userEvent.type(screen.getByLabelText(REPLY.paste), "Dear Ann");
  await press(REPLY.read);
  expect(await screen.findByRole("heading", { name: REPLY.reading })).toBeTruthy();
  expect(sent.filter((s) => s.url === "/api/replies").map((s) => s.body)).toEqual([{ key: expect.stringMatching(/^[\w-]{36}$/), supplier: KEY, text: "Dear Ann" }]);
  expect(router.state.location.pathname).toMatch(/^\/procurement\/reply\/[\w-]{36}$/);
  expect(await screen.findByRole("heading", { name: REPLY.lines }, { timeout: 8000 })).toBeTruthy();
}, 15_000);

it("takes a file or words, never both", async () => {
  await open(to.reply({ supplier: KEY }));
  await screen.findByLabelText(REPLY.paste);
  await userEvent.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, new File(["x"], "answer.txt"));
  await userEvent.type(screen.getByLabelText(REPLY.paste), "Dear");
  expect(screen.getByText(REPLY.one)).toBeTruthy();
  expect((screen.getByRole("button", { name: REPLY.read }) as HTMLButtonElement).disabled).toBe(true);
  await userEvent.clear(screen.getByLabelText(REPLY.paste));
  await press(REPLY.read);
  await waitFor(() => expect(sent.some((s) => s.url === "/api/replies" && (s.body as { file: File }).file.name === "answer.txt")).toBe(true));
});

it("ticks what the words hold, and leaves the rest to the person", async () => {
  await there();
  const ticks = lines().getAllByRole("checkbox").map((x) => (x as HTMLInputElement).checked);
  expect(ticks).toEqual([true, true, false, false]);
  expect(lines().getByText(TWO)).toBeTruthy();
  expect(lines().getByText("No day given. Ask again")).toBeTruthy();
  await press("5 Feb 2027");
  expect(lines().queryByText(TWO)).toBeNull();
  await screen.findByRole("button", { name: "Keep 3 promises" });
  expect(document.querySelectorAll("mark").length).toBe(4);
});

it("asks for what is missing in a line that is ticked", async () => {
  await there();
  await userEvent.click(lines().getAllByRole("checkbox")[3]!);
  expect(screen.getByText(REPLY.fill)).toBeTruthy();
  expect((screen.getByRole("button", { name: /^Keep/ }) as HTMLButtonElement).disabled).toBe(true);
});

it("says which orders it helps, with the quantity as it was changed", async () => {
  await there();
  await screen.findByRole("heading", { name: /gets? a day to start/ });
  const qty = lines().getAllByRole("textbox")[0]!;
  await userEvent.clear(qty);
  await userEvent.type(qty, "50");
  await waitFor(() => expect(lastRows("/effect")?.[0]).toEqual({ n: 0, qty: 50, day: "2027-01-04" }));
});

it("is kept once, and then says who kept what", async () => {
  await there();
  await press("Keep 2 promises");
  expect(await screen.findByText(/Ann Planner kept these promises on/)).toBeTruthy();
  expect(lastRows("/keep")).toEqual([{ n: 0, qty: 110.03, day: "2027-01-04" }, { n: 1, qty: 73.36, day: "2027-01-22" }]);
  expect(screen.queryByRole("button", { name: /^Keep/ })).toBeNull();
  expect(lines().getAllByText(REPLY.kept)).toHaveLength(2);
  expect(lines().getAllByText(REPLY.notKept)).toHaveLength(2);
});

it("copies the days with their heads", async () => {
  await there();
  const wrote = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText: wrote } }));
  await userEvent.click(screen.getByRole("button", { name: REPLY.copy }));
  await waitFor(() => expect(wrote).toHaveBeenCalledWith("PO\tMaterial\tQuantity\tUnit\tNew day\nP03230\tSC-1200\t110.03\tKG\t2027-01-04\nP03230\tSC-1200\t73.36\tKG\t2027-01-22"));
});

it("stands beside the delivery, and can be taken back", async () => {
  await there();
  await press("Keep 2 promises");
  await screen.findByText(/Ann Planner kept these promises on/);
  await press(REPLY.back);
  expect(await screen.findByText("Promised: 110.03 KG on 4 Jan 2027")).toBeTruthy();
  await userEvent.click(screen.getAllByRole("button", { name: PROMISED.back })[0]!);
  await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: PROMISED.back }));
  await waitFor(() => expect(screen.queryByText("Promised: 110.03 KG on 4 Jan 2027")).toBeNull());
  expect(screen.getByText("Promised: 73.36 KG on 22 Jan 2027")).toBeTruthy();
});

it("says of a kept reply when nothing of it is open any more", async () => {
  await there();
  await screen.findByRole("heading", { name: /a day to start/ });
  const made = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (url.endsWith("/effect") ? Response.json({ revision: 1, rows: 0, gets: [], still: 0, earlier: 0, later: 0 }) : made(url, init)));
  await press("Keep 2 promises");
  expect(await screen.findByText(REPLY.effectOver)).toBeTruthy();
  expect(screen.queryByRole("heading", { name: /a day to start/ })).toBeNull();
});

it("says which day stands again before a promise is taken back", () => {
  const day = (iso: string) => iso;
  expect(PROMISED.backMeans(day, "2027-01-22", ["2027-01-04"])).toContain("2027-01-22 is not shown any more. What they promised before stands again: 2027-01-04. Who");
  expect(PROMISED.backMeans(day, "2027-01-22", [])).toContain("not shown any more. Who");
});

it("has words for every reason that nothing was read", () => {
  for (const why of ["declined", "long", "month", "away", "off", "no_plan", "not_allowed", "key", "credit"]) expect(UNREAD[why], why).toBeTruthy();
});

it("says why it was not read, and when nothing is in it", async () => {
  await there(undefined, ["ai_fails"]);
  expect(screen.getByText(UNREAD.declined!)).toBeTruthy();
});
it("says when no open delivery is named", async () => {
  await there((r) => ({ ...r, found: [] }));
  expect(screen.getByText(REPLY.none.title)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Keep/ })).toBeNull();
});

it("shows words that look like a page as words", async () => {
  await there((r) => ({ ...r, pieces: ["<img src=x onerror=alert(1)>", ...r.pieces] }));
  expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeTruthy();
});

it("is not offered to whoever may not ask the AI", async () => {
  serve(["reads"]);
  await open(to.supplier(KEY));
  await screen.findByRole("button", { name: "Copy the message" });
  expect(screen.queryByRole("button", { name: REPLY.open })).toBeNull();
});

it("says in one line what else changes", () => {
  const o = { n: 1, ref: "a", sec: "", product: "", start: "", ready: "", waited: [] };
  expect(also({ revision: 1, rows: 1, gets: [{ ...o, onTime: true }, { ...o, onTime: false }], still: 1, earlier: 2, later: 0 })).toBe("1 on their planned day, 1 later. 2 more would start earlier than now. 1 more is helped by it and still waits for something else.");
  expect(also({ revision: 1, rows: 1, gets: [], still: 0, earlier: 0, later: 0 })).toBe("");
});

it("a line whose sentence names another delivery says so and is not ticked", async () => {
  await there((r) => ({ ...r, found: r.found.map((f, i) => (i ? f : { ...f, doubt: "delivery" as const })) }));
  expect(lines().getByText(DOUBT.delivery)).toBeTruthy();
  const [first, second] = lines().getAllByRole<HTMLInputElement>("checkbox");
  expect([first!.checked, second!.checked]).toEqual([false, true]);
  await userEvent.click(first!);
  expect(first!.checked).toBe(true);
});
