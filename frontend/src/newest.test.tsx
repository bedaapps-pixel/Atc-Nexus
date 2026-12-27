/** A page that was opened before a release: what the server of the newer version sends never takes it away, and it is loaded again only when nobody is at it and nothing would be lost. */
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNewest } from "./newest";
import { runNow, setRun } from "./run/store";
import { askTests, open, panel, posted, say, serve } from "./test-ask";
import { SHOWS } from "./words/ai";
import { AI } from "./words/ask";
import { TELL } from "./words/faults";
import { PANEL } from "./words/tasks";
import { ACCOUNTS, MAKE, PASSWORD, SAID } from "./words/team";

const LIST = "Open the orders that Norrvik Steel holds and that start within 30 days, and take them as Excel";
/** The made-up server, and what a later version would write in its answers. */
const later = (change: (text: string) => string) => {
  serve();
  const now = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const r = await now(url, init);
    return url.startsWith("/api/ai") && r.ok ? new Response(change(await r.text()), { status: r.status }) : r;
  }));
};
const asks = async () => {
  open("/overview");
  await screen.findByRole("heading", { level: 1 });
  fireEvent.click((await screen.findAllByRole("button", { name: AI.open }))[0]!);
  await say(LIST);
};
const pageStands = () => {
  expect(document.querySelector("#hd-main h1")).toBeTruthy();
  expect(screen.queryByText("This page could not be opened")).toBeNull();
};

describe("an answer of a later version", () => {
  askTests();
  afterEach(() => { cleanup(); setRun(null); vi.restoreAllMocks(); });
  it.each([
    ["something to show that this page has never heard of", (t: string) => t.replaceAll('"what":"run"', '"what":"hologram"')],
    ["a proposal of another kind", (t: string) => t.replaceAll('"what":"run"', '"what":"proposal","act":"dance","says":[]')],
    ["a step that this page cannot do", (t: string) => t.replaceAll('"do":"sort"', '"do":"dance"')],
  ])("%s: its words stand, it says to load Nexus again, and nothing is played", async (_, change) => {
    later(change);
    await asks();
    const beside = within(await panel());
    expect(await beside.findByText(SHOWS.newer, {}, { timeout: 10_000 })).toBeTruthy();
    expect(beside.getByRole("button", { name: SHOWS.load })).toBeTruthy();
    expect(beside.getByText(/^I open the orders that/)).toBeTruthy();
    expect(runNow()).toBeNull();
    expect(posted("/api/faults")).toEqual([]);
    pageStands();
  }, 20_000);
  it("one that cannot be drawn at all breaks alone: the number stands in its place, and the page and the box to ask stay", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined); // React says it too
    later((t) => t.replace(/"about":\[[^\]]*\]/g, '"about":7'));
    await asks();
    const beside = within(await panel());
    expect(await beside.findByText(new RegExp(TELL("E-4")), {}, { timeout: 10_000 })).toBeTruthy();
    expect(beside.getByText(LIST)).toBeTruthy();
    expect(beside.getByRole("textbox")).toBeTruthy();
    expect(posted("/api/faults")).toHaveLength(1);
    pageStands();
  }, 20_000);
});

