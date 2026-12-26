/** Ask AI changes the reports before the eyes of the person (T152): each step on the page, and every way back. What is answered is what the server said (made/looks.ts). */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, forget } from "../api/call";
import { App } from "../App";
import { answers } from "../made/answers";
import { lookAnswers } from "../made/looks";
import { pretend, type Scene } from "../made/server";
import type { LookAnswers } from "../made/shape";
import { hears } from "../my-reports";
import { AI } from "../words/ask";
import { MY } from "../words/reports";
import { RUN } from "../words/run";
import { PACE } from "./page";
import { runNow, setRun } from "./store";

const real = lookAnswers as unknown as LookAnswers;
const run = real.ask.answer!.places.g1 as { title: string; steps: { do: string; label: string }[] };
const { length } = run.steps;
let asked: { url: string; body?: Record<string, unknown> }[] = [];
let slow: ((url: string) => Promise<unknown> | undefined) | undefined;
let instead: ((url: string, body?: Record<string, unknown>) => [number, unknown] | undefined) | undefined;
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    asked.push({ url, body });
    const other = instead?.(url, body);
    await slow?.(url);
    return other ? new Response(JSON.stringify(other[1]), { status: other[0] }) : answer(url, init);
  }));
};
const posted = (url: string) => asked.filter((a) => a.body && a.url === url);
const long = { timeout: 15_000 };
const opens = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return () => router.state.location.pathname;
};
const asks = async (at = "/overview") => {
  const where = opens(at);
  await userEvent.click(await screen.findByRole("button", { name: AI.open }, long));
  const panel = within(await screen.findByRole("complementary", { name: AI.name }));
  await userEvent.type(panel.getByRole("textbox"), "Make Overdue incoming clearer{Enter}");
  return where;
};
const card = async () => within(await screen.findByRole("region", { name: new RegExp(`^${RUN.card}`) }, long));
const ends = (how: string) => waitFor(() => expect([runNow()?.mode, runNow()?.at, runNow()?.said].join()).toMatch(new RegExp(`^${how}`)), long);
const step = (n: number) => waitFor(() => { if ((runNow()?.at ?? -1) < n) throw new Error(JSON.stringify(runNow())); }, { ...long, interval: 2 });
const table = () => screen.findByRole("table", { name: "Overdue incoming" }, long);
const heads = () => screen.getAllByRole("columnheader").map((h) => h.textContent);
const strip = (name: string) => within(screen.getByRole("group", { name }));

beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(9000);
  forget();
  localStorage.clear();
  asked = [];
  slow = instead = undefined;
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

