/** Ask AI at work on the pages: its steps, what stops it, and that the last press is the person's. The steps are those of the server (made/ai.ts). */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HadiProvider, ToastProvider } from "hadi-ui";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Asked, RunStep } from "../api/ai";
import { forget } from "../api/call";
import { App } from "../App";
import { aiAnswers } from "../made/ai";
import { pretend, type Scene } from "../made/server";
import { ReasonDialog } from "../pages/ReasonDialog";
import { offered } from "../ring/offers";
import { AI } from "../words/ask";
import { FORM, TASKS } from "../words/tasks";
import { NEWS } from "../words/news";
import { RUN } from "../words/run";
import { addressOf, PACE } from "./page";
import { runNow, setRun } from "./store";
import { macroOf } from "./walk";

interface Sent { url: string; body?: Record<string, unknown>; helped: boolean }
let asked: Sent[] = [];
/** Until when an answer waits. */
let slow: ((url: string) => Promise<unknown> | undefined) | undefined;
/** `instead`: answers in place of the server that is played. */
const serve = (instead: (url: string, body?: Record<string, unknown>) => [number, unknown] | undefined = () => undefined, ...scenes: Scene[]) => {
  slow = undefined;
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    asked.push({ url, body, helped: (init?.headers as Record<string, string> | undefined)?.["Nexus-Helped"] === "1" });
    const other = instead(url, body) ?? (url === "/api/ai/ran" && body?.key === "own" ? [200, { key: "t", asks: [] }] as [number, unknown] : undefined);
    const come = () => (other ? Promise.resolve(new Response(JSON.stringify(other[1]), { status: other[0] })) : answer(url, init));
    const until = slow?.(url);
    return until ? until.then(come) : come();
  }));
};
const posted = (url: string | RegExp) => asked.filter((a) => a.body && (typeof url === "string" ? a.url === url : url.test(a.url)));
const ran = () => posted("/api/ai/ran").map(({ body }) => [body!.how, body!.steps ?? 0]);
const long = { timeout: 15_000 };
const asks = async (words: string, at = "/overview") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  await userEvent.click(await screen.findByRole("button", { name: AI.open }, long));
  const panel = within(await screen.findByRole("complementary", { name: AI.name }));
  await userEvent.type(panel.getByRole("textbox"), `${words}{Enter}`);
  return { router, panel, where: () => decodeURIComponent(router.state.location.pathname + router.state.location.search).replaceAll("+", " ") };
};
const LIST = "Open the orders that Norrvik Steel holds and that start within 30 days, and take them as Excel";
/** `hidden`: also behind a dialog. */
const card = () => screen.findByRole("region", { name: new RegExp(`^${RUN.card}`), hidden: true }, long);
const bar = () => screen.findByRole("region", { name: RUN.bar, hidden: true }, long);
const ends = async (how: string) => waitFor(async () => expect([(await card()).dataset.mode, runNow()?.at, runNow()?.said].join()).toMatch(new RegExp(`^${how}`)), long);
const step = (n: number) => waitFor(() => { if ((runNow()?.at ?? -1) < n) throw new Error(JSON.stringify(runNow())); }, { ...long, interval: 2 });

beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
  forget();
  localStorage.clear();
  asked = [];
  Object.assign(PACE, { way: 1, press: 1, rest: 30 });
});
afterEach(() => {
  cleanup();
  setRun(null);
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the steps", () => {
  it("are carried out one by one, up to the file, and can be kept as a macro", async () => {
    serve();
    const { where } = await asks(LIST);
    await ends("done");
    expect(where()).toBe("/orders?held=supplier:Norrvik Steel&view=all&start=soon");
    expect(ran()).toEqual([["begun", 0], ["done", 5]]);
    const files = posted(/\.xlsx$/);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ helped: true });
    const shown = within(await card());
    expect(shown.getAllByRole("img", { name: RUN.mark.done })).toHaveLength(5);
    expect(shown.getByText(/^11 orders\. The Excel file is in your downloads\.$/)).toBeTruthy();
    await userEvent.click(shown.getByRole("button", { name: RUN.macro }));
    await waitFor(() => expect(posted("/api/ring").at(-1)?.body).toMatchObject({ macros: [{ label: "Orders held by Norrvik", steps: [{ do: "excel", href: "/orders?held=supplier%3ANorrvik+Steel&view=all&start=soon" }] }] }));
    await userEvent.click(shown.getByRole("button", { name: RUN.back }));
    expect(where()).toBe("/overview");
  }, 40_000);
  it("stop at once with Esc, and the page stays as it is", async () => {
    serve();
    const { where } = await asks(LIST);
    await step(1);
    await userEvent.keyboard("{Escape}");
    await ends("stopped");
    const at = where();
    await new Promise((done) => setTimeout(done, 400));
    expect(where()).toBe(at);
    expect(at).toContain("/orders");
    expect(posted(/\.xlsx$/)).toEqual([]);
    expect(ran().map(([how]) => how)).toEqual(["begun", "stopped"]);
    expect(screen.queryByRole("region", { name: RUN.bar })).toBeNull();
  }, 40_000);
  it("pause when the person presses on the page, and carry on from there", async () => {
    serve();
    await asks(LIST);
    await step(1);
    fireEvent.pointerDown(document.querySelector("#hd-main")!);
    expect(runNow()?.mode).toBe("paused");
    const at = runNow()!.at;
    const shown = within(await bar());
    expect(shown.getByRole("status").textContent).toContain(RUN.head.paused);
    await new Promise((done) => setTimeout(done, 300));
    expect(runNow()?.at).toBe(at);
    await userEvent.click(shown.getByRole("button", { name: RUN.on }));
    await ends("done");
    expect(posted(/\.xlsx$/)).toHaveLength(1);
  }, 40_000);
  it("say which one a screen has no way for, and go on", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: /max-width: 640px/.test(q), media: q, addEventListener() {}, removeEventListener() {} }));
    serve();
    await asks(LIST);
    await ends("done");
    const shown = within(await card());
    expect(shown.getAllByRole("img", { name: RUN.mark.not })).toHaveLength(1);
    expect(shown.getByText(new RegExp(`^${RUN.passed("Start")}`))).toBeTruthy();
  }, 40_000);
  it("say why when the page could not be read", async () => {
    serve((url) => (url.startsWith("/api/orders?") ? [500, { code: "server", message: "It broke." }] : undefined));
    await asks(LIST);
    await ends("stopped");
    expect(within(await card()).getByText(RUN.why.fault)).toBeTruthy();
    expect(ran()).toEqual([["begun", 0], ["stopped", 0]]);
  }, 40_000);
});

describe("they are not played", () => {
  /** What the server remembers of the talk, when the page is opened again. */
  const kept = (did: Asked["did"], revision: number): [number, unknown] => {
    const { answer } = aiAnswers.runs.list as unknown as Asked;
    const one = { ...aiAnswers.waiting.asks[0]!, key: "before", question: LIST, state: "done", doing: "", answer: { ...answer!, plan: { ...answer!.plan, revision } }, did };
    return [200, { ...aiAnswers.opening, talk: { key: "t", asks: [one] } }];
  };
  const reopened = async (did: Asked["did"], revision = 7) => {
    serve((url) => (url === "/api/ai" ? kept(did, revision) : undefined));
    const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/overview"] });
    render(<RouterProvider router={router} />);
    await userEvent.click(await screen.findByRole("button", { name: AI.open }, long));
    const shown = within(await card());
    await new Promise((done) => setTimeout(done, 200));
    expect(runNow()).toBeNull();
    expect(router.state.location.pathname).toBe("/overview");
    return shown;
  };
  it("when the page is loaded again: the card has a button", async () => {
    const shown = await reopened({});
    expect(ran()).toEqual([]);
    expect(shown.getByText(RUN.before.ready)).toBeTruthy();
    await userEvent.click(shown.getByRole("button", { name: RUN.begin }));
    await waitFor(() => expect(posted("/api/ai/ran")[0]?.body).toMatchObject({ key: "before", symbol: "g1", how: "begun", again: true }));
  }, 40_000);
  it("a second time: it says how far it came", async () => {
    const shown = await reopened({ g1: { at: "2026-12-21T06:09:00Z", ran: "stopped", steps: 2 } });
    expect(shown.getByText(RUN.before.stopped)).toBeTruthy();
    expect(shown.getByText(RUN.of(2, 5))).toBeTruthy();
  }, 40_000);
  it("for another plan", async () => {
    const shown = await reopened({}, 999);
    expect(shown.getByText(RUN.older)).toBeTruthy();
    expect(shown.queryByRole("button", { name: RUN.begin })).toBeNull();
  }, 40_000);
  it("when another window was faster", async () => {
    serve((url) => (url === "/api/ai/ran" ? [409, { code: "ran", message: "These steps were carried out already." }] : undefined));
    const { where } = await asks(LIST);
    await waitFor(() => expect(ran()).toHaveLength(1), long);
    await new Promise((done) => setTimeout(done, 200));
    expect(runNow()).toBeNull();
    expect(where()).toBe("/overview");
  }, 40_000);
});