describe("a page that is left open over a release", () => {
  const load = vi.fn();
  const MINE = "/assets/index-old.js";
  const NEW = "/assets/index-new.js";
  /** As the frame asks each minute. */
  const minute = (newest: string | undefined, { after = 6 * 60_000, held = false } = {}) => {
    const { result } = renderHook(() => useNewest(held, load));
    vi.setSystemTime(Date.now() + after);
    result.current.asked();
    fireEvent.pointerDown(document.body); // whoever comes back presses at once
    result.current.hears(newest);
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    fireEvent.pointerDown(document.body); // the test before went minutes ahead, and touched it there
    load.mockClear();
    sessionStorage.clear();
    document.head.innerHTML = `<script type="module" src="${MINE}"></script>`;
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); document.head.innerHTML = ""; });
  it("is loaded again when nobody has touched it for a while, once for each version", () => {
    minute(NEW);
    expect(load).toHaveBeenCalledTimes(1);
    minute(NEW);
    expect(load).toHaveBeenCalledTimes(1);
    minute("/assets/index-newer.js");
    expect(load).toHaveBeenCalledTimes(2);
  });
  it.each([
    ["it is the newest", MINE, {}],
    ["the server does not say it, such as the version before", undefined, {}],
    ["somebody is at it", NEW, { after: 60_000 }],
    ["files were chosen", NEW, { held: true }],
  ])("stays when %s", (_, newest, how) => {
    minute(newest, how);
    expect(load).not.toHaveBeenCalled();
  });
  it.each([
    ["a question that is written", <textarea key="x" defaultValue="Why does" />],
    ["a form that is begun", <input key="x" defaultValue="Supplied by" />],
    ["rows that are ticked", <main key="x" id="hd-main"><table><tbody><tr><td><input type="checkbox" defaultChecked /></td></tr></tbody></table></main>],
    ["a window over the page", <div key="x" role="dialog" />],
    ["steps on the page", <div key="x" className="nx-macro" />],
    ["a file on its way", <button key="x" aria-busy="true" />],
  ])("stays for %s", (_, what) => {
    render(what);
    minute(NEW);
    expect(load).not.toHaveBeenCalled();
  });
  it("is not kept from it by “What’s new”, which was only left open and comes again", () => {
    render(<div role="dialog" className="hd-dialog"><p className="nx-news">You can</p></div>);
    minute(NEW);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it("but by a form that stands under it", () => {
    render(<><main id="hd-main"><textarea defaultValue="Why does" /></main><div role="dialog" className="hd-dialog"><p className="nx-news">You can</p></div></>);
    minute(NEW);
    expect(load).not.toHaveBeenCalled();
  });
  it("is not kept from it by what is searched for, which stands in the address", async () => {
    render(<input type="search" defaultValue="PB" />);
    minute(NEW);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
  });
});

/** Through the whole frame: the page itself cannot be loaded in a test, so what it writes down just before is looked at. */
describe("what waits in the window alone keeps the page from being loaded again", () => {
  askTests();
  const NEW = "/assets/index-new.js";
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    fireEvent.pointerDown(document.body); // the test before went minutes ahead, and touched it there
    sessionStorage.clear();
    document.head.innerHTML = '<script type="module" src="/assets/index-old.js"></script>';
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); document.head.innerHTML = ""; });
  /** Whoever left it comes back after a release. True: it is loaded again. */
  const comesBack = async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined); // jsdom: “Not implemented: navigation”
    const now = globalThis.fetch;
    let told = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const r = await now(url, init);
      if (!url.startsWith("/api/revision")) return r;
      const answer = Response.json({ ...(await r.json()), site: NEW });
      told++;
      return answer;
    }));
    vi.setSystemTime(Date.now() + 6 * 60_000);
    fireEvent.focus(window);
    await waitFor(() => expect(told).toBeGreaterThan(0));
    await new Promise((done) => setTimeout(done, 50));
    return sessionStorage.getItem("nexus.newest") === NEW;
  };
  const press = async (name: string | RegExp) => fireEvent.click((await screen.findAllByRole("button", { name }))[0]!);

  it("nothing waits: it is loaded again", async () => {
    serve();
    open("/tasks");
    await screen.findByRole("table");
    expect(await comesBack()).toBe(true);
  }, 20_000);
  it("the password of a new account, which is shown once", async () => {
    serve();
    open("/settings/accounts");
    await press(ACCOUNTS.add);
    const side = within(await screen.findByRole("complementary", { name: ACCOUNTS.add }));
    fireEvent.change(side.getByLabelText(SAID.name), { target: { value: "lena" } });
    fireEvent.change(side.getByLabelText(SAID.fullName), { target: { value: "Lena Buyer" } });
    fireEvent.click(side.getByRole("button", { name: MAKE.save }));
    await screen.findByRole("group", { name: PASSWORD.temporary });
    expect(await comesBack()).toBe(false);
  }, 20_000);
  it("a question that did not reach the server", async () => {
    serve();
    const now = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (url === "/api/ai/ask" ? Promise.reject(new TypeError("away")) : now(url, init))));
    await asks();
    await within(await panel()).findByRole("button", { name: "Try again" });
    expect(await comesBack()).toBe(false);
  }, 20_000);
  it("a note of a task that is not the one in sight", async () => {
    serve();
    const router = open("/tasks?view=team&open=1");
    const note = await screen.findByRole("textbox", { name: PANEL.write });
    fireEvent.change(note, { target: { value: "Half a" } });
    await act(() => router.navigate("/tasks?view=team"));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: PANEL.write })).toBeNull());
    expect(await comesBack()).toBe(false);
  }, 20_000);
});