describe("a report that Ask AI changes", () => {
  it("gets each thing on the page, and stands there with its figures, its chart, its colours and its bars", async () => {
    const where = await asks("/reports/late");
    await step(length - 2); // the last of this report is done
    const main = document.querySelector<HTMLElement>("#hd-main")!;
    await ends("done");
    expect(where()).toBe("/reports");
    expect(main).toBeTruthy();
    expect(posted("/api/ai/look").map((a) => a.body!.step)).toEqual(run.steps.flatMap((s, i) => (s.do === "open" ? [] : [i])));
    expect((await card()).getByText(new RegExp(`${RUN.mine}$`))).toBeTruthy();
    expect((await card()).queryByRole("button", { name: RUN.macro })).toBeNull(); // a macro cannot hold it
    // The one that went off the list.
    expect(strip(MY.gone("Expedite delivery")).getByRole("button", { name: MY.undo })).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "Reports" })).queryByRole("link", { name: "Expedite delivery" })).toBeNull();
    expect(screen.getByText(MY.mark)).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "Overdue incoming" }));
    await table();
    const tops = within(await screen.findByRole("region", { name: MY.over }));
    await waitFor(() => expect(tops.getByRole("definition").textContent).toBe("7"));
    expect(within(tops.getByRole("list", { name: "Late deliveries by supplier" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Norrvik Steel3", "Baltic Boards2", "Delta Fittings2"]);
    expect(screen.getByRole("note", { name: MY.said }).textContent).toBe(`Red row: Days late above 30${MY.sortedUnder("Days late, largest first")}`);
    expect(screen.getAllByText("red row")).toHaveLength(4);
    expect(main.querySelectorAll(".nx-barred")).toHaveLength(7);
    expect(heads().some((h) => h?.startsWith("Local or import"))).toBe(false);
  }, 40_000);
  it("shows the figures of the rows that a search leaves, and has them from the server", async () => {
    await asks("/reports/late");
    await ends("done");
    await userEvent.click(screen.getByRole("link", { name: "Overdue incoming" }));
    await table();
    await userEvent.type(screen.getByRole("searchbox"), "Norrvik");
    await waitFor(() => expect(posted("/api/reports/late/over").at(-1)!.body!.rows).toHaveLength(3), long);
    await waitFor(() => expect(within(screen.getByRole("region", { name: MY.over })).getByRole("definition").textContent).toBe("3"));
  }, 40_000);
  it("goes back to that of Nexus, back again, and all of the request with one Undo", async () => {
    await asks("/reports/late");
    await ends("done");
    await userEvent.click(screen.getByRole("link", { name: "Overdue incoming" }));
    await userEvent.click(within(await screen.findByRole("group", { name: MY.changed })).getByRole("button", { name: MY.original }));
    await userEvent.click(within(await screen.findByRole("group", { name: MY.nexus })).getByRole("button", { name: MY.undo }));
    await screen.findByRole("group", { name: MY.changed });
    await screen.findByRole("region", { name: MY.over });
    await userEvent.click((await card()).getByRole("button", { name: RUN.undo }));
    await waitFor(() => expect(screen.queryByRole("group", { name: MY.changed })).toBeNull());
    await waitFor(() => expect(heads().some((h) => h?.startsWith("Local or import"))).toBe(true));
    expect(screen.queryByRole("region", { name: MY.over })).toBeNull();
    expect((await card()).getByText(RUN.taken)).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "Reports", current: false }));
    await screen.findByRole("link", { name: "Expedite delivery" });
  }, 40_000);
  it("comes back to the list with a press", async () => {
    await asks("/reports");
    await ends("done");
    await userEvent.click(screen.getByRole("button", { name: MY.removed("1") }));
    await userEvent.click(await screen.findByRole("button", { name: MY.backOf("Expedite delivery") }));
    await screen.findByRole("link", { name: "Expedite delivery" });
    expect(screen.queryByRole("button", { name: MY.removed("1") })).toBeNull();
  }, 40_000);
  it("keeps what is done when it is stopped, also a step that the server was already at", async () => {
    let go = () => {};
    const held = new Promise<void>((done) => { go = done; });
    slow = (url) => (url === "/api/ai/look" && posted(url).length === 2 ? held : undefined);
    await asks("/reports/late");
    await waitFor(() => expect(posted("/api/ai/look")).toHaveLength(2), long);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(runNow()).toMatchObject({ mode: "stopped", at: 2 });
    await act(async () => go());
    await waitFor(() => expect(runNow()!.at).toBe(3));
    expect(posted("/api/ai/ran").at(-1)!.body).toMatchObject({ how: "stopped", steps: 3 });
    expect((await card()).getByText(RUN.mine)).toBeTruthy();
    await new Promise((done) => setTimeout(done, 200));
    expect(posted("/api/ai/look")).toHaveLength(2);
    expect((await card()).getByRole("button", { name: RUN.undo })).toBeTruthy();
  }, 40_000);
  it("says why the server did not do a step, and stops there", async () => {
    instead = (url) => (url === "/api/ai/look" ? [409, { code: "gone", message: "These steps are not being carried out any more." }] : undefined);
    await asks("/reports/late");
    await ends("stopped,1,These steps are not being carried out any more.");
    expect(screen.queryByRole("group", { name: MY.changed })).toBeNull();
  }, 40_000);
  it("is shown as it is now when another window changed it, and nothing is done over that", async () => {
    await asks("/reports/late");
    await ends("done");
    await userEvent.click(screen.getByRole("link", { name: "Overdue incoming" }));
    const at = within(await screen.findByRole("group", { name: MY.changed }));
    instead = (url) => (url.startsWith("/api/my-reports/") ? [409, { ...real.changed.body, mine: { ...real.undone.own, version: 99 } }] : undefined);
    await userEvent.click(at.getByRole("button", { name: MY.undo }));
    await screen.findByText(real.changed.body.message);
    expect(screen.queryByRole("group", { name: MY.changed })).toBeNull();
    expect(asked.some((a) => a.url.startsWith("/api/reports/late?") && a.url.includes("look=99"))).toBe(true);
  }, 40_000);
  it("says that its figures could not be worked out, and works them out when it is asked again", async () => {
    await asks("/reports/late");
    await ends("done");
    let down = true;
    instead = (url) => (url.endsWith("/over") && down ? [500, { code: "fault", message: "It broke." }] : undefined);
    await userEvent.click(screen.getByRole("link", { name: "Overdue incoming" }));
    await table();
    await userEvent.type(screen.getByRole("searchbox"), "Norrvik");
    await screen.findByText(MY.overFailed, {}, long);
    expect(screen.getByRole("definition").textContent).toBe("—");
    down = false;
    await userEvent.click(within(screen.getByRole("region", { name: "Late deliveries by supplier" })).getByRole("button"));
    await waitFor(() => expect(screen.getByRole("definition").textContent).toBe("3"));
  }, 40_000);
});