describe("what changes something for others", () => {
  it("is filled in and waits: nothing is excluded before the press of the person", async () => {
    serve();
    await asks("Show me how to exclude it");
    await ends("waits");
    const form = within(document.querySelector<HTMLElement>("#hd-main aside")!);
    expect((form.getByRole("checkbox", { name: /PB-0030/ }) as HTMLInputElement).checked).toBe(true);
    expect((form.getAllByRole("textbox").at(-1) as HTMLInputElement).value).toBe("Supplied by the customer");
    const changes = () => posted(/^\/api\/excluded/).filter((a) => a.body!.version !== undefined);
    expect(changes()).toEqual([]);
    expect(within(await bar()).getByRole("status").textContent).toMatch(/Nothing is changed yet$/);
    await userEvent.click(form.getByRole("button", { name: /^Exclude 1 material/ }));
    await ends("done");
    expect(changes()).toHaveLength(1);
    expect(changes()[0]!.helped).toBe(true);
    expect(ran()).toEqual([["begun", 0], ["done", 5]]);
  }, 40_000);
  it("is left alone with one press, and the form goes", async () => {
    serve();
    await asks("Show me how to exclude it");
    await ends("waits");
    await userEvent.click(within(await bar()).getByRole("button", { name: RUN.leave }));
    await ends("stopped");
    await waitFor(() => expect(document.querySelector("#hd-main aside")).toBeNull());
    expect(posted(/^\/api\/excluded/).filter((a) => a.body!.version !== undefined)).toEqual([]);
  }, 40_000);
  it("a task stands in its form with all its words, and is given by the person", async () => {
    serve();
    await asks("Prepare a task about it");
    await ends("waits");
    const form = within(await screen.findByRole("dialog", { name: TASKS.give }));
    expect((form.getAllByRole("textbox")[0] as HTMLInputElement).value).toBe("Call Norrvik Steel");
    expect(posted(/^\/api\/tasks/)).toEqual([]);
    await userEvent.click(form.getByRole("button", { name: FORM.give }));
    await ends("done");
    expect(posted(/^\/api\/tasks/)).toMatchObject([{ helped: true, body: { title: "Call Norrvik Steel" } }]);
  }, 40_000);
  it("no kind of step presses a button that saves", () => {
    // Whoever adds one has to say here why it may.
    const kinds: RunStep["do"][] = ["open", "panel", "filter", "sort", "excel", "full", "form", "fill", "wait"];
    const used = Object.values(aiAnswers.runs).flatMap((r) => Object.values(r.answer.places).flatMap((p) => ("steps" in p ? (p.steps as unknown as RunStep[]).map((s) => s.do) : [])));
    expect(used.every((d) => kinds.includes(d))).toBe(true);
    for (const r of [aiAnswers.runs.exclude, aiAnswers.runs.task]) expect(Object.values(r.answer.places).flatMap((p) => ("steps" in p ? p.steps : [])).at(-1)!.do).toBe("wait");
  });
});

