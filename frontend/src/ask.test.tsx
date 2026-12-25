/** Ask AI: what is made of an answer, the panel beside the pages, and its settings. The answers are those of the server (made/ai.ts). */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createFormat, HadiProvider } from "hadi-ui";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beneath, filled, placeOf, sourceOf } from "./ai";
import type { Answered, Asked, Drawn, Put, Regular } from "./api/ai";
import { forget } from "./api/call";
import { App } from "./App";
import { Beneath } from "./AskShows";
import type { Look } from "./Plot";
import { aiAnswers } from "./made/ai";
import { pretend, type Scene } from "./made/server";
import { AI_SETTINGS, AI_STATE, FIRST, LAST, MINE, SHOWS, WHEN, WHY } from "./words/ai";
import { AI } from "./words/ask";
import { saysOfNotice } from "./words/notices";
import { OFF } from "./words/ring";

const format = createFormat("en-GB", "latn");
let asked: { url: string; body?: Record<string, unknown> }[] = [];
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
    return answer(url, init);
  }));
};
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const posted = (url: string) => asked.filter((a) => a.url === url && a.body).map((a) => a.body!);
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked = [];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("an answer", () => {
  const [english, arabic, chart] = aiAnswers.answers.map((x) => x.answer as unknown as Answered);
  it("has the figures of Nexus and a link on every name", () => {
    const said = filled(english!, format);
    expect(said).toContain("[PB-0030](/materials?view=all&open=PB-0030%7CKG) (Name of PB-0030): 595 KG are missing");
    expect(said).toContain("[Norrvik Steel](/procurement?open=supplier%3ANorrvik+Steel). The delivery of 11 Nov 2026 is 20 days late");
    expect(said).not.toContain("[[");
  });
  it("keeps a link in bold words a link", () => {
    expect(filled(english!, format)).toContain("**First step: ask **[Norrvik Steel](/procurement?open=supplier%3ANorrvik+Steel)** for a new day of **[BL-0010]");
  });
  it("in Arabic holds every figure and name together, from left to right", () => {
    expect(filled(arabic!, format)).toContain("ناقص منه \u2066595 KG\u2069");
  });
  it("draws its chart below the words", () => {
    expect(filled(chart!, format)).toBe("[PB-0030](/materials?view=all&open=PB-0030%7CKG) stays below zero from the first month on.");
    expect(beneath(chart!).map((x) => x.symbol)).toEqual(["c1"]);
  });
  it.each<[Put, string]>([
    [{ kind: "number", value: -0.004, unit: "KG", of: "" }, "> −0.01 KG"],
    [{ kind: "number", value: 1200, unit: "KG", of: "", without: 3 }, "1,200 KG (without 3 rows that are not known)"],
    [{ kind: "number", value: 12.5, unit: "%", of: "" }, "12.5%"],
    [{ kind: "month", value: "2027-01-01", unit: "", of: "" }, "January 2027"],
    [{ kind: "date", value: null, unit: "", of: "" }, AI.notKnown],
    [{ kind: "person", label: "Omar" }, "Omar"],
    [{ kind: "report", label: "متابعة 7" }, "[متابعة 7](/reports/mine)"],
    [{ kind: "page", label: "Data: Written twice?", href: "/data/twice" }, "[Data: Written twice?](/data/twice)"],
    [{ kind: "page", label: "Print a list", href: "/guide#print" }, "[Print a list](/guide#print)"],
    [{ kind: "sec", label: "A[1]|*b*" }, "[A(1)/b](/orders?view=all&q=A%5B1%5D%7C*b*)"],
    [{ kind: "material", label: "X-1" }, "[X-1](/materials?view=all&q=X-1)"],
    [{ kind: "month", value: "Before Dec 2026", unit: "", of: "" }, "Before Dec 2026"],
  ])("puts in %o", (put, said) => expect(filled({ text: "[[ a1 ]]", places: { a1: put } }, format)).toBe(said));
  it("shows nothing for a symbol that nobody gave", () => expect(filled({ text: "It is [[a9]].", places: {} }, format)).toBe("It is ."));
  it("leads to where its figures stand", () => {
    expect(sourceOf(english!.about[0]!).href).toBe("/orders?view=all&open=P%2FMO%2F26013");
    expect(sourceOf({ table: "late", page: "Reports", shown: "", months: 3, start: "2027-01" }).href).toBe("/reports/late?from=2027-01&months=3");
  });
  it("knows what is open on the page", () => {
    expect(placeOf("/materials", "?open=GL-0100%7CPC")).toEqual({ place: { page: "materials", kind: "material", id: "GL-0100|PC" }, label: "GL-0100" });
    expect(placeOf("/procurement", "?view=material&open=GL-0100%7CPC")).toEqual({ place: { page: "procurement", kind: "material", id: "GL-0100|PC" }, label: "GL-0100" });
    expect(placeOf("/shortages", "", { kind: "supplier", key: "supplier:Norrvik Steel" })).toEqual({ place: { page: "shortages", kind: "supplier", id: "supplier:Norrvik Steel" }, label: "Norrvik Steel" });
    expect(placeOf("/settings", "?open=add")).toEqual({ place: { page: "settings" }, label: null });
    expect(placeOf("/data/twice", "")).toEqual({ place: { page: "data/twice" }, label: null });
    expect(placeOf("/reports/late", "?months=3")).toEqual({ place: { page: "reports/late" }, label: null });
  });
});

