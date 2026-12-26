/** The guide (T126): each word it names stands on its page, a person reads what they may do, and nothing else is promised. */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { to } from "../addresses";
import { forget } from "../api/call";
import type { Batch, Data } from "../api/data";
import type { MyReports } from "../api/reports";
import type { Right, User } from "../api/session";
import { Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { TICKS } from "../words/ticks";
import { ACTIONS } from "../words/actions";
import { ACTIVITY } from "../words/activity";
import { LENGTH, SHARE as SHARE_ANSWER, TALKS } from "../words/ai";
import { AI } from "../words/ask";
import { COPY, UNASSIGNED, VIEWS } from "../words/buying";
import { DECIDED, PAIRS, PANEL, UPLOAD } from "../words/data";
import { FAULTS } from "../words/faults";
import { ADMIN, ASK, COLOURS, EVERYONE, GUIDE, TEAM, TONES, type Topic } from "../words/guide";
import { HANDS } from "../words/hands";
import { KEPT } from "../words/kept";
import { MARKS, NOTES, STAR } from "../words/marks";
import { HABITS, LIKELY } from "../words/likely";
import { ACCOUNT, EXPORT, PAGE, SHORT } from "../words/menu";
import { MORNING } from "../words/morning";
import { ODD } from "../words/odd";
import { ASK_WHY, SAY_WHY, STATE, WHAT_TO_DO } from "../words/orders";
import { CRITICAL, OVERDUE, WAYS, WHAT_IF } from "../words/overview";
import { MOVE, STRIP, VIEW as SHORTAGES_OF } from "../words/plans";
import { REPLY } from "../words/reply";
import { RESCUE } from "../words/rescue";
import { MINE as BOARD, SHARE, SLICE } from "../words/dashboard";
import { PACE } from "../run/page";
import { runNow, setRun } from "../run/store";
import { MY } from "../words/reports";
import { SCREEN } from "../words/screen";
import { TITLE as RULES } from "../words/rules";
import { RUN } from "../words/run";
import { CHOOSE, MACROS, ORDER as ON_ORDER, RING } from "../words/ring";
import { BACK, FORM, LIST } from "../words/settings";
import { VOICE } from "../words/voice";
import { CLEAR, ROLE } from "../words";
import { NEWS } from "../words/news";
import { SIZE } from "../words/size";
import { STORY } from "../words/story";
import { TOUR } from "../words/tour";

let rights: Right[] | undefined;
/** What the plan says of the files, in place of what the made-up server says. */
let data: ((d: Data) => Partial<Data>) | undefined;
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/start") return new Response("Not found", { status: 404 }); // the plans are changed below
    const said = await answer(url, init);
    if (url === "/api/data" && data) {
      const d = (await said.json()) as Data;
      return Response.json({ ...d, ...data(d) });
    }
    if (url !== "/api/me" || !rights) return said;
    const { csrf, user } = (await said.json()) as { csrf: string; user: User };
    return Response.json({ csrf, rights, user: { ...user, mayPublish: rights.includes("publish") } });
  }));
};
const open = (at: string, ...scenes: Scene[]) => {
  serve(...scenes);
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  rights = undefined;
  data = undefined;
});
afterEach(() => { cleanup(); setRun(null); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const topics = [...EVERYONE, ...ADMIN];
const says = [...topics.flatMap((t) => t.steps), COLOURS.more].flatMap((s) => s.says);
const named = [...new Set(says.flatMap((part) => (typeof part === "string" ? [] : [part.is])))];
const press = (name: string | RegExp) => screen.findByRole("button", { name }).then((b) => userEvent.click(b));
/** “Publish the plan of …” is any name that begins and ends like it. */
const like = (name: string) => new RegExp(`^${name.split("…").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}(?![a-z])`);

/** Can be pressed: a button, a tab, a choice, a link or a line of a menu with that name. */
const PRESSED = ["button", "tab", "radio", "link", "menuitem"] as const;
const canPress = (name: string) => waitFor(() => {
  if (!PRESSED.some((role) => screen.queryAllByRole(role, { name: like(name) }).length)) throw new Error(`Nothing with the name “${name}” can be pressed here.`);
});
/** A piece of the ring, as the keyboard or a screen reader presses it. */
const inRing = async (name: string) => fireEvent.click(await screen.findByRole("menuitem", { name: like(name) }), { detail: 0 });
/** Ask AI changes one report and takes another off the list, and ends on the list of all. */
const reshaped = async () => {
  Object.assign(PACE, { way: 1, press: 1, rest: 10 });
  open("/reports");
  await press(like(ASK.open));
  await userEvent.type(await screen.findByRole("textbox", { name: /question/i }), "Make Overdue incoming clearer{Enter}");
  await waitFor(() => expect(runNow()?.mode).toBe("done"), { timeout: 15_000 });
};
/** A report as it stands to a Super Admin: like the server says it, with these reports for everyone, or off for everyone. */
const forAll = async (own: Partial<MyReports>, says: string) => {
  open("/reports/late");
  const answer = fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url.startsWith("/api/my-reports?") ? Response.json({ ...(await (await answer(url, init)).json()), version: 1, ...own }) : answer(url, init))));
  await screen.findByRole("group", { name: says }, { timeout: 5000 });
};
const macros = async () => { await press(like(RING.title)); await inRing(MACROS.label); };
const stands = async (name: string) => expect((await screen.findAllByText(like(name))).length).toBeGreaterThan(0);