/** Steps of one's own, on the page that is open. */
const plays = async (at: string, steps: Partial<RunStep>[], symbol = "g9") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  await userEvent.click(await screen.findByRole("button", { name: AI.open }, long));
  await waitFor(() => expect(offered("begin")).toBeTruthy(), long);
  const where = () => decodeURIComponent(router.state.location.pathname + router.state.location.search).replaceAll("+", " ");
  const run = (some: Partial<RunStep>[], as: string) => act(() => offered("begin")!({ key: "own", symbol: as, revision: 7, run: { what: "run", title: "Own", steps: some.map((s) => ({ label: s.do!, page: "/orders", at: {}, stays: false, ...s }) as RunStep) } }));
  await waitFor(() => expect(offered("list")?.state ?? "ready").toBe("ready"), long);
  return { router, where, run, begin: () => run(steps, symbol) };
};
const now = (how: string) => waitFor(() => expect([runNow()?.mode, runNow()?.at, runNow()?.said].join()).toMatch(new RegExp(`^${how}`)), long);
const pressPage = () => fireEvent.pointerDown(document.querySelector("#hd-main")!);
const goesOn = async () => userEvent.click(within(await bar()).getByRole("button", { name: RUN.on }));
const files = () => posted(/\.xlsx$/).map((f) => f.url);
/** The hand is on its way for so long: jsdom draws nothing, and what is not drawn is not pointed at. */
const slowly = (way: number) => {
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  PACE.way = way;
};
const ALL: Partial<RunStep> = { do: "open", at: { view: "all" } };

it("a filter that the open view does not have is passed over with a word, and the address stays", async () => {
  serve();
  const [page, stays] = ["/shortages", true];
  const steps = [{ do: "open", page, stays }, { do: "filter", page, stays, at: { do: "purchase" }, control: "Action", unfit: ["plans"] }] satisfies Partial<RunStep>[];
  const { begin, where } = await plays("/shortages?view=plans", steps);
  begin();
  await now("done");
  expect(Object.values(runNow()!.passed)).toEqual([RUN.unfit("Action")]);
  expect(where()).toBe("/shortages?view=plans");
  cleanup();
  const other = await plays("/shortages", steps, "g8");
  other.begin();
  await now("done");
  expect(Object.values(runNow()!.passed)).toEqual([]);
  expect(other.where()).toBe("/shortages?do=purchase");
}, 40_000);