describe("a report as Nexus has it", () => {
  it("has nothing over it, and is asked for once", async () => {
    opens("/reports/late");
    await table();
    await waitFor(() => expect(asked.some((a) => a.url.startsWith("/api/my-reports?"))).toBe(true));
    expect(screen.queryByRole("region", { name: MY.over })).toBeNull();
    expect(screen.queryByRole("group", { name: MY.changed })).toBeNull();
    expect(asked.filter((a) => a.url.startsWith("/api/reports/late?"))).toHaveLength(1);
    expect(asked.filter((a) => a.url.startsWith("/api/my-reports?"))).toHaveLength(1);
  });
});

/** Monthly shortages as the server has it over six months, and over three: without the columns of the last ones. */
type Side = { columns: { id: string; head: string; hidden?: boolean }[]; rows: { cells: unknown[] }[]; look?: unknown };
const six = (answers.report as unknown as Record<string, Side>).shortages!;
const goes = six.columns.map((c) => /^[dib][345]$/.test(c.id));
const three = { ...six, columns: six.columns.filter((_, i) => !goes[i]), rows: six.rows.map((r) => ({ ...r, cells: r.cells.filter((_, i) => !goes[i]) })) };
const LOOK = { name: "Monthly shortages", over: { figures: [], charts: [] }, asks: "", rules: [], bars: {}, only: "", sorted: "", sort: [], group: "" };

describe("what a person set by hand", () => {
  for (const [what, look, by, same] of [
    ["what they hid, on a report nobody changed", undefined, { hidden: { d5: true, i5: true } }, (all: unknown[]) => all.length],
    ["their order of the columns, on a report that Ask AI changed", LOOK, { order: ["code", "uom", "name"] }, (all: unknown[]) => all.slice(0, 4).join()],
  ] as const) {
    it(`keeps ${what}, after a look at another period`, async () => {
      instead = (url) => (url.startsWith("/api/reports/shortages?") ? [200, { ...(url.includes("months=3") ? three : six), look }] : undefined);
      localStorage.setItem("hadi.table.report-shortages", JSON.stringify(by));
      const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/reports/shortages"] });
      render(<RouterProvider router={router} />);
      await screen.findByRole("table", { name: "Monthly shortages" }, long);
      const before = heads();
      await act(() => router.navigate("/reports/shortages?months=3"));
      await waitFor(() => expect(heads().length).toBeLessThan(before.length), long);
      await act(() => router.navigate("/reports/shortages"));
      await waitFor(() => expect(heads().length).toBeGreaterThanOrEqual(before.length), long);
      await act(() => new Promise((done) => setTimeout(done, 100)));
      expect(same(heads())).toBe(same(before));
      const kept = posted("/api/me/own").map((a) => (a.body!.own as Record<string, unknown>)["table.report-shortages"]).filter(Boolean);
      expect(kept.map((x) => (typeof x === "string" ? JSON.parse(x) : x))).toEqual(kept.map(() => expect.objectContaining(by)));
    }, 40_000);
  }
});

