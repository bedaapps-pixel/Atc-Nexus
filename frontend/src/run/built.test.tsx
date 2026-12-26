/** Ask AI builds a report from nothing (T153), and a Super Admin shows one to everyone. What is answered is what the server said (made/built.ts). */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyReports } from "../api/reports";
import { forget } from "../api/call";
import { App } from "../App";
import { answers } from "../made/answers";
import { builtAnswers } from "../made/built";
import { lookAnswers } from "../made/looks";
import { pretend, type Scene } from "../made/server";
import type { BuiltAnswers, LookAnswers } from "../made/shape";
import { forgetMyReports } from "../my-reports";
import { AI } from "../words/ask";
import { MY, REPORTS } from "../words/reports";
import { RUN } from "../words/run";
import { PACE } from "./page";
import { runNow, setRun } from "./store";

const real = builtAnswers as unknown as BuiltAnswers;
const plain = (lookAnswers as unknown as LookAnswers).first.own;
const at = `/reports/${real.id}`;
const NAME = "Suppliers to call";
let asked: { url: string; body?: Record<string, unknown> }[] = [];
let instead: ((url: string, body?: Record<string, unknown>) => [number, unknown] | undefined) | undefined;
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    asked.push({ url, body });
    const other = instead?.(url, body);
    return other ? new Response(JSON.stringify(other[1]), { status: other[0], headers: { "Content-Type": "application/json" } }) : answer(url, init);
  }));
};
const posted = (url: string) => asked.filter((a) => a.body && a.url === url);
const long = { timeout: 15_000 };
const opens = (to: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [to] });
  render(<RouterProvider router={router} />);
  return () => router.state.location.pathname;
};
const table = (name = NAME) => screen.findByRole("table", { name }, long);
const strip = (name: string) => screen.findByRole("group", { name }, long).then(within);
/** As the person asks for it on the list of the reports. */
const builds = async () => {
  const where = opens("/reports");
  await userEvent.click(await screen.findByRole("button", { name: MY.build }, long));
  const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: /question/i });
  await waitFor(() => expect(box.value).toBe(MY.begins));
  await userEvent.type(box, "the suppliers to call{Enter}");
  await waitFor(() => expect(runNow()?.mode).toBe("done"), long);
  return where;
};
/** As the server says it of a person whose reports stand so. */
const own = (of: Partial<MyReports>) => { instead = (url) => (url.startsWith("/api/my-reports?") ? [200, { ...plain, version: 1, ...of, rows: {} }] : undefined); };
const press = async (name: string) => userEvent.click(await screen.findByRole("button", { name }, long));

beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(9000);
  forget();
  forgetMyReports();
  localStorage.clear();
  asked = [];
  instead = undefined;
  Object.assign(PACE, { way: 1, press: 1, rest: 10 });
  serve();
});
afterEach(() => {
  cleanup();
  setRun(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a report that is built", () => {
  it("is begun in the box of Ask AI, comes step by step, and stands first in the list", async () => {
    const where = await builds();
    expect(where()).toBe("/reports");
    expect(posted("/api/ai/look").map((a) => a.body!.step)).toEqual([1, 3, 4, 5, 7]);
    const rows = within(screen.getByRole("table", { name: "Reports" })).getAllByRole("row").slice(1);
    expect(within(rows[0]!).getByRole("link", { name: NAME }).getAttribute("href")).toBe(at);
    expect(within(rows[0]!).getByText(MY.mine)).toBeTruthy();
    expect(within(rows[0]!).getByText(MY.you)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Overdue incoming" })).toBeNull();
    await userEvent.click(within(rows[0]!).getByRole("link", { name: NAME }));
    await table();
    const over = within(await screen.findByRole("region", { name: MY.over }));
    expect(over.getByRole("definition").textContent).toBe("3");
    expect(over.getByRole("region", { name: "When they were due" }).textContent).toContain(MY.from("Overdue incoming"));
    expect((await strip(MY.yours)).queryByRole("button", { name: MY.original })).toBeNull();
    expect(screen.getByText(/Counted by Nexus from the rows of/)).toBeTruthy();
  }, 40_000);
  it("counts another table by what is chosen on the page, and says what it does not go by", async () => {
    await builds();
    await userEvent.click(screen.getByRole("link", { name: NAME }));
    await table();
    await userEvent.type(screen.getByRole("searchbox"), "Norrvik");
    await waitFor(() => expect(posted(`/api${at}/over`).at(-1)!.body).toMatchObject({ q: "Norrvik", chosen: {} }), long);
    await screen.findByText(new RegExp(MY.apart(["the search"])), {}, long);
  }, 40_000);
  it("goes off the list with one Undo, with the old one back, and is not lost", async () => {
    await builds();
    await userEvent.click(within(screen.getByRole("region", { name: new RegExp(`^${RUN.card}`) })).getByRole("button", { name: RUN.undo }));
    await screen.findByRole("link", { name: "Overdue incoming" }, long);
    expect(screen.queryByRole("link", { name: NAME })).toBeNull();
    await press(MY.removed("1"));
    await userEvent.click(await screen.findByRole("button", { name: MY.backOf(NAME) }));
    await screen.findByRole("link", { name: NAME }, long);
  }, 40_000);
  it("of somebody else is not there, and says so without sending anybody away", async () => {
    instead = (url) => (url.startsWith(`/api${at}`) ? [404, { code: "gone", message: "This report is not there." }] : undefined);
    const where = opens(at);
    await screen.findByText(MY.notThere, {}, long);
    expect(where()).toBe(at);
    await press(MY.toAll);
    await waitFor(() => expect(where()).toBe("/reports"));
  }, 40_000);
  it("leaves what the person has typed in the box", async () => {
    opens("/reports");
    await press(AI.open);
    const box = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: /question/i });
    await userEvent.type(box, "What is late?");
    await press(MY.build);
    await waitFor(() => expect(document.activeElement).toBe(box));
    expect(box.value).toBe("What is late?");
  }, 40_000);
});