describe("a step is done only when it is", () => {
  it("the file is that of its own page, wherever the person went meanwhile", async () => {
    serve();
    const { router, where, begin } = await plays("/overview", [ALL, { do: "sort", at: { view: "all" }, sort: { id: "qty", desc: true }, control: "Quantity" }, { do: "excel", at: { view: "all" } }]);
    slowly(200);
    await begin();
    await step(2);
    pressPage();
    await act(() => router.navigate("/materials?view=all"));
    await waitFor(() => expect(offered("list")).toMatchObject({ at: "/materials?view=all", state: "ready" }), long);
    PACE.way = 1;
    await goesOn();
    await now("done");
    expect(where()).toBe("/orders?view=all");
    expect(files()).toEqual(["/api/orders.xlsx"]);
    // The table does not keep its order while one is away.
    expect(document.querySelector("#hd-main th[aria-sort=descending]")?.textContent).toContain("Quantity");
  }, 40_000);
  it("a link that is no press on the page pauses it as well", async () => {
    serve();
    const { router, begin } = await plays("/overview", [ALL, { do: "excel", at: { view: "all" } }]);
    slowly(300);
    await begin();
    await step(1);
    await act(() => router.navigate("/materials?view=all"));
    await now("paused,1");
    await new Promise((done) => setTimeout(done, 500));
    expect(files()).toEqual([]);
  }, 40_000);
  it("on the same page too, and what the person chose there is not taken for the step's", async () => {
    serve();
    const { router, where, begin } = await plays("/overview", [ALL, { do: "excel", at: { view: "all" } }]);
    slowly(300);
    await begin();
    await step(1);
    await new Promise((done) => setTimeout(done, 100));
    await act(() => router.navigate("/orders?view=late"));
    await now("paused,1");
    PACE.way = 1;
    await goesOn();
    await now("done,2");
    expect(where()).toBe("/orders?view=all");
    expect(files()).toHaveLength(1);
  }, 40_000);
  it("no file is counted that nobody asked for: somebody took over on the way to its button", async () => {
    serve();
    const { begin } = await plays("/overview", [ALL, { do: "excel", at: { view: "all" } }]);
    slowly(200);
    await begin();
    await step(1);
    await new Promise((done) => setTimeout(done, 80));
    pressPage();
    await new Promise((done) => setTimeout(done, 400));
    expect([runNow()!.mode, runNow()!.at, files()]).toEqual(["paused", 1, []]);
    await goesOn();
    await now("done,2");
    expect(files()).toHaveLength(1);
  }, 40_000);
  it("the file of a run that was stopped is not that of the next one", async () => {
    serve();
    let first = () => {};
    const waits = new Promise<void>((done) => { first = done; });
    slow = (url) => (url === "/api/orders.xlsx" ? waits : undefined);
    const { run, begin } = await plays("/overview", [ALL, { do: "excel", at: { view: "all" } }]);
    await begin();
    await waitFor(() => expect(files()).toHaveLength(1), long);
    await userEvent.keyboard("{Escape}");
    const on = { page: "/materials", at: { view: "all" } };
    await run([{ ...on, do: "open" }, { ...on, do: "excel" }], "g8");
    await now("done,2");
    expect(files()).toEqual(["/api/orders.xlsx", "/api/materials.xlsx"]);
    first();
  }, 40_000);
  it("the rows are counted when all of them are there", async () => {
    serve();
    let come = () => {};
    const waits = new Promise<void>((done) => { come = done; });
    slow = (url) => (/[?&]with=/.test(url) || /material=|component/.test(url) ? waits : undefined);
    const { begin } = await plays("/orders?view=all", [ALL, { do: "filter", at: { view: "all", q: "30" }, control: "Search" }]);
    await begin();
    await step(1);
    await new Promise((done) => setTimeout(done, 1500));
    expect(runNow()).toMatchObject({ mode: "runs", at: 1 });
    come();
    await now("done,2");
    const said = Number(/^(\d+) orders\./.exec(runNow()!.said)![1]);
    expect(offered("list")!.count()).toBe(said);
  }, 40_000);
  it("a file that arrives when the person is elsewhere is told, and kept, as that of its own page", async () => {
    serve();
    let come = () => {};
    const waits = new Promise<void>((done) => { come = done; });
    slow = (url) => (url === "/api/orders.xlsx" ? waits : undefined);
    const { router, where, begin } = await plays("/orders?view=late&q=26", [{ do: "open", stays: true }, { do: "excel", stays: true }, { do: "filter", stays: true, at: { start: "old" } }]);
    await waitFor(() => expect(where()).toContain("q=26"));
    await begin();
    await waitFor(() => expect(files()).toHaveLength(1), long);
    await act(() => router.navigate("/materials?view=all"));
    await now("paused,1");
    come();
    await now("paused,2");
    expect(runNow()!.rows).toMatch(/ orders?$/);
    expect(runNow()!.went.at(-1)).toMatchObject({ do: "excel", href: "/orders?view=late&q=26" });
    await goesOn();
    await now("done,3");
    expect(where()).toBe("/orders?view=late&q=26&start=old");
  }, 40_000);
  it("the table has its last order again when its page was left before a filter", async () => {
    serve();
    const sorts = (id: string, desc: boolean): Partial<RunStep> => ({ do: "sort", at: { view: "all" }, sort: { id, desc }, control: id });
    const { router, begin } = await plays("/overview", [ALL, sorts("start", false), sorts("qty", true), { do: "filter", at: { view: "all", q: "26" }, control: "Search" }]);
    PACE.rest = 200;
    await begin();
    await step(3);
    await act(() => router.navigate("/materials?view=all"));
    await now("paused,3");
    await goesOn();
    await now("done,4");
    expect(document.querySelector("#hd-main th[aria-sort=descending]")?.textContent).toContain("Quantity");
  }, 40_000);
  it("the file waits for what the person chose on the page just before", async () => {
    serve();
    const { router, begin } = await plays("/orders?view=all", [{ do: "open", stays: true }, { do: "excel", stays: true }]);
    PACE.rest = 200;
    await begin();
    await step(1);
    pressPage();
    await act(() => router.navigate("/orders?view=all&months=3"));
    slow = (url) => (url.startsWith("/api/orders?") ? new Promise((done) => setTimeout(done, 600)) : undefined);
    await goesOn();
    await now("done,2");
    expect(files()).toHaveLength(1);
  }, 40_000);
  it("a panel that could not be read is not ready to copy", async () => {
    serve((url) => (url.startsWith("/api/buying/supplier") ? [500, { code: "server", message: "It broke." }] : undefined));
    const { begin } = await plays("/overview", [{ do: "panel", page: "/procurement", at: { open: "supplier:Norrvik Steel" } }]);
    await begin();
    await now(`stopped,0,${RUN.why.fault}`);
  }, 40_000);
  it("it leaves the person where they went before the server had answered", async () => {
    serve();
    let come = () => {};
    const waits = new Promise<void>((done) => { come = done; });
    slow = (url) => (url === "/api/ai/ran" ? waits : undefined);
    const { router, where, begin } = await plays("/overview", [ALL]);
    await begin();
    await act(() => router.navigate("/tasks"));
    await now("paused,0");
    come();
    await new Promise((done) => setTimeout(done, 300));
    expect([runNow()!.mode, where()]).toEqual(["paused", "/tasks"]);
  }, 40_000);
  it("a question that goes with its page is answered with no", async () => {
    serve(undefined, "excluded");
    const { router, begin } = await plays("/overview", [{ do: "open", page: "/settings" }, { do: "form", form: "count_again", page: "/settings", keys: ["FB-1660|PC"] }, { do: "wait", form: "count_again", page: "/settings" }]);
    await begin();
    await now("waits");
    await act(() => router.navigate("/overview"));
    await now(`stopped,2,${RUN.why.left}`);
  }, 40_000);
  it("a thing that the page has nothing about is not opened", async () => {
    serve();
    const { begin } = await plays("/overview", [{ do: "panel", page: "/procurement", at: { open: "supplier:Nobody" } }]);
    await begin();
    await now(`stopped,0,${RUN.why.gone}`);
  }, 40_000);
  it("closing what it opened from another page stays on the list", async () => {
    serve();
    const { where, begin } = await plays("/materials?view=all", [{ do: "panel", at: { view: "all", open: "P/MO/26013" } }]);
    await begin();
    await now("done");
    await userEvent.click(within(document.querySelector<HTMLElement>("#hd-main aside")!).getByRole("button", { name: /^Close/ }));
    expect(where()).toBe("/orders?view=all");
  }, 40_000);
});

