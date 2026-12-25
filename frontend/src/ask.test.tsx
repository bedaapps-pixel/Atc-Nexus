/** Ask AI: what is made of an answer, the panel beside the pages, and its settings. The answers are those of the server (made/ai.ts). */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createFormat } from "hadi-ui";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawn, filled, placeOf, sourceOf } from "./ai";
import type { Answered, Put } from "./api/ai";
import { forget } from "./api/call";
import { App } from "./App";
import { aiAnswers } from "./made/ai";
import { pretend, type Scene } from "./made/server";
import { AI, AI_SETTINGS, AI_STATE, FIRST, WHY } from "./words/ai";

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
    expect(filled(english!, format)).toContain("**Buy **[PB-0030](/materials?view=all&open=PB-0030%7CKG)** first**");
  });
  it("in Arabic holds every figure and name together, from left to right", () => {
    expect(filled(arabic!, format)).toContain("ناقص منه \u2066595 KG\u2069");
  });
  it("draws its chart below the words", () => {
    expect(filled(chart!, format)).toBe("[PB-0030](/materials?view=all&open=PB-0030%7CKG) stays below zero from the first month on.");
    expect(drawn(chart!)).toHaveLength(1);
  });
  it.each<[Put, string]>([
    [{ kind: "number", value: -0.004, unit: "KG", of: "" }, "> −0.01 KG"],
    [{ kind: "number", value: 12.5, unit: "%", of: "" }, "12.5%"],
    [{ kind: "month", value: "2027-01-01", unit: "", of: "" }, "January 2027"],
    [{ kind: "date", value: null, unit: "", of: "" }, AI.notKnown],
    [{ kind: "person", label: "Omar" }, "Omar"],
    [{ kind: "sec", label: "A[1]|*b*" }, "[A(1)/b](/orders?view=all&q=A%5B1%5D%7C*b*)"],
    [{ kind: "material", label: "X-1" }, "[X-1](/materials?view=all&q=X-1)"],
  ])("puts in %o", (put, said) => expect(filled({ text: "[[ a1 ]]", places: { a1: put } }, format)).toBe(said));
  it("shows nothing for a symbol that nobody gave", () => expect(filled({ text: "It is [[a9]].", places: {} }, format)).toBe("It is ."));
  it("leads to where its figures stand", () => {
    expect(sourceOf(english!.about[0]!).href).toBe("/orders?view=all&open=P%2FMO%2F26013");
    expect(sourceOf({ table: "late", page: "Reports", shown: "", months: 3, start: "2027-01" }).href).toBe("/reports/late?from=2027-01&months=3");
  });
  it("knows what is open on the page", () => {
    expect(placeOf("/materials", "?open=GL-0100%7CPC")).toEqual({ place: { page: "materials", kind: "material", id: "GL-0100|PC" }, label: "GL-0100" });
    expect(placeOf("/settings", "?open=add")).toEqual({ place: { page: "settings" }, label: null });
  });
});

const panel = () => screen.findByRole("complementary", { name: AI.name });
const say = async (words: string) => userEvent.type(within(await panel()).getByRole("textbox"), `${words}{Enter}`);

describe("the panel", () => {
  it("opens and closes with Ctrl and I, asks about what is open, and shows the answer", async () => {
    serve();
    open("/orders?view=all&open=P/MO/26013");
    await screen.findByRole("button", { name: AI.open });
    await userEvent.keyboard("{Control>}i{/Control}");
    const side = within(await panel());
    expect(side.getByText(FIRST.order![0]!)).toBeTruthy();
    expect(side.queryByText(/can be wrong/i)).toBeNull();
    await say("Why does it wait?");
    expect(await side.findByRole("link", { name: "Norrvik Steel" }, { timeout: 9000 })).toBeTruthy();
    const [sent] = posted("/api/ai/ask");
    expect(sent).toMatchObject({ question: "Why does it wait?", place: { page: "orders", kind: "order", id: "P/MO/26013" } });
    await say("And then?");
    await waitFor(() => expect(posted("/api/ai/ask")[1]).toMatchObject({ talk: aiAnswers.waiting.key }));
    await userEvent.keyboard("{Control>}i{/Control}");
    await waitFor(() => expect(screen.queryByRole("complementary", { name: AI.name })).toBeNull());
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
    expect(await screen.findByText("$0.03 of $80.00")).toBeTruthy();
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