describe("what stands over one that was built", () => {
  const late = (answers.report as unknown as Record<string, { rows: unknown[] }>).late!;
  const head = { id: "f1", title: "Lines", about: "" };
  const refused = "Another large list is being read just now.";
  const look = { name: NAME, over: { figures: [{ ...head, refused, waits: true }], charts: [] }, rules: [], bars: {}, only: "", asks: "Days late above 30", sorted: "", sort: [], group: "" };
  const has = () => own({ built: [{ id: real.id, name: NAME, one: "One line", page: "Procurement", own: true }] });
  it("is asked for again until it is there, and which rows it holds is said", async () => {
    has();
    const mine = instead!;
    let times = 0;
    instead = (url, body) => {
      if (url.startsWith(`/api${at}?`)) return [200, { ...late, id: real.id, name: NAME, look }];
      if (url !== `/api${at}/over`) return mine(url, body);
      return [200, { figures: [++times < 2 ? { ...head, refused, waits: true } : { ...head, kind: "number", values: [{ value: 7, unit: "" }], more: 0 }], charts: [] }];
    };
    opens(at);
    await table();
    expect(screen.getByText(MY.asks("Days late above 30"))).toBeTruthy();
    const figure = () => within(screen.getByRole("region", { name: MY.over })).getByRole("definition").textContent;
    expect(figure()).toContain(refused);
    await waitFor(() => expect(figure()).toBe("7"), long);
    expect(posted(`/api${at}/over`).at(-1)!.body!.rows).toHaveLength(late.rows.length);
    const { length } = posted(`/api${at}/over`);
    await new Promise((r) => setTimeout(r, 2000));
    expect(posted(`/api${at}/over`)).toHaveLength(length); // it is there, and nothing goes on asking
  }, 40_000);
  it("is not that of all rows under a choice, where only the first of them are here", async () => {
    has();
    const mine = instead!;
    const [figure, cut] = [{ ...head, kind: "number", values: [{ value: 9999, unit: "" }], more: 0 }, "Only the first 5,000 rows are on this page."];
    instead = (url, body) => {
      if (url.startsWith(`/api${at}?`)) return [200, { ...late, id: real.id, name: NAME, look: { ...look, over: { figures: [figure], charts: [] }, first: 9999 } }];
      return url === `/api${at}/over` ? [200, { figures: [{ ...head, refused: cut }], charts: [] }] : mine(url, body);
    };
    opens(`${at}?q=a`); // every row that is here fits
    await screen.findByText(cut, {}, long);
    expect(posted(`/api${at}/over`).at(-1)!.body).toMatchObject({ q: "a" });
    expect(screen.queryByText("9,999")).toBeNull();
  }, 40_000);
});