describe("what the person wrote", () => {
  const FORM_STEPS = [{ do: "open" }, { do: "form", at: { open: "add" }, form: "exclude" }, { do: "fill", at: { open: "add" }, tick: ["PB-0030|KG"] }, { do: "fill", at: { open: "add" }, why: "Supplied by the customer" }, { do: "wait", at: { open: "add" }, form: "exclude" }].map((s) => ({ ...s, page: "/settings" })) as Partial<RunStep>[];
  const why = () => within(document.querySelector<HTMLElement>("#hd-main aside form")!).getByRole<HTMLInputElement>("textbox");
  it("is not written over when it carries on, and the card says so", async () => {
    serve();
    const { begin } = await plays("/overview", FORM_STEPS);
    PACE.rest = 300;
    await begin();
    await step(3);
    pressPage();
    fireEvent.change(why(), { target: { value: "My own reason" } });
    await goesOn();
    await now("waits");
    expect(why().value).toBe("My own reason");
    expect(Object.values(runNow()!.passed)).toEqual([RUN.wrote]);
  }, 40_000);
  it("no step begins under a window that only tells what is new", async () => {
    serve();
    const { where, begin } = await plays("/overview", [ALL]);
    fireEvent.pointerDown(screen.getByRole("button", { name: /^Account of/ }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: NEWS.title }, long));
    await screen.findByRole("dialog", { name: NEWS.title }, long);
    await begin();
    await now(`stopped,0,${RUN.why.unsaved}`);
    expect(where()).toBe("/overview");
    expect(ran()).toEqual([]);
  }, 40_000);
  it("is not left behind: nothing begins over a tick that is not saved", async () => {
    serve();
    const { where, begin } = await plays("/settings?open=add", [ALL]);
    fireEvent.change(await waitFor(() => { const box = document.querySelector<HTMLInputElement>("#hd-main aside input"); expect(box).toBeTruthy(); return box!; }, long), { target: { value: "PB-0030" } });
    fireEvent.click(await within(document.querySelector<HTMLElement>("#hd-main aside")!).findByRole("checkbox", { name: /PB-0030/ }, long));
    await begin();
    await now(`stopped,0,${RUN.why.unsaved}`);
    expect(where()).toBe("/settings?open=add");
    expect(ran()).toEqual([]);
    // It cannot know what a page filled in by itself, so a second press goes on.
    await begin();
    await now("done,1");
  }, 40_000);
  it("saved by themselves while it was paused, it is done and says so", async () => {
    serve();
    const { begin } = await plays("/overview", FORM_STEPS);
    PACE.rest = 300;
    await begin();
    await step(3);
    pressPage();
    fireEvent.change(why(), { target: { value: "My own reason" } });
    await userEvent.click(within(document.querySelector<HTMLElement>("#hd-main aside")!).getByRole("button", { name: /^Exclude 1 material/ }));
    await waitFor(() => expect(document.querySelector("#hd-main aside")).toBeNull(), long);
    await goesOn();
    await now(`done,5,${RUN.saved}`);
  }, 40_000);
  it("what it filled in is its own only while it stands there", async () => {
    serve();
    const { begin } = await plays("/overview", FORM_STEPS);
    await begin();
    await now("waits");
    const panel = within(document.querySelector<HTMLElement>("#hd-main aside")!);
    fireEvent.change(why(), { target: { value: "My own reason" } });
    fireEvent.click(panel.getByRole("checkbox", { name: /PB-0030/ }));
    const other = panel.queryAllByRole("checkbox").find((c) => !(c as HTMLInputElement).disabled && !/PB-0030/.test(c.closest("li")!.textContent!));
    if (!other) fireEvent.change(panel.getAllByRole("textbox")[0]!, { target: { value: "RM-" } });
    fireEvent.click(other ?? (await panel.findAllByRole("checkbox", { name: /RM-/ }, long)).find((c) => !(c as HTMLInputElement).disabled)!);
    await userEvent.click(panel.getByRole("button", { name: /^Exclude 1 material/ }));
    await now("done");
    const saved = posted(/^\/api\/excluded/).filter((a) => a.body!.version !== undefined);
    expect(saved.map((a) => a.helped)).toEqual([false]);
  }, 40_000);
  it("a reason that stands on an order already is shown before it is written over", () => {
    const note = { choice: "waits", words: "The tank", by: "Pat", at: "2026-12-03T07:05:00Z", version: 1 } as const;
    const nothing = () => undefined;
    render(<HadiProvider><ToastProvider><ReasonDialog orders={[{ ref: "P/MO/00002", note }]} filled={{ choice: "postponed", words: "" }} onStop={nothing} onClose={nothing} onWritten={nothing} /></ToastProvider></HadiProvider>);
    expect(screen.getByText(/^A reason stands there already: .*“The tank”, Pat, /)).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("radio", { checked: true }).value).toBe("postponed");
  });
});

