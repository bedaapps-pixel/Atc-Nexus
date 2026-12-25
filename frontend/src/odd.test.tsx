/** “What looks odd”, on Data, before new files are published. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "./api/call";
import type { Odd as Answer, OddRow } from "./api/odd";
import { App } from "./App";
import { pretend, type Scene } from "./made/server";
import { AI } from "./words/ask";
import { askWhy, ODD, whatIsOdd } from "./words/odd";

let asked: { url: string; body?: Record<string, unknown> }[] = [];
let broken = false;
let learning: Answer["learning"] = null;
const open = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
    if (broken && url.endsWith("/odd")) return Promise.resolve(new Response(JSON.stringify({ code: "fault", message: "Nexus could not do that." }), { status: 500 }));
    if (learning && url.endsWith("/odd")) return Promise.resolve(new Response(JSON.stringify({ total: 0, rows: [], learning })));
    return answer(url, init);
  }));
  render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/data"] })} />);
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked = [];
  broken = false;
  learning = null;
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const table = async () => within(await screen.findByRole("table", { name: ODD.table }));

describe("new files that wait", () => {
  it("shows what looks odd with both figures, and the plan can be published all the same", async () => {
    open("files");
    const row = within((await (await table()).findByText("CF-0800")).closest("tr")!);
    expect(row.getByText("2,140 KG")).toBeTruthy();
    expect(row.getByText("21,400 KG")).toBeTruthy();
    expect(row.getByText("A digit too many?")).toBeTruthy();
    expect(screen.getByRole("heading", { name: ODD.title(4, 4) })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Publish the plan of/ })).toBeTruthy();
  });
  it("“It is right” says who, counts one less, and is undone", async () => {
    open("files");
    const row = within((await (await table()).findByText("TC-0007")).closest("tr")!);
    await userEvent.click(row.getByRole("button", { name: ODD.right }));
    expect(await screen.findByText(ODD.isRight("Ann Planner"))).toBeTruthy();
    expect(screen.getByRole("heading", { name: ODD.title(3, 4) })).toBeTruthy();
    expect(asked.at(-1)).toMatchObject({ url: "/api/uploads/5/odd/right", body: { key: "zero TC-0007 PC", right: true } });
    await userEvent.click(screen.getByRole("button", { name: ODD.undo }));
    expect(await screen.findByRole("heading", { name: ODD.title(4, 4) })).toBeTruthy();
  });
  it("“Ask why” asks the assistant with what stands in the files", async () => {
    open("files");
    const row = within((await (await table()).findByText("CF-0800")).closest("tr")!);
    await userEvent.click(row.getByRole("button", { name: ODD.ask }));
    await waitFor(() => expect(asked.find((x) => x.url === "/api/ai/ask")?.body?.question).toMatch(/the stock of CF-0800 is 2,140 KG.*say 21,400 KG/));
  });
  it("“Ask why” says so while another answer is being written, and sends nothing", async () => {
    open("files");
    const row = within((await (await table()).findByText("CF-0800")).closest("tr")!);
    const count = () => asked.filter((x) => x.url === "/api/ai/ask").length;
    await userEvent.click(row.getByRole("button", { name: ODD.ask }));
    await waitFor(() => expect(count()).toBe(1));
    await userEvent.click(row.getByRole("button", { name: ODD.ask }));
    expect(await screen.findByText(AI.still)).toBeTruthy();
    expect(count()).toBe(1);
  });
  it("says how many orders left while nobody can say yet whether that is many", async () => {
    learning = { left: 1240, seen: 2, needed: 5 };
    open("files");
    expect(await screen.findByText(ODD.learning("1,240 orders", learning))).toBeTruthy();
    expect(ODD.learning("1 order", { left: 1, seen: 0, needed: 5 })).toMatch(/^1 order of the plan in use is not /);
  });
  it("is not there without new files, for whoever cannot see them, and while it is switched off", async () => {
    open("theirs");
    await screen.findByText(/Omar Planner uploaded/);
    expect(asked.some((x) => x.url.includes("/odd"))).toBe(false);
  });
  it("stops nobody when it cannot be worked out", async () => {
    broken = true;
    open("files");
    expect(await screen.findByText(ODD.failed)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Publish the plan of/ })).toBeTruthy();
  });
});

describe("the words", () => {
  const say = { number: (n: number) => n.toLocaleString("en"), days: (n: number) => `${n} days` };
  const x = { code: "PB-1", ref: "MO/1", po: "P1", file: "orders" } as OddRow;
  it.each([
    [{ kind: "stock", times: 10 }, "10 times the stock"],
    [{ kind: "stock", times: 0.1 }, "only 1/10 of the stock"],
    [{ kind: "need", times: 7.04 }, "7 times the need, most of it in MO/1"],
    [{ kind: "need", times: 7, ref: "", perhaps: "new_orders" }, "7 times the need"],
    [{ kind: "need", times: 0.125, perhaps: "finished" }, "only 1/8 of the need, most of it because MO/1 is not in them"],
    [{ kind: "one_need", times: 10 }, "MO/1 asks for 10 times as much"],
    [{ kind: "one_need", times: 0.125 }, "MO/1 asks for only 1/8 of what it did"],
    [{ kind: "unit" }, "the orders ask for it in another unit"],
    [{ kind: "moved", times: -200 }, "the delivery moved 200 days earlier"],
  ])("%o", (of, words) => expect(whatIsOdd({ ...x, ...of } as OddRow, say)).toBe(words));
  it("asks nothing about an order that is not known, or not in the plan", () => {
    const asked = (of: Partial<OddRow>) => askWhy({ ...x, kind: "need", ...of }, "1", "2");
    expect(asked({ perhaps: "changed" })).toContain("MO/1 changed the most. What does the plan say of that order");
    expect(asked({ perhaps: "finished" })).toContain("because MO/1 is not in them. What does the plan say of that order");
    // Nothing knows that number yet, so nothing would hide it from the AI.
    expect(asked({ perhaps: "new_order" })).not.toContain("MO/1");
    expect(asked({ perhaps: "new_order" })).toContain("one order that is new in them. Which orders of the plan ask for it");
    expect(asked({ ref: "", perhaps: "new_orders" })).toMatch(/say 2\. Which orders of the plan ask for it/);
  });
  it("each kind has a question that says that the files are not published", () => {
    for (const kind of ["stock", "zero", "need", "one_need", "unit", "moved", "left"] as const) expect(askWhy({ ...x, kind }, "1", "2")).toMatch(/not published yet|wait to be published/);
  });
});
