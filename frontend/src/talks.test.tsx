/** The conversations with Ask AI: an answer in its parts, the list of chats, the whole window, sharing, and the chats of a thing. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createFormat } from "hadi-ui";
import { describe, expect, it } from "vitest";
import { partsOf, plainOf } from "./ai";
import type { Answered, TalkRow } from "./api/ai";
import { groupsOf } from "./AskTalks";
import { groupOf } from "./days";
import { aiAnswers } from "./made/ai";
import type { Scene } from "./made/server";
import { asked, askTests, open, panel, posted, say, serve } from "./test-ask";
import { AROUND, LENGTH, SHARE, TALKS } from "./words/ai";
import { AI } from "./words/ask";
import { saysOfNotice } from "./words/notices";

askTests();
const long = { timeout: 9000 };
const format = createFormat("en-GB", "latn");
const { talks } = aiAnswers.list;
const theirs = aiAnswers.shared.one;
/** The panel open on the first page, with the chats of before. */
const opened = async (...scenes: Scene[]) => {
  serve(...scenes);
  const router = open("/overview");
  await userEvent.click(await screen.findByRole("button", { name: AI.open }));
  const chat = await panel();
  return { router, chat, side: within(chat) };
};
const listed = async () => {
  const at = await opened("talks");
  await userEvent.click(at.side.getByRole("button", { name: TALKS.open }));
  await at.side.findByRole("heading", { name: TALKS.groups.shared });
  return at;
};
const row = (title: string) => screen.getByText(title).closest("li")!;
const does = async (title: string, what: string) => {
  await userEvent.click(within(row(title)).getByRole("button", { name: TALKS.more(title) }));
  await userEvent.click(await screen.findByRole("menuitem", { name: what }));
};