describe("for everyone", () => {
  it("is a press of a Super Admin, who is told what everybody will see, and can take it back", async () => {
    await builds();
    await userEvent.click(screen.getByRole("link", { name: NAME }));
    await table();
    await userEvent.click((await strip(MY.yours)).getByRole("button", { name: MY.forAll }));
    const asks = within(await screen.findByRole("alertdialog"));
    expect(asks.getByText(/^Everybody who opens Suppliers to call sees it as you do now: 1 figure; 1 chart; 1 column with bars/)).toBeTruthy();
    expect(posted("/api/my-reports/everyone/show")).toHaveLength(0);
    await userEvent.click(asks.getByRole("button", { name: MY.sure.show.yes }));
    const all = await strip(MY.setUp("Pat", "2 Dec 2026"));
    expect(posted("/api/my-reports/everyone/show").at(-1)!.body).toEqual({ report: real.id, version: expect.any(Number) });
    await userEvent.click(all.getByRole("button", { name: MY.onlyMe }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: MY.sure["only-me"].yes }));
    await strip(MY.yours);
  }, 40_000);
  it("is not offered to anybody else", async () => {
    serve("reads");
    own({ changed: ["late"], names: { late: "Mine" } });
    opens("/reports/late");
    const all = await strip(MY.changed);
    expect(all.queryByRole("button", { name: MY.forAll })).toBeNull();
    expect(all.getByRole("button", { name: MY.original })).toBeTruthy();
  }, 40_000);
  const who = { who: "Pat", at: "2026-12-21T06:00:00+00:00" };
  for (const [what, of, says, has, hasNot] of [
    ["who follows it", { everyone: { late: { ...who, own: false } } }, MY.setUp("Pat", "21 Dec 2026"), [MY.original, MY.onlyMe, MY.offAll], [MY.asAll, MY.forAll]],
    ["who has one of their own", { changed: ["late"], everyone: { late: { ...who, own: true } } }, MY.changed, [MY.original, MY.asAll, MY.forAll], [MY.onlyMe]],
    ["who wants it as Nexus has it", { everyone: { late: { ...who, own: true } } }, MY.nexus, [MY.asAll], [MY.original, MY.forAll]],
    ["whose list does not have it", { removed: ["late"] }, MY.off, [MY.back, MY.offAll], [MY.backAll]],
    ["when nobody's list has it", { removed: ["late"], offAll: ["late"] }, MY.offForAll, [MY.back, MY.backAll], [MY.offAll]],
    ["who brought it back for themselves", { offAll: ["late"] }, MY.offForAll, [MY.backAll], [MY.back]],
  ] as [string, Partial<MyReports>, string, string[], string[]][]) {
    it(`says how it stands to somebody ${what}`, async () => {
      own(of);
      opens("/reports/late");
      const all = await strip(says);
      for (const name of has) expect(all.getByRole("button", { name }), name).toBeTruthy();
      for (const name of hasNot) expect(all.queryByRole("button", { name }), name).toBeNull();
    }, 40_000);
  }
  it("says that it takes the place of another one", async () => {
    own({ changed: ["late"], everyone: { late: { ...who, own: true } } });
    opens("/reports/late");
    await userEvent.click((await strip(MY.changed)).getByRole("button", { name: MY.forAll }));
    expect(within(await screen.findByRole("alertdialog")).getByText(/^It takes the place of what is set up for everyone now/)).toBeTruthy();
  }, 40_000);
  it("is said in the list", async () => {
    own({ everyone: { late: { ...who, own: false } }, names: { late: "Late ones" }, built: [{ id: real.id, name: NAME, one: "One supplier", page: "Procurement", own: false }] });
    opens("/reports");
    const row = async (name: string) => within((await screen.findByRole("link", { name }, long)).closest("tr")!);
    expect((await row("Late ones")).getByText(MY.markAll)).toBeTruthy();
    expect((await row(NAME)).getByText(MY.all)).toBeTruthy();
  }, 40_000);
});

describe("a report too long for one page", () => {
  const of = (answers.report as unknown as Record<string, { rows: unknown[] }>).requirements!;
  const head = { id: "f1", title: "Orders", about: "" };
  const look = { name: "Requirements", over: { figures: [], charts: [] }, later: { figures: [head], charts: [{ ...head, id: "c1", title: "By unit", kind: "bars" }] }, rules: [], bars: {}, only: "", asks: "", sorted: "", sort: [], group: "" };
  it("has its figures counted by the server after its rows, for what is searched", async () => {
    let waits = true;
    instead = (url, body) => {
      if (url.startsWith("/api/reports/requirements?")) return [200, { ...of, look }];
      if (!url.endsWith("/over")) return undefined;
      if (waits) return (waits = false), [429, { code: "wait", message: "Another large list is being read just now." }];
      const q = (body!.ask as { q: string }).q;
      return [200, { figures: [{ ...head, kind: "number", values: [{ value: q ? 2 : 9, unit: "" }], more: 0 }], charts: [{ ...head, id: "c1", title: "By unit", kind: "bars", refused: "More than 20,000 rows are left." }] }];
    };
    opens("/reports/requirements");
    await table("Requirements");
    const figure = () => within(screen.getByRole("region", { name: MY.over })).getByRole("definition").textContent;
    await waitFor(() => expect(figure()).toBe("9"), long);
    expect(screen.getByText("More than 20,000 rows are left.")).toBeTruthy();
    await userEvent.type(screen.getByRole("searchbox", { name: REPORTS.search }), "MO");
    await waitFor(() => expect(figure()).toBe("2"), long);
    expect(posted("/api/reports/requirements/over").at(-1)!.body!.ask).toMatchObject({ q: "MO", by: "", sort: "" });
  }, 40_000);
});