describe("a chart under the words", () => {
  const draw = (more: Partial<Drawn>) => {
    const of = { title: "Orders by start", kind: "stacked", unit: "", labels: ["Before Dec 2026", "2026-12-01", "Not known"], labelKind: "month", about: "", set: "", series: [], ...more } as Drawn;
    return render(<MemoryRouter><HadiProvider locale="en-GB"><Beneath of={{} as Asked} all={[{ symbol: "c1", of }]} onPress={() => Promise.resolve()} /></HadiProvider></MemoryRouter>).container;
  };
  const colours = (of: HTMLElement) => [...of.querySelectorAll(".hd-legend i")].map((i) => i.getAttribute("data-look"));
  const three = (...looks: (Look | "")[]) => looks.map((look, i) => ({ name: `S${i}`, look, values: [1, 2, 3] }));
  it("says what is no month as it is", () => {
    draw({ series: three("less", "good") });
    expect(screen.getAllByRole("img").map((x) => x.getAttribute("aria-label")!.split(":")[0])).toEqual(["Before Dec 2026", "Dec", "Not known"]);
  });
  it("gives a state its colour, and none a colour of a state when one has no meaning", () => {
    expect(colours(draw({ series: three("less", "check", "need") }))).toEqual(["less", "check", "need"]);
    cleanup();
    expect(colours(draw({ series: three("less", "") }))).toEqual(["plain0", "plain1"]);
    cleanup();
    expect(colours(draw({ series: three("less", "less") }))).toEqual(["plain0", "plain1"]);
  });
});

const panel = () => screen.findByRole("complementary", { name: AI.name });
const say = async (words: string) => userEvent.type(within(await panel()).getByRole("textbox"), `${words}{Enter}`);

