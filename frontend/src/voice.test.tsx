import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { pretend, type Scene } from "./made/server";
import { recognition, spoken, voiceFor, wordsOf, type Recognition } from "./voice";
import { AI } from "./words/ask";
import { NOT_HEARD, VOICE, VOICE_SETTINGS } from "./words/voice";

const said = (isFinal: boolean, transcript: string) => ({ isFinal, 0: { transcript } });
let heard: Made[] = [];
class Made implements Recognition {
  lang = "";
  continuous = false;
  interimResults = false;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onspeechstart: Recognition["onspeechstart"] = null;
  onspeechend: Recognition["onspeechend"] = null;
  onend: Recognition["onend"] = null;
  aborted = false;
  constructor() { heard.push(this); }
  start() {}
  stop() { this.onend?.(); }
  abort() { this.aborted = true; this.onend?.(); }
}
const browser = (vendor: string, ...brands: string[]) => {
  vi.stubGlobal("webkitSpeechRecognition", Made);
  vi.spyOn(navigator, "vendor", "get").mockReturnValue(vendor);
  Object.defineProperty(navigator, "userAgentData", { configurable: true, value: brands.length ? { brands: brands.map((brand) => ({ brand })) } : undefined });
};
const voice = (lang: string, localService = true) => ({ lang, localService, name: lang, default: false, voiceURI: lang }) as SpeechSynthesisVoice;
const speech = Object.assign(new EventTarget(), { getVoices: () => [voice("en-GB"), voice("en-US")], speak: vi.fn(), cancel: vi.fn() });

const open = async (...scenes: Scene[]) => {
  vi.stubGlobal("fetch", pretend(...scenes));
  render(<MemoryRouter initialEntries={["/overview"]}><App /></MemoryRouter>);
  await userEvent.click(await screen.findByRole("button", { name: AI.open }));
  return within(await screen.findByRole("complementary", { name: AI.name }));
};
const last = () => heard.at(-1)!;

beforeEach(() => {
  heard = [];
  speech.speak.mockClear();
  speech.cancel.mockClear();
  vi.stubGlobal("speechSynthesis", speech);
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
  browser("Google Inc.", "Not A(Brand", "Chromium", "Google Chrome");
});
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("where the sound may go", () => {
  it.each([
    ["Chrome", "Google Inc.", ["Chromium", "Google Chrome"], true],
    ["Safari", "Apple Computer, Inc.", [], true],
    ["Edge", "Google Inc.", ["Chromium", "Microsoft Edge"], false],
    ["another one built like Chrome", "Google Inc.", ["Chromium"], false],
    ["one that does not say what it is", "Google Inc.", [], false],
  ])("%s", (_, vendor, brands, may) => {
    browser(vendor, ...brands);
    expect(!!recognition()).toBe(may);
  });
  it("nowhere from a browser that cannot listen", () => {
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    expect(recognition()).toBeNull();
  });
});

describe("the words", () => {
  it("come in pieces, the last of them not sure yet", () => expect(wordsOf([said(true, "Which orders "), said(true, " wait"), said(false, "for cop")])).toEqual({ sure: "Which orders wait", maybe: "for cop" }));
  it("are not doubled where each piece repeats the one before", () => expect(wordsOf([said(true, "which"), said(true, "which orders"), said(true, "which orders wait")])).toEqual({ sure: "which orders wait", maybe: "" }));
  it("keep a word that only begins like the last", () => expect(wordsOf([said(true, "order"), said(true, "ordered last")]).sure).toBe("order ordered last"));
  it("are read aloud without the signs of the text", () => expect(spoken("**Call** [\u2066Norrvik Steel\u2069](/procurement?open=x)\n\n- 12 orders\n- the rest")).toEqual(["Call Norrvik Steel", "12 orders", "the rest"]));
  it("are read by a voice of the device alone, in their language", () => {
    expect(voiceFor("أوامر", [voice("en-US"), voice("ar-SA"), voice("ar-EG")])?.lang).toBe("ar-EG");
    expect(voiceFor("أوامر", [voice("en-US"), voice("ar-EG", false)])).toBeNull();
    expect(voiceFor("Orders", [voice("en-US", false), voice("en-GB")])?.lang).toBe("en-GB");
  });
});