describe("an address of a step", () => {
  const of = (to: Partial<RunStep>) => ({ do: "filter", label: "", page: "/orders", at: {}, ...to }) as RunStep;
  it.each<[Partial<RunStep>, string, string]>([
    [{ at: { view: "all" } }, "/materials?q=x", "/orders?view=all"],
    [{ at: { view: "all" } }, "/orders?q=x", "/orders?view=all"],
    [{ at: { start: "soon" }, stays: true }, "/orders?q=x&open=MO/1", "/orders?q=x&start=soon"],
    [{ at: { q: "" }, stays: true }, "/orders?q=x&view=late", "/orders?view=late"],
    [{ at: { open: "MO/1" }, stays: true }, "/orders?q=x", "/orders?q=x&open=MO%2F1"],
  ])("%o on %s", (step, here, there) => expect(addressOf(of(step), here)).toBe(there));
  it("in a macro each page is there once, as it was at last, and a file where it was taken", () => {
    const at = (href: string, excel?: "excel") => ({ label: "", href, ...(excel && { do: excel }) });
    expect(macroOf([at("/orders"), at("/orders?a=1"), at("/orders?a=1", "excel"), at("/materials"), at("/orders?b=1")])).toEqual([at("/orders?a=1", "excel"), at("/materials"), at("/orders?b=1")]);
  });
});