describe("the panel", () => {
  it("opens and closes with Ctrl and I, asks about what is open, and shows the answer", async () => {
    serve();
    open("/orders?view=all&open=P/MO/26013");
    await screen.findByRole("button", { name: AI.open });
    // The panel of the order takes the focus when it comes, also from a question that is being typed.
    await waitFor(() => expect(document.activeElement?.tagName).toBe("H2"), { timeout: 20_000 });
    await userEvent.keyboard("{Control>}i{/Control}");
    const side = within(await panel());
    expect(side.getByText(FIRST.order![0]!)).toBeTruthy();
    expect(side.queryByText(/can be wrong/i)).toBeNull();
    await say("Why does it wait?");
    expect((await side.findAllByRole("link", { name: "Norrvik Steel" }, { timeout: 9000 })).length).toBeGreaterThan(0);
    const [sent] = posted("/api/ai/ask");
    expect(sent).toMatchObject({ question: "Why does it wait?", place: { page: "orders", kind: "order", id: "P/MO/26013" } });
    await say("And then?");
    await waitFor(() => expect(posted("/api/ai/ask")[1]).toMatchObject({ talk: aiAnswers.waiting.key }));
    await userEvent.keyboard("{Control>}i{/Control}");
    await waitFor(() => expect(screen.queryByRole("complementary", { name: AI.name })).toBeNull());
  }, 40_000);

  it("explains the page and leads to the guide, and on a phone makes room for what is opened", async () => {
    serve();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: /max-width/.test(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    const router = open("/data/twice");
    await userEvent.click(await screen.findByRole("button", { name: AI.name }));
    await say("What is this page for?");
    const link = await within(await panel()).findByRole("link", { name: "See why an order cannot start" }, { timeout: 9000 });
    expect(posted("/api/ai/ask")[0]).toMatchObject({ place: { page: "data/twice" } });
    await userEvent.click(link);
    await waitFor(() => expect(router.state.location).toMatchObject({ pathname: "/guide", hash: "#order" }));
    await waitFor(() => expect(screen.queryByRole("complementary", { name: AI.name })).toBeNull());
  });
  it("makes room on a phone also for a link to the page that is open already", async () => {
    serve();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: /max-width/.test(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
    open("/orders");
    await userEvent.click(await screen.findByRole("button", { name: AI.name }));
    await say("What is this page for?");
    await userEvent.click(await within(await panel()).findByRole("link", { name: "MO Readiness" }, { timeout: 9000 }));
    await waitFor(() => expect(screen.queryByRole("complementary", { name: AI.name })).toBeNull());
  });
  it("opens from the ring about what the pointer was on, until another page is open", async () => {
    serve();
    const router = open("/orders?view=late");
    const [first, second] = await screen.findAllByRole("button", { name: /P\/MO\/\d+$/ }, { timeout: 20_000 });
    await screen.findByRole("button", { name: /^Actions/ }, { timeout: 20_000 }); // the ring comes after the page
    const ask = async (row: HTMLElement) => {
      row.focus();
      await userEvent.keyboard("{Shift>}{F10}{/Shift}");
      fireEvent.click(await screen.findByRole("menuitem", { name: /^Ask AI/ }), { detail: 0 });
      return within(await panel());
    };
    const ref = (row: HTMLElement) => /P\/MO\/\d+/.exec(row.textContent!)![0];
    const side = await ask(first!);
    expect(side.getByText(FIRST.order![0]!)).toBeTruthy();
    expect(posted("/api/ai/ask")).toHaveLength(0);
    await ask(second!);
    await say("Why?");
    await waitFor(() => expect(posted("/api/ai/ask")[0]).toMatchObject({ place: { page: "orders", kind: "order", id: ref(second!) } }));
    await side.findAllByRole("link", { name: "Norrvik Steel" }, { timeout: 9000 });
    await router.navigate("/shortages");
    await say("And here?");
    await waitFor(() => expect(posted("/api/ai/ask")[1]!.place).toEqual({ page: "shortages" }));
  }, 30_000);
  it("is grey in the ring of whoever may not ask", async () => {
    serve("reads");
    open("/shortages");
    await userEvent.click(await screen.findByRole("button", { name: /^Actions/ }));
    const piece = await screen.findByRole("menuitem", { name: `Ask AI. ${OFF.ask}` });
    expect(piece.getAttribute("aria-disabled")).toBe("true");
  });
  it("can be stopped", async () => {
    serve();
    open("/overview");
    await userEvent.click(await screen.findByRole("button", { name: AI.open }));
    await say("What?");
    await userEvent.click(await within(await panel()).findByRole("button", { name: "Stop" }));
    await waitFor(() => expect(posted("/api/ai/stop")).toHaveLength(1));
    expect(await within(await panel()).findByRole("button", { name: "Send" })).toBeTruthy();
  });
  it("a new conversation stops what is still being answered", async () => {
    serve();
    open("/overview");
    await userEvent.click(await screen.findByRole("button", { name: AI.open }));
    await say("What?");
    const side = within(await panel());
    await side.findByRole("button", { name: "Stop" });
    await userEvent.click(side.getByRole("button", { name: /new/i }));
    await waitFor(() => expect(posted("/api/ai/stop")).toHaveLength(1));
    expect(side.queryByText("What?")).toBeNull();
    expect(await side.findByRole("button", { name: "Send" })).toBeTruthy();
  });
  it("says why there is no answer, and asks the same again", async () => {
    serve("ai_fails");
    open("/overview");
    await userEvent.click(await screen.findByRole("button", { name: AI.open }));
    await say("What?");
    const side = within(await panel());
    expect(await side.findByText(WHY.away!, undefined, { timeout: 9000 })).toBeTruthy();
    await userEvent.click(side.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(posted("/api/ai/ask").map((b) => b.question)).toEqual(["What?", "What?"]));
    const [one, two] = posted("/api/ai/ask");
    expect(one!.key).not.toBe(two!.key);
  });
  it.each<[Scene, string]>([["ai_off", aiAnswers.off.words], ["ai_day", aiAnswers.day.words]])("%s: the box is closed and says why", async (scene, words) => {
    serve(scene);
    open("/overview");
    await userEvent.click(await screen.findByRole("button", { name: AI.open }));
    const side = within(await panel());
    expect(await side.findByText(words)).toBeTruthy();
    expect(side.queryByRole("textbox")).toBeNull();
  });
  it("is not offered to whoever has not got the right, nor before it is released", async () => {
    serve("reads");
    open("/overview");
    await screen.findByRole("button", { name: /^Account of/ });
    expect(screen.queryByRole("button", { name: AI.open })).toBeNull();
    await userEvent.keyboard("{Control>}i{/Control}");
    expect(asked.some((a) => a.url.startsWith("/api/ai"))).toBe(false);
    cleanup();
    vi.stubEnv("VITE_ON", "overview,settings,team");
    serve();
    open("/overview");
    await screen.findByRole("button", { name: /^Account of/ });
    expect(screen.queryByRole("button", { name: AI.open })).toBeNull();
  });
});

describe("its settings", () => {
  const at = "/settings/assistant";
  it("opens and closes it for a person; with the role there is nothing to switch", async () => {
    serve();
    open(at);
    const rana = await screen.findByRole("switch", { name: AI_SETTINGS.on("Rana Reader") });
    expect(screen.queryByRole("switch", { name: AI_SETTINGS.on("Ann Planner") })).toBeNull();
    await userEvent.click(rana);
    await waitFor(() => expect(screen.getByRole<HTMLInputElement>("switch", { name: AI_SETTINGS.on("Rana Reader") }).checked ?? true).toBe(true));
    expect(posted("/api/ai/people/3")).toEqual([{ on: true }]);
  });
  it("sets the limits, and none", async () => {
    serve();
    open(at);
    const month = await screen.findByRole("textbox", { name: AI_SETTINGS.month });
    const save = () => screen.getByRole<HTMLButtonElement>("button", { name: AI_SETTINGS.save });
    expect(save().disabled).toBe(true);
    await userEvent.clear(month);
    expect(save().disabled).toBe(true); // an empty box is no “no limit”
    await userEvent.type(month, "80");
    await userEvent.click(screen.getAllByRole("checkbox", { name: AI_SETTINGS.none })[1]!);
    await userEvent.click(save());
    expect(await screen.findByText("$0.08 of $80.00")).toBeTruthy();
    expect(posted("/api/ai/settings")).toEqual([{ version: 1, month: 80, day: null }]);
  });
  it("shows what somebody else set meanwhile", async () => {
    serve("another");
    open(at);
    const day = await screen.findByRole("textbox", { name: AI_SETTINGS.day });
    await userEvent.type(day, "0");
    await userEvent.click(screen.getByRole("button", { name: AI_SETTINGS.save }));
    expect(await screen.findByText(aiAnswers.changed.body.message)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole<HTMLInputElement>("textbox", { name: AI_SETTINGS.day }).value).toBe("30"));
  });
  it("says that it has no key", async () => {
    serve("ai_off");
    open(at);
    expect(await screen.findByText(AI_STATE.none)).toBeTruthy();
  });
});

describe("what stands under an answer", () => {
  const asks = async (words: string, ...scenes: Scene[]) => {
    serve(...scenes);
    const router = open("/overview");
    await userEvent.click(await screen.findByRole("button", { name: AI.open }));
    await say(words);
    return { router, side: within(await panel()) };
  };
  const long = { timeout: 9000 };
  it("a file is taken, and a report comes by itself only after the press", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
    const { side } = await asks("Send me an Excel every day at seven");
    await userEvent.click(await side.findByRole("button", { name: SHOWS.take("Missing materials", "PDF") }, long));
    await waitFor(() => expect(asked.some((a) => /^\/api\/ai\/papers\/[0-9a-f-]+\.pdf$/.test(a.url))).toBe(true));
    expect(posted("/api/ai/do")).toEqual([]);
    expect(side.getByText("Every day at 07:00")).toBeTruthy();
    await userEvent.click(side.getByRole("button", { name: SHOWS.act.report.press }));
    expect(await side.findByRole("link", { name: SHOWS.regular })).toBeTruthy();
    expect(posted("/api/ai/do")).toEqual([{ key: posted("/api/ai/ask")[0]!.key, symbol: "p1", yes: true }]);
    expect(side.queryByRole("button", { name: SHOWS.act.report.press })).toBeNull();
  }, 20_000);
  it("a proposal is laid aside, and a page opens with its filters", async () => {
    const { side, router } = await asks("Give me a task and open the page");
    await side.findByRole("button", { name: SHOWS.act.task.press }, long);
    await userEvent.click(side.getByRole("button", { name: SHOWS.open }));
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe("/reports/readiness?state=Uncovered+Shortage"));
    await userEvent.click(side.getAllByRole("button").find((b) => /discard|not now|leave/i.test(b.textContent))!);
    await waitFor(() => expect(posted("/api/ai/do")).toMatchObject([{ yes: false }]));
    await waitFor(() => expect(side.queryByRole("button", { name: SHOWS.act.task.press })).toBeNull());
  }, 20_000);
  it("a material is excluded only after the press, with the orders that change named before it", async () => {
    const { side } = await asks("Exclude the board");
    const press = await side.findByRole("button", { name: SHOWS.act.exclude.press }, long);
    expect(side.getByText("1: P/MO/26016")).toBeTruthy();
    expect(posted("/api/ai/do")).toEqual([]);
    await userEvent.click(press);
    expect((await side.findByRole("link", { name: SHOWS.list })).getAttribute("href")).toBe("/settings");
    expect(posted("/api/ai/do")).toMatchObject([{ symbol: "p1", yes: true }]);
  }, 20_000);
  it("a message is copied and says that Nexus does not send it", async () => {
    userEvent.setup(); // with a clipboard
    const { side } = await asks("Write to the supplier");
    expect(await side.findByText(SHOWS.notSent("Norrvik Steel"), undefined, long)).toBeTruthy();
    await userEvent.click(side.getByRole("button", { name: SHOWS.copy }));
    expect(await navigator.clipboard.readText()).toMatch(/^Dear Norrvik Steel,/);
  }, 20_000);
  describe("the first step", () => {
    it("has its message and the rescue plan one press away", async () => {
      const { side, router } = await asks("Why does it wait?");
      const step = within(await side.findByRole("group", { name: "Call Norrvik Steel" }, long));
      await userEvent.click(step.getByRole("button", { name: SHOWS.step.supplier }));
      await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe("/procurement?months=6&open=supplier%3ANorrvik+Steel"));
      await userEvent.click(step.getByRole("button", { name: SHOWS.step.rescue }));
      await waitFor(() => expect(router.state.location.search).toBe("?view=all&open=P%2FMO%2F26013&part=rescue"));
    }, 20_000);
    const under = (open: unknown, rescue = "") => {
      const answer = { text: "[[n1]]", places: { n1: { what: "step", title: "Do it", open, rescue } }, about: [] } as unknown as Answered;
      const { container } = render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <Beneath of={{ key: "k", did: {} } as Asked} all={beneath(answer)} onPress={vi.fn()} /> }])} />);
      return within(container).queryAllByRole("button").map((b) => b.textContent);
    };
    it.each([
      [{ kind: "material", key: "PB-1|KG", do: "purchase" }, [SHOWS.step.purchase]],
      [{ kind: "material", key: "PB-1|KG", do: "verify" }, [SHOWS.step.verify]],
      [{ kind: "order", key: "MO/1" }, [SHOWS.step.order]],
      [null, []],
    ])("opens what belongs to %o", (what, buttons) => expect(under(what)).toEqual(buttons));
    it("opens a page that looks as far as the step", async () => {
      const answer = { text: "[[n1]]", places: { n1: { what: "step", title: "Do it", open: { kind: "supplier", key: "supplier:A", months: 14 }, rescue: "" } }, about: [] } as unknown as Answered;
      const router = createMemoryRouter([{ path: "*", element: <Beneath of={{ key: "k", did: {} } as Asked} all={beneath(answer)} onPress={vi.fn()} /> }]);
      render(<RouterProvider router={router} />);
      await userEvent.click(screen.getByRole("button", { name: SHOWS.step.supplier }));
      expect(new URLSearchParams(router.state.location.search).get("months")).toBe("14");
    });
    it("leaves the rescue plan out where that is not switched on yet", () => {
      vi.stubEnv("VITE_ON", "procurement,orders");
      expect(under({ kind: "supplier", key: "supplier:A" }, "MO/1")).toEqual([SHOWS.step.supplier]);
    });
  });
});