describe("the microphone", () => {
  it("is not there until a Super Admin opens it", async () => {
    const side = await open();
    await side.findByRole("textbox");
    expect(side.queryByRole("button", { name: VOICE.speak })).toBeNull();
  });
  it("puts what was said behind what stands in the box, and sends nothing", async () => {
    const side = await open("voice");
    await userEvent.type(side.getByRole("textbox"), "Today:");
    await userEvent.click(await side.findByRole("button", { name: VOICE.speak }));
    expect(last()).toMatchObject({ lang: "ar-EG", continuous: true, interimResults: true });
    act(() => last().onresult?.({ results: [said(true, "which orders wait"), said(false, "for copper")] }));
    expect(side.getByRole("dialog", { name: VOICE.listening }).textContent).toContain("which orders wait for copper");
    await userEvent.click(side.getByRole("button", { name: VOICE.finish }));
    expect(side.getByRole<HTMLTextAreaElement>("textbox").value).toBe("Today: which orders wait for copper");
    expect(side.getByText(VOICE.check)).toBeTruthy();
    expect(side.queryByRole("dialog")).toBeNull();
    expect(side.queryByRole("button", { name: "Stop" })).toBeNull();
    await userEvent.clear(side.getByRole("textbox"));
    await waitFor(() => expect(side.queryByText(VOICE.check)).toBeNull());
  });
  it("throws away what was said with Escape, and the panel stays", async () => {
    const side = await open("voice");
    await userEvent.click(await side.findByRole("button", { name: VOICE.speak }));
    act(() => last().onresult?.({ results: [said(true, "nonsense")] }));
    await userEvent.keyboard("{Escape}");
    expect(last().aborted).toBe(true);
    expect(side.getByRole<HTMLTextAreaElement>("textbox").value).toBe("");
    expect(side.queryByRole("dialog")).toBeNull();
  });
  it("listens in the other language, and remembers it", async () => {
    const side = await open("voice");
    await userEvent.click(await side.findByRole("button", { name: VOICE.speak }));
    await userEvent.click(within(side.getByRole("dialog")).getByText("English"));
    expect(heard).toHaveLength(2);
    expect(heard[0]!.aborted).toBe(true);
    expect(last().lang).toBe("en-US");
    await userEvent.click(side.getByRole("button", { name: VOICE.away }));
    await userEvent.click(side.getByRole("button", { name: VOICE.speak }));
    expect(last().lang).toBe("en-US");
  });
  it("keeps what was said before the language was changed", async () => {
    const side = await open("voice");
    await userEvent.click(await side.findByRole("button", { name: VOICE.speak }));
    act(() => last().onresult?.({ results: [said(true, "الأوامر"), said(false, "المتأخرة")] }));
    await userEvent.click(within(side.getByRole("dialog")).getByText("English"));
    expect(side.getByRole("dialog").textContent).toContain("الأوامر المتأخرة");
    act(() => last().onresult?.({ results: [said(true, "of Norrvik Steel")] }));
    await userEvent.click(side.getByRole("button", { name: VOICE.finish }));
    expect(side.getByRole<HTMLTextAreaElement>("textbox").value).toBe("الأوامر المتأخرة of Norrvik Steel");
    // The next question begins with nothing of it.
    await userEvent.click(side.getByRole("button", { name: VOICE.speak }));
    expect(side.getByRole("dialog").textContent).toContain(VOICE.begin);
  });
  it("says why nothing was heard", async () => {
    const side = await open("voice");
    await userEvent.click(await side.findByRole("button", { name: VOICE.speak }));
    act(() => { last().onerror?.({ error: "not-allowed" }); last().onend?.(); });
    expect(side.getByText(NOT_HEARD.allowed)).toBeTruthy();
    await userEvent.click(side.getByRole("button", { name: VOICE.speak }));
    act(() => last().onend?.());
    expect(side.getByText(NOT_HEARD.nothing)).toBeTruthy();
  });
  it("is closed with the panel and behind another window", async () => {
    const side = await open("voice");
    await userEvent.click(await side.findByRole("button", { name: VOICE.speak }));
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(last().aborted).toBe(true);
    await userEvent.click(side.getByRole("button", { name: VOICE.speak }));
    await userEvent.keyboard("{Control>}i{/Control}");
    await waitFor(() => expect(last().aborted).toBe(true));
  });
});

it("reads an answer aloud, and stops", async () => {
  const side = await open("voice");
  await userEvent.type(side.getByRole("textbox"), "Why does it wait?{Enter}");
  await userEvent.click(await side.findByRole("button", { name: VOICE.read }, { timeout: 9000 }));
  expect(speech.speak).toHaveBeenCalled();
  expect(speech.speak.mock.calls.map(([x]) => (x as { text: string }).text).join(" ")).not.toMatch(/\[|\*|\(\//);
  await userEvent.click(side.getByRole("button", { name: VOICE.quiet }));
  expect(side.getByRole("button", { name: VOICE.read })).toBeTruthy();
});

it("is opened in the settings, where it says whose service hears it", async () => {
  vi.stubGlobal("fetch", pretend());
  render(<MemoryRouter initialEntries={["/settings/assistant"]}><App /></MemoryRouter>);
  const one = await screen.findByRole("switch", { name: VOICE_SETTINGS.on }, { timeout: 5000 });
  expect(screen.getByText(VOICE_SETTINGS.where).textContent).toMatch(/Google.*Apple/);
  expect(one.getAttribute("aria-checked") ?? String((one as HTMLInputElement).checked)).toBe("false");
  await userEvent.click(one);
  expect(await screen.findByText(VOICE_SETTINGS.opened)).toBeTruthy();
});