describe("the first change by Ask AI", () => {
  it("leaves the order and the sort of the person where it does not touch them", async () => {
    const own = { ...real.first.own, version: 1, changed: ["late"], names: { late: "Mine" } };
    let named = false;
    instead = (url) => (url.startsWith("/api/reports/late?") ? [200, { ...real.first.late, ...(named && { look: { ...LOOK, name: "Mine" } }) }] : named && url.startsWith("/api/my-reports") ? [200, { ...own, rows: {} }] : undefined);
    localStorage.setItem("hadi.table.report-late", JSON.stringify({ order: ["supplier", "days", "code"] }));
    opens("/reports/late");
    await userEvent.click(within(await table()).getByRole("button", { name: /^Days late/ }));
    const sorted = () => screen.getAllByRole("columnheader").filter((h) => (h.getAttribute("aria-sort") ?? "none") !== "none").map((h) => h.textContent);
    await waitFor(() => expect(sorted()).toHaveLength(1));
    const before = [...sorted(), ...heads()];
    expect(heads()[1]).toMatch(/^Days late/);
    named = true;
    // Another window had it renamed, and this one hears of it.
    await act(() => hears(Promise.reject(new ApiError("changed", "Changed.", { mine: own }))).catch(() => undefined));
    await screen.findByRole("group", { name: MY.changed }, long);
    await act(() => new Promise((done) => setTimeout(done, 100)));
    expect([...sorted(), ...heads()]).toEqual(before);
  }, 40_000);
  it("asks for the rows again while the server has not counted them", async () => {
    const counts = () => asked.filter((a) => a.url.startsWith("/api/my-reports?")).length;
    instead = (url) => (url.startsWith("/api/my-reports?") ? [200, { ...real.first.own, version: 1, changed: ["late"], names: { late: "Mine" }, ...(counts() > 1 && { rows: { late: 41 } }) }] : undefined);
    opens("/reports");
    await screen.findByRole("link", { name: "Mine" }, long); // at once, and the number of its rows when it is there
    await screen.findByText("41", {}, long);
  }, 40_000);
});

describe("how many rows a report has", () => {
  it("is counted in the months of the page, and is not said before it is known", async () => {
    let known = false;
    const own = { ...real.first.own, version: 3, changed: ["late"], names: { late: "Mine" } };
    instead = (url) => (!url.startsWith("/api/my-reports?") ? undefined : known ? [200, { ...own, rows: { late: 41 } }] : [409, { code: "steps_pending", message: "Wait." }]);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    opens("/reports/late?months=12");
    await waitFor(() => expect(asked.some((a) => a.url.startsWith("/api/my-reports?") && a.url.includes("months=12"))).toBe(true), long);
    known = true; // the steps are worked out by now
    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(await screen.findByRole("tab", { name: /All rows.*41/ }, long)).toBeTruthy();
    vi.useRealTimers();
  }, 40_000);
});

describe("a window that has not heard of a change", () => {
  it("shows the report as it is by now, when a search finds that out", async () => {
    await asks("/reports/late");
    await ends("done");
    await userEvent.click(screen.getByRole("link", { name: "Overdue incoming" }));
    await table();
    const now = { ...real.first.own, version: 99, changed: ["late"], names: { late: "Set up elsewhere" } };
    instead = (url) => (url.endsWith("/over") ? [409, { code: "changed", message: "Your reports were changed in another window.", mine: now }] : undefined);
    await userEvent.type(screen.getByRole("searchbox"), "Norrvik");
    await waitFor(() => expect(asked.some((a) => a.url.startsWith("/api/reports/late?") && a.url.includes("look=99"))).toBe(true), long);
  }, 40_000);
});