describe("what comes to me by itself", () => {
  const [alert, report] = aiAnswers.mine.regulars as unknown as [Regular, Regular];
  const at = async (...scenes: Scene[]) => {
    serve(...scenes);
    open("/reports/mine");
    return within(await screen.findByRole("region", { name: MINE.title }));
  };
  it("lists reports, alerts and files, and turns one off", async () => {
    const page = await at();
    const table = within(await page.findByRole("table", { name: MINE.regulars }));
    expect(table.getByText(MINE.daily("07:00"))).toBeTruthy();
    expect(table.getByText(MINE.every)).toBeTruthy();
    expect(within(page.getByRole("table", { name: MINE.papers })).getByRole("button", { name: SHOWS.take("Missing materials", "Excel") })).toBeTruthy();
    await userEvent.click(table.getByRole("switch", { name: MINE.turn(alert.title) }));
    await waitFor(() => expect(posted(`/api/ai/regulars/${alert.id}`)).toEqual([{ version: 1, on: false }]));
  });
  it("another day and hour are chosen, and it is removed after a question", async () => {
    const page = await at();
    await userEvent.click(await page.findByRole("button", { name: MINE.time(report.title) }));
    const box = within(await screen.findByRole("dialog"));
    for (const day of ["Friday", "Saturday"]) await userEvent.click(box.getByRole("checkbox", { name: day }));
    await userEvent.click(box.getByRole("button", { name: WHEN.save }));
    await waitFor(() => expect(posted(`/api/ai/regulars/${report.id}`)).toEqual([{ version: 1, days: [0, 1, 2, 3, 6], hour: "07:00", asked: false }]));
    await userEvent.click(await page.findByRole("button", { name: MINE.remove(report.title) }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: MINE.removeIt }));
    await waitFor(() => expect(posted(`/api/ai/regulars/${report.id}`)[1]).toEqual({ version: 2, remove: true }));
    await waitFor(() => expect(page.queryByRole("button", { name: MINE.remove(report.title) })).toBeNull());
  });
  it("is made now, and kept to be made only when somebody asks", async () => {
    const page = await at();
    await userEvent.click(await page.findByRole("button", { name: MINE.now(report.title) }));
    await waitFor(() => expect(posted(`/api/ai/regulars/${report.id}`)).toEqual([{ version: 1, now: true }]));
    expect(await page.findByText(MINE.made)).toBeTruthy();
    expect(page.getByRole("button", { name: MINE.now(report.title) }).hasAttribute("disabled")).toBe(true);
    // It looks again by itself until the file is there.
    expect(await page.findByText(LAST.sent.says, undefined, { timeout: 8_000 })).toBeTruthy();
    await userEvent.click(page.getByRole("button", { name: MINE.time(report.title) }));
    const box = within(await screen.findByRole("dialog"));
    await userEvent.click(box.getByRole("radio", { name: WHEN.asked }));
    await userEvent.click(box.getByRole("button", { name: WHEN.save }));
    await waitFor(() => expect(posted(`/api/ai/regulars/${report.id}`)[1]).toEqual({ version: 1, days: [], hour: null, asked: true }));
    expect(await page.findByText(MINE.asked)).toBeTruthy();
    expect(page.queryByRole("switch", { name: MINE.turn(report.title) })).toBeNull();
  }, 20_000);
  it("says that it was changed in another window, and when nothing can come", async () => {
    const page = await at("another");
    await userEvent.click(await page.findByRole("switch", { name: MINE.turn(report.title) }));
    expect(await page.findByText(/changed in another window/)).toBeTruthy();
    cleanup();
    expect(await (await at("ai_off")).findByText(MINE.off)).toBeTruthy();
  });
  it("is not there for whoever may not ask", async () => {
    serve("reads");
    open("/reports");
    await screen.findByRole("heading", { name: "Reports" });
    expect(screen.queryByRole("tab", { name: MINE.tab })).toBeNull();
  });
  it("the bell says that a report is ready and what is new in an alert", () => {
    const by = { id: 1, fullName: "Ann", photo: null };
    const n = { id: 1, at: "2026-12-21T07:00:00Z", read: false, by, task: null };
    expect(saysOfNotice({ ...n, kind: "paper", of: { title: "Missing", paper: "x", files: ["excel", "pdf"], rows: 2, cutoff: "2026-12-21" } }, format)).toEqual({ title: "“Missing” is ready", body: "Excel and PDF, from the files of 21 Dec 2026.", href: "/reports/mine" });
    expect(saysOfNotice({ ...n, kind: "alert", of: { title: "Worse", new: 5, all: 9, names: ["A", "B", "C"], cutoff: "2026-12-21", table: "changed_orders" } }, format)).toEqual({ title: "Worse: 5 new", body: "A, B, C, 2 more. 9 in all, from the files of 21 Dec 2026.", href: "/orders?view=all" });
  });
});