const ORDERS = new Plant().list(6, 7).rows;
const batch = (b: Batch, more: Partial<Batch>): Batch => ({ ...b, id: b.id + 1, inUse: false, ...more });
/** Where each word is, and what has to be done to get there. */
const WHERE: { it: string; go: () => unknown; press?: string[]; stands?: string[] }[] = [
  { it: "the menu", go: () => open("/overview"), press: [SHORT.orders] },
  { it: "the menu of a phone", go: async () => { vi.stubGlobal("matchMedia", (query: string) => ({ matches: /max-width/.test(query), media: query, addEventListener() {}, removeEventListener() {} })); open("/overview"); await press("Menu"); }, press: Object.values(PAGE) },
  { it: "Ask AI at the top right", go: () => open("/overview"), press: [ASK.open] },
  {
    it: "an answer with a report",
    go: async () => {
      open("/overview");
      await press(like(ASK.open));
      await userEvent.type(await screen.findByRole("textbox", { name: /question/i }), "Send me an Excel and a PDF every day at seven{Enter}");
    },
    press: [ASK.send],
  },
  {
    it: "a chat, and its answer",
    go: async () => {
      open("/overview");
      await press(like(ASK.open));
      await userEvent.type(await screen.findByRole("textbox", { name: /question/i }), "Which suppliers hold the most orders?{Enter}");
      await canPress(SHARE_ANSWER.title);
    },
    press: [AI.name, TALKS.open, TALKS.fresh, TALKS.full, LENGTH.detailed, SHARE_ANSWER.title],
  },
  {
    it: "Ask AI while it works on a page",
    go: async () => {
      open("/overview");
      await press(like(ASK.open));
      await userEvent.type(await screen.findByRole("textbox", { name: /question/i }), "Open the orders that wait and take them as Excel{Enter}");
    },
    press: [RUN.stop],
  },
  { it: "what comes to me", go: () => open("/reports/mine"), press: [ASK.mine, ASK.now, ASK.time] },
  { it: "when it comes", go: async () => { open("/reports/mine"); await press(like(ASK.time)); }, press: [ASK.asked] },
  { it: "the settings of the assistant", go: () => open("/settings/assistant"), press: [ASK.save], stands: [ASK.month, ASK.day, ASK.who] },
  { it: "Overview", go: () => open("/overview"), stands: [STATE.ready.label, WAYS.answers, WAYS.weeks, WHAT_IF.label, CRITICAL.label, OVERDUE.label] },
  { it: "the morning", go: () => open("/overview"), stands: [MORNING.changed, MORNING.worst, MORNING.start] },
  {
    it: "a spoken question and its answer",
    go: async () => {
      vi.stubGlobal("webkitSpeechRecognition", class { start() {} stop() {} abort() {} });
      vi.stubGlobal("speechSynthesis", Object.assign(new EventTarget(), { getVoices: () => [{ lang: "en-US", localService: true }], cancel: () => undefined }));
      vi.spyOn(navigator, "vendor", "get").mockReturnValue("Apple Computer, Inc.");
      open("/overview", "voice");
      await press(like(ASK.open));
      await userEvent.type(await screen.findByRole("textbox", { name: /question/i }), "Which suppliers hold the most orders?{Enter}");
      await canPress(VOICE.read);
      await press(like(VOICE.speak));
    },
    press: [VOICE.finish, VOICE.read],
  },
  { it: "the menu of the account", go: async () => { open("/overview"); await press(/^Account of/); }, press: [NEWS.title, ACCOUNT.explains, ACCOUNT.search, ACCOUNT.password, ACCOUNT.out, ACCOUNT.guide, TEAM.me, TOUR.menu, SIZE.title] },
  { it: "the tour", go: async () => { open("/overview"); await press(/^Account of/); await userEvent.click(await screen.findByRole("menuitem", { name: TOUR.menu })); }, stands: [TOUR.skip] },
  { it: "the story of a page", go: () => open("/overview"), press: [STORY.open] },
  { it: "Overview, once more", go: () => open("/overview"), stands: [WAYS.mine] },
  { it: "My dashboard", go: async () => { open("/overview?view=mine"); await press(/^Put in ?Ready Now/); }, press: [BOARD.arrange, BOARD.undo, SHARE.press] },
  { it: "My dashboard, while it is arranged", go: async () => { open("/overview?view=mine"); await press(/^Put in ?Ready Now/); await press(BOARD.arrange); }, press: [BOARD.done, SLICE.add] },
  {
    it: "the panel of an order that waits",
    go: () => open(to.order(ORDERS.find((r) => r.status === "short")!.ref)),
    stands: [WHAT_TO_DO, HANDS.title],
    press: [HANDS.open, RESCUE.open],
  },
  {
    it: "an order that did not start",
    go: async () => {
      open(to.orders({ view: "ready", q: ORDERS.find((r) => r.status === "ready" && r.passed && !r.old && !r.note)!.ref }));
      await userEvent.click(within(await screen.findByRole("table", { name: /^MO Readiness/ })).getAllByRole("checkbox")[1]!);
    },
    press: [ASK_WHY.other, SAY_WHY("…")],
  },
  { it: "the earlier plans", go: () => open(to.shortages({ view: "plans" })), press: [SHORTAGES_OF.plans, STRIP.play, MOVE.solved.label] },
  { it: "the large screen", go: () => open(to.overview()), press: [SCREEN.button] },
  { it: "its settings", go: () => open(to.screen()), press: [SCREEN.setUp] },
  { it: "Procurement", go: () => open("/procurement"), press: [VIEWS[0].label, ACTIONS.late.label, ACTIONS.purchase.label, COPY.open, COPY.request, UNASSIGNED.label], stands: [ACTIONS.verify.label] },
  { it: "the panel of a supplier", go: async () => { open("/procurement"); await userEvent.click((await screen.findAllByRole("button", { name: like(COPY.open) }))[0]!); }, press: [COPY.message, REPLY.open] },
  { it: "Likely late", go: () => open(to.procurement({ view: "likely" })), press: [LIKELY.tab], stands: [LIKELY.risk, HABITS.title] },
  { it: "new files that look odd", go: () => open("/data", "files"), press: [ODD.right], stands: [ODD.what] },
  { it: "Settings", go: () => open("/settings", "excluded"), press: [LIST.title, LIST.add, BACK.button, RULES, ACTIVITY.title, FAULTS.title] },
  {
    it: "the form that excludes",
    go: async () => { open(to.exclude({ code: "BM-0170", uom: "PC" })); await waitFor(() => expect(screen.getAllByRole("checkbox").some((c) => (c as HTMLInputElement).checked)).toBe(true)); },
    stands: [FORM.why],
    press: [FORM.save("…")],
  },
  { it: "Written twice?", go: () => open("/data/twice", "twice"), press: [PAIRS.title], stands: [DECIDED.look.label] },
  {
    it: "the panel of a pair",
    go: async () => {
      open("/data/twice?open=P/MO/00001%7CP/PCON/00002", "twice");
      await userEvent.click((await screen.findAllByRole("button", { name: /^Put in / }))[0]!);
      await userEvent.type(screen.getByRole("textbox", { name: like(PANEL.proof) }), "Both are on the sales order");
    },
    stands: [PANEL.takeOff, PANEL.proof],
    press: [PANEL.button.ready, PANEL.twoNeeds],
  },
  {
    it: "a pair that was decided",
    go: async () => {
      open("/data/twice?open=P/MO/00001%7CP/PCON/00002", "twice");
      await userEvent.click((await screen.findAllByRole("button", { name: /^Put in / }))[0]!);
      await userEvent.type(screen.getByRole("textbox", { name: like(PANEL.proof) }), "Both are on the sales order");
      await press(PANEL.button.ready);
    },
    press: [PANEL.undo],
  },
  { it: "the marks of a list", go: async () => { open("/orders"); await userEvent.click(await screen.findByRole("button", { name: /^Filters/ })); await userEvent.click(await screen.findByRole("combobox", { name: MARKS.title })); }, stands: ["Filters", MARKS.title, MARKS.choice.worse, MARKS.choice.better] },
  { it: "what the team says of an order", go: () => open(to.order("P/MO/26043")), stands: [NOTES.title], press: [STAR.says(false)] },
  { it: "the ring of a page", go: async () => { open("/overview"); await press(like(RING.title)); }, press: [RING.title, MACROS.label] },
  { it: "the ring of an order", go: async () => { open(to.order(ORDERS[0]!.ref)); await screen.findByRole("complementary"); await press(like(RING.title)); }, press: [ON_ORDER.open.label] },
  { it: "its macros", go: async () => { open("/overview"); await macros(); }, press: [MACROS.morning.label, MACROS.add.label, CHOOSE.title] },
  { it: "a macro that is made", go: async () => { open("/overview"); await macros(); await inRing(MACROS.add.label); }, press: [MACROS.addPage] },
  { it: "filters that are on", go: async () => { open("/orders?start=late&q=MO"); await screen.findByRole("searchbox"); }, press: [CLEAR(2)] },
  { it: "kept views", go: async () => { open("/orders"); await press(like(KEPT.button(""))); await userEvent.type(await screen.findByRole("textbox", { name: KEPT.name }), "Mine"); await press(KEPT.keep); }, stands: [KEPT.views], press: [KEPT.keep, KEPT.openWith] },
  { it: "a report", go: () => open("/reports/late"), press: [EXPORT] },
  { it: "a report that Ask AI changed", go: async () => { await reshaped(); await userEvent.click(screen.getByRole("link", { name: "Overdue incoming" })); await screen.findByRole("group", { name: MY.changed }); }, press: [MY.undo, MY.original] },
  { it: "a report that Ask AI took off the list", go: async () => { await reshaped(); await press(like("Removed")); }, press: ["Removed"], stands: [MY.back] },
  { it: "the list of the reports, for a new one", go: () => open("/reports"), press: [MY.build] },
  { it: "a report that a Super Admin has changed", go: () => forAll({ changed: ["late"] }, MY.changed), press: [MY.forAll] },
  { it: "what is asked before it counts for everyone", go: async () => { await forAll({ changed: ["late"] }, MY.changed); await press(MY.forAll); }, press: [MY.sure.show.yes] },
  { it: "a report that is set up for everyone", go: () => forAll({ everyone: { late: { who: "Pat", at: "2026-12-21T06:00:00+00:00", own: false } } }, MY.setUp("Pat", "21 Dec 2026")), press: [MY.onlyMe, MY.offAll] },
  { it: "a report that is set up for everyone, and otherwise for oneself", go: () => forAll({ changed: ["late"], everyone: { late: { who: "Pat", at: "2026-12-21T06:00:00+00:00", own: true } } }, MY.changed), press: [MY.asAll] },
  { it: "a report that is off one's own list", go: () => forAll({ removed: ["late"] }, MY.off), press: [MY.offAll] },
  { it: "a report that is off for everyone", go: () => forAll({ offAll: ["late"] }, MY.offForAll), press: [MY.backAll] },
  { it: "Data", go: () => { data = (d) => ({ published: [...d.published, batch(d.published[0]!, {})] }); open("/data"); }, stands: [UPLOAD.files, UPLOAD.day, UPLOAD.others], press: [UPLOAD.check, UPLOAD.use] },
  {
    it: "files that wait to be published",
    go: () => {
      data = (d) => ({ upload: batch(d.published[0]!, { state: "ready", mine: true, files: [] }) });
      open("/data");
    },
    stands: Object.values(ROLE),
    press: [UPLOAD.drop, UPLOAD.publish("…")],
  },
  { it: "a list with ticked rows", go: async () => { open("/shortages"); await waitFor(() => expect(document.querySelector("tbody .hd-box")).toBeTruthy()); await userEvent.click(document.querySelector("tbody .hd-box")!); }, press: [TICKS.excel, TICKS.task] },
  { it: "Errors", go: () => open("/settings/errors"), press: [FAULTS.look] },
  { it: "Activity", go: () => open("/settings/activity"), press: [EXPORT] },
  ...[
    { of: "an order", at: to.order(ORDERS[0]!.ref) },
    { of: "a material", at: to.material({ code: "BM-0170", uom: "PC" }) },
    { of: "a supplier", at: to.supplier(new Plant().buying(6).calls[0]!.key) },
  ].map(({ of, at }) => ({ it: `the panel of ${of}, for a task`, go: async () => { open(at); await userEvent.click(await within(await screen.findByRole("complementary")).findByRole("button", { name: TEAM.give })); await screen.findByRole("dialog"); }, press: [TEAM.giveIt] })),
  { it: "Tasks", go: () => open("/tasks"), press: [TEAM.tasks, TEAM.mine, TEAM.notices, TEAM.give] },
  { it: "a task", go: () => open("/tasks?open=1"), press: [TEAM.hand, TEAM.complete] },
  { it: "Settings, for a Super Admin", go: () => open("/settings"), press: [TEAM.accounts, TEAM.rights] },
  { it: "Accounts", go: () => open(to.accounts()), press: [TEAM.add] },
  { it: "the form for another account", go: async () => { open(to.accounts()); await press(TEAM.add); }, press: [TEAM.make] },
  {
    it: "the panel of an account",
    go: async () => { open(to.accounts(3)); await userEvent.click((await within(await screen.findByRole("complementary")).findAllByRole("checkbox")).find((c) => !(c as HTMLInputElement).disabled)!); },
    press: [TEAM.saveRights, TEAM.password, TEAM.close],
  },
  { it: "an account that is closed", go: () => open(to.accounts(5)), press: [TEAM.reopen] },
];