describe("an answer in its parts", () => {
  const places = { a1: { kind: "number", value: 12, unit: "days", of: "" }, a2: { kind: "number", value: 3, unit: "", of: "" }, O1: { kind: "order", label: "MO/1", key: "MO/1" } } as unknown as Answered["places"];
  const parts = (text: string) => partsOf({ text, places }, format);
  it("has the conclusion, the figures, the reasons and the first step apart", () => {
    const { says, figures, pieces, step } = parts("[[O1]] waits.\n\n= Late by | [[a1]] | the oldest\n= Orders | [[a2]]\n\nWhy:\n- One\n- Two\n\n**First step: ask the supplier.**\n\n[[n1]]");
    expect(says).toMatch(/^\[MO\/1\]\(.*\) waits\.$/);
    expect(figures).toEqual([{ label: "Late by", value: "12 days", note: "the oldest" }, { label: "Orders", value: "3", note: "" }]);
    expect(pieces).toEqual([{ head: "Why", words: "- One\n- Two" }]);
    expect(step).toEqual({ head: "First step", words: "Ask the supplier." });
  });
  it("reads the signs that the instructions of the provider tell it to write", () => {
    const told = readFileSync(join(import.meta.dirname, "../../backend/ai/prompt.py"), "utf8").replace(/\\\n/g, "");
    const quoted = (as: RegExp) => { const found = as.exec(told); expect(found, String(as)).not.toBeNull(); return found!.slice(1); };
    const [figure] = quoted(/each “(= [^”]+)”/);
    const reasons = quoted(/a line “([^”]+:)” \(“([^”]+:)” in Arabic\)/);
    const steps = quoted(/begins with “([^”]+:)” \(“([^”]+:)” in Arabic\)/);
    steps.forEach((step, i) => {
      const { figures, pieces, step: is } = parts(`It waits.\n\n${figure}\n\n${reasons[i]}\n- One\n\n**${step} ask.**`);
      expect(figures).toEqual([{ label: "what it is", value: "12 days", note: "a few words more" }]);
      expect(pieces).toEqual([{ head: reasons[i]!.slice(0, -1), words: "- One" }]);
      expect(is).toEqual({ head: step.slice(0, -1), words: "Ask." });
    });
  });
  it("does the same with an Arabic one", () => {
    const { figures, pieces, step } = parts("الأمر واقف.\n\n= متأخر | [[a1]]\n\nالسبب:\n- واحد\n\n**أول خطوة: كلّم المورد.**");
    expect([figures.length, pieces.length, step?.words]).toEqual([1, 1, "كلّم المورد."]);
  });
  it("takes a table out of the words, with its figures known as figures", () => {
    const { says, pieces } = parts("Two rows.\n\n| Order | Late |\n| --- | ---: |\n| [[O1]] | [[a1]] |\nAfter it.");
    expect(says).toBe("Two rows.");
    expect(pieces[0]).toMatchObject({ cells: [[{ text: "Order" }, { text: "Late" }], [{ figure: false }, { text: "12 days", figure: true }]] });
    expect(pieces[1]).toEqual({ head: "", words: "After it." });
  });
  it("keeps two tables apart that only an empty line parts", () => {
    const text = "Two things.\n\n| A | B |\n|---|---|\n| x | y |\n\n| C | D |\n|---|---|\n| z | w |";
    expect(partsOf({ text, places: {} }, format).pieces.map((x) => "cells" in x && x.cells.map((row) => row.map((c) => c.text)))).toEqual([[["A", "B"], ["x", "y"]], [["C", "D"], ["z", "w"]]]);
  });
  it("leaves an answer of one line, and one that keeps no order, as they were written", () => {
    expect(parts("Three.")).toEqual({ says: "Three.", figures: [], pieces: [], step: null });
    expect(parts("Here they are:\n- One\n- Two")).toMatchObject({ says: "Here they are:", pieces: [{ head: "", words: "- One\n- Two" }] });
  });
  it("is copied as words, without the signs", () => {
    const said = plainOf({ text: "[[O1]] waits.\n\n= Late by | [[a1]] | the oldest\n\n**First step: ask.**", places }, format);
    expect(said).toContain("MO/1 waits.");
    expect(said).toContain("12 days");
    expect(said).not.toMatch(/\*\*|\[|^=|\|/m);
  });
});

describe("the list", () => {
  const now = new Date(2026, 11, 21, 9);
  const at = (day: number, hour = 8) => new Date(2026, 11, day, hour).toISOString();
  it("knows today, yesterday and before by the clock of the person", () => expect([at(21, 0), at(20, 23), at(19, 23)].map((x) => groupOf(x, now))).toEqual(["today", "yesterday", "earlier"]));
  it("has each chat once: what the page is about, then the pinned ones, then the days", () => {
    const talk = (key: string, day: number, more: Partial<TalkRow> = {}): TalkRow => ({ key, title: key, says: "", at: at(day), pinned: false, open: false, about: [], ...more });
    const about = [{ kind: "order" as const, id: "MO/1" }];
    const { first, days } = groupsOf([talk("p", 1, { pinned: true }), talk("o", 21, { about }), talk("po", 2, { pinned: true, about }), talk("t", 21), talk("y", 20), talk("e", 3)], { of: about[0]!, label: "MO/1" }, now);
    expect([...first, ...days].map((g) => [g.title, g.rows.map((x) => x.key).join()])).toEqual([[TALKS.about("MO/1"), "o,po"], [TALKS.groups.pinned, "p"], [TALKS.groups.today, "t"], [TALKS.groups.yesterday, "y"], [TALKS.groups.earlier, "e"]]);
  });
  it("finds, opens, pins and renames a chat", async () => {
    const { side } = await listed();
    const [, second] = talks;
    await userEvent.type(side.getByRole("searchbox"), "six months");
    await side.findByRole("heading", { name: TALKS.found(1) });
    await userEvent.clear(side.getByRole("searchbox"));
    await side.findByRole("heading", { name: TALKS.groups.shared });

    await does(second!.title, TALKS.pin);
    await side.findByRole("heading", { name: TALKS.groups.pinned });
    await does(second!.title, TALKS.rename);
    const name = await screen.findByRole("textbox", { name: TALKS.name });
    await userEvent.clear(name);
    await userEvent.type(name, "The board{Enter}");
    await waitFor(() => expect(posted(`/api/ai/talks/${second!.key}/change`)).toEqual([{ pinned: true }, { title: "The board" }]));
    await userEvent.click((await side.findByText("The board")).closest("button")!);
    expect(await side.findByRole("heading", { name: "The board" })).toBeTruthy();
    expect(side.getByRole("textbox")).toBe(document.activeElement);
  }, 30_000);
  it("deletes a chat only after the question, and shows none in its place", async () => {
    const { side } = await listed();
    const { key, title } = talks[1]!;
    await userEvent.click(screen.getByText(title));
    await side.findByRole("heading", { name: title });
    await userEvent.click(side.getByRole("button", { name: TALKS.open }));
    await side.findByRole("heading", { name: TALKS.groups.shared });
    await does(title, TALKS.remove);
    const box = within(await screen.findByRole("alertdialog"));
    expect(box.getByText(TALKS.removeMeans)).toBeTruthy();
    expect(posted(`/api/ai/talks/${key}/change`)).toEqual([]);
    await userEvent.click(box.getByRole("button", { name: TALKS.removeIt }));
    await waitFor(() => expect(side.queryByText(title)).toBeNull());
    expect(posted(`/api/ai/talks/${key}/change`)).toEqual([{ remove: true }]);
    await userEvent.click(side.getByRole("button", { name: TALKS.back }));
    expect(side.getByRole("heading", { name: AI.name })).toBeTruthy();
  }, 30_000);
  it("says so when there is none", async () => {
    const { side } = await opened();
    await userEvent.click(side.getByRole("button", { name: TALKS.open }));
    expect(await side.findByText(TALKS.none)).toBeTruthy();
  });
});

describe("over the whole window", () => {
  it("has the list at its side and the page out of reach, until Escape or a link", async () => {
    const { side, chat, router } = await opened("talks");
    // jsdom knows `inert` as a property alone.
    const page = () => { let one = document.querySelector("main"); while (one && !one.inert) one = one.parentElement; return one; };
    await userEvent.click(side.getByRole("button", { name: TALKS.full }));
    expect(chat.dataset.full).toBe("true");
    expect(side.getByRole("region", { name: TALKS.title })).toBeTruthy();
    expect(page()).toBeTruthy();
    await userEvent.click(side.getByRole("textbox"));
    await userEvent.keyboard("{Escape}");
    expect(chat.dataset.full).toBeUndefined();
    expect(page()).toBeNull();
    expect(chat.isConnected).toBe(true);
    await userEvent.click(side.getByRole("button", { name: TALKS.full }));
    await say("What is this page for?");
    await userEvent.click(await side.findByRole("link", { name: "MO Readiness" }, long));
    await waitFor(() => expect(router.state.location.pathname).toBe("/orders"));
    await waitFor(() => expect(chat.dataset.full).toBeUndefined());
    expect(chat.isConnected).toBe(true); // beside the page there is room for both
  }, 30_000);
});

describe("around an answer", () => {
  it("offers what to ask next, and a press asks it", async () => {
    const { side } = await opened();
    await say("Why does it wait?");
    const next = await side.findByRole("list", { name: AROUND.next }, long);
    const [first] = within(next).getAllByRole("button");
    await userEvent.click(first!);
    await waitFor(() => expect(posted("/api/ai/ask")[1]!.question).toBe(first!.textContent));
    expect(side.queryByRole("list", { name: AROUND.next })).toBeNull(); // while it is being answered
  }, 20_000);
  it("is asked for in detail from then on", async () => {
    const { side } = await opened();
    await userEvent.click(side.getByRole("radio", { name: LENGTH.detailed }));
    await say("Why does it wait?");
    await waitFor(() => expect(posted("/api/ai/ask")).toMatchObject([{ detailed: true }]));
  });
  it("is shared with the colleagues that are ticked, and with nobody again", async () => {
    const { side } = await opened("talks");
    await say("Why does it wait?");
    const share = () => side.findByRole("button", { name: AROUND.share }, long);
    await userEvent.click(await share());
    let box = within(await screen.findByRole("dialog"));
    const [one] = aiAnswers.people.people;
    await userEvent.click(await box.findByRole("checkbox", { name: new RegExp(one!.fullName) }));
    await userEvent.click(box.getByRole("button", { name: SHARE.save(1) }));
    const at = `/api/ai/answers/${posted("/api/ai/ask")[0]!.key as string}/share`;
    await waitFor(() => expect(posted(at)).toEqual([{ to: [one!.id] }]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(await share());
    box = within(await screen.findByRole("dialog"));
    const again = await box.findByRole<HTMLInputElement>("checkbox", { name: new RegExp(one!.fullName) });
    expect(again.checked).toBe(true);
    await userEvent.click(again);
    await userEvent.click(box.getByRole("button", { name: SHARE.stop }));
    await waitFor(() => expect(posted(at)[1]).toEqual({ to: [] }));
  }, 30_000);
});

describe("an answer that a colleague shared", () => {
  it("is only to be read", async () => {
    const { side } = await listed();
    await userEvent.click(side.getByText(theirs.ask.question));
    expect(await side.findByText(SHARE.from(theirs.by))).toBeTruthy();
    expect(side.queryByRole("textbox")).toBeNull();
    for (const name of [AROUND.share, "Good answer"]) expect(side.queryByRole("button", { name })).toBeNull();
    await userEvent.click(side.getByRole("button", { name: TALKS.fresh }));
    expect(side.getByRole("textbox")).toBeTruthy();
  }, 20_000);
  it("comes as a notice that says who and which question", () => {
    const by = { id: 1, fullName: "Mona Farid", photo: null };
    expect(saysOfNotice({ id: 1, at: "2026-12-21T07:00:00Z", read: false, by, task: null, kind: "shared", of: { ask: theirs.ask.key, title: "Who waits?" } }, format)).toMatchObject({ title: "Mona Farid shared an answer of Ask AI with you", body: "Who waits?" });
  });
});

describe("in the panel of an order", () => {
  const at = "/orders?view=all&open=P/MO/26013";
  const before = () => screen.findByRole("heading", { name: AI.before }, { timeout: 20_000 });
  it("stand the chats about it, and a press opens one", async () => {
    serve("talks");
    open(at);
    const part = within((await before()).closest("section")!);
    const mine = talks.filter((x) => x.about.some((a) => a.id === "P/MO/26013"));
    expect(part.getAllByRole("listitem")).toHaveLength(mine.length);
    await userEvent.click(part.getByText(mine[1]!.title));
    expect(await within(await panel()).findByRole("heading", { name: mine[1]!.title })).toBeTruthy();
  }, 40_000);
  it("nothing stands when nothing was asked, or by whoever may not ask", async () => {
    serve();
    open(at);
    await screen.findByRole("heading", { name: /P\/MO\/26013/ }, { timeout: 20_000 });
    await waitFor(() => expect(asked.some((a) => a.url.startsWith("/api/ai/talks?"))).toBe(true));
    expect(screen.queryByRole("heading", { name: AI.before })).toBeNull();
    cleanup();
    asked.length = 0;
    serve("reads", "talks");
    open(at);
    await screen.findByRole("heading", { name: /P\/MO\/26013/ }, { timeout: 20_000 });
    expect(asked.some((a) => a.url.startsWith("/api/ai"))).toBe(false);
  }, 50_000);
});