describe("what the guide names", () => {
  it.each(WHERE)("stands on its page: $it", async ({ go, press: some = [], stands: others = [] }) => {
    await go();
    for (const name of others) await stands(name);
    for (const name of some) await canPress(name);
  }, 30_000);

  it("is looked for above, each word of it", () => {
    const looked = WHERE.flatMap((p) => [...(p.press ?? []), ...(p.stands ?? [])]);
    expect(named.filter((n) => !looked.includes(n))).toEqual([]);
    expect([...Object.values(TEAM), ...Object.values(ASK)].filter((n) => !named.includes(n))).toEqual([]);
  });

  it("is never written into a step by hand", () => {
    const text = says.filter((part) => typeof part === "string").join(" | ");
    const own = [...new Set([...named, ...TONES.flatMap((t) => t.words)])].filter((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`).test(text));
    expect(own).toEqual([]);
    expect(text).not.toMatch(/[“”"]/);
  });
});

const heads = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const titles = (of: Topic[]) => of.map((t) => t.title);
const read = async () => { await screen.findByRole("heading", { name: COLOURS.title }); };

describe("the page", () => {
  it("has every task for a Super Admin, each once, with an address of its own", async () => {
    open("/guide");
    await read();
    expect(heads()).toEqual([...titles(EVERYONE), COLOURS.title, ...titles(ADMIN)]);
    const ways = within(screen.getByRole("navigation", { name: GUIDE.contents })).getAllByRole("link");
    expect(ways.map((a) => a.getAttribute("href")).sort()).toEqual([...topics, COLOURS].map((t) => to.guide(t.id)).sort());
    for (const a of ways) expect(document.getElementById(a.getAttribute("href")!.split("#")[1]!)?.textContent).toBe(a.textContent);
  });

  it("tells whoever only reads what they may do, and nothing of a Super Admin", async () => {
    rights = ["read", "tasks"];
    open("/guide");
    await read();
    expect(heads()).toEqual([...titles(EVERYONE.filter((t) => !t.right || t.right === "tasks")), COLOURS.title]);
    expect(screen.queryByRole("heading", { name: GUIDE.admin })).toBeNull();
    expect(screen.getByText(GUIDE.less)).toBeTruthy();
    expect(screen.queryByText(ASK_WHY.other)).toBeNull();
  });

  it("adds one task when one right is given", async () => {
    rights = ["read", "tasks", "export", "publish"];
    open("/guide");
    await read();
    expect(heads()).toContain("Upload new files and publish them");
    expect(heads()).toContain("Take a report or an Excel file");
    expect(heads()).not.toContain("Leave a material out");
  });

  it("is there before the first plan, and leads to the pages", async () => {
    const router = open("/guide", "noplan");
    await read();
    await userEvent.click(within(screen.getByRole("region", { name: GUIDE.title })).getAllByRole("link", { name: PAGE.data })[0]!);
    await waitFor(() => expect(router.state.location.pathname).toBe("/data"));
  });

  it("is not there before the team is released: no line in the menu, and no page", async () => {
    vi.stubEnv("VITE_ON", "overview,materials");
    open("/guide");
    await press(/^Account of/);
    expect(await screen.findByRole("menuitem", { name: ACCOUNT.out })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: ACCOUNT.guide })).toBeNull();
    expect(screen.queryByRole("heading", { name: COLOURS.title })).toBeNull();
    cleanup();
  });

  it("puts every word that has a colour under one colour, once", () => {
    const all = TONES.flatMap((t) => t.words);
    expect(new Set(all).size).toBe(all.length);
    for (const t of TONES) expect(t.words.length).toBeGreaterThan(0);
  });
});
