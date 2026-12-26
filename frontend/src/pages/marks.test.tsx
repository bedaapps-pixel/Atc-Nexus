/** What changed since the plan before, the stars with their page, and the notes of the team (R071 to R073), on every page that has them. What the server answers: backend/tests/test_marks.py. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createFormat } from "hadi-ui";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import type { Following, Marks } from "../api/marks";
import type { Notice } from "../api/notices";
import { App } from "../App";
import { pretend, type Scene } from "../made/server";
import { forgetMarks } from "../Marks";
import { FOLLOWING, MARKS, NOTES, STAR, changeSaid } from "../words/marks";
import { saysOfNotice } from "../words/notices";

const format = createFormat("en-GB", "latn");
let asked: { url: string; body?: Record<string, unknown> }[] = [];
/** In place of the made-up answer, once for each. */
let instead: Record<string, (() => Promise<Response> | Response)[]> = {};
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const other = Object.entries(instead).find(([start, of]) => url.startsWith(start) && of.length)?.[1].shift();
    return other ? other() : answer(url, init);
  }));
  return answer;
};
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  // A long list draws the rows that its height shows, and nothing has a height here.
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(2000);
  forget();
  forgetMarks();
  localStorage.clear();
  [asked, instead] = [[], {}];
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const said = async <T,>(answer: typeof fetch, url: string) => (await (await answer(url)).json()) as T;
const row = async (name: string) => (await screen.findAllByRole("row")).find((r) => r.textContent!.includes(name))!;
const star = async (name: string) => within(await row(name)).findByRole("button", { name: STAR.label(name), hidden: true });
const on = (button: HTMLElement) => button.getAttribute("aria-pressed") === "true";
const sent = (url: string) => asked.filter((a) => a.url === url && a.body).map((a) => a.body!);
const refusal = (message: string) => () => Response.json({ code: "gone", message }, { status: 404 });

describe("what changed", () => {
  it("a row says better, worse or new, with how it stood and how it stands", async () => {
    const marks = await said<Marks>(serve(), "/api/marks?kind=order&revision=7");
    open("/orders?view=all");
    for (const what of ["better", "worse", "new"] as const) {
      const [ref, change] = Object.entries(marks.changed).find(([, c]) => c.what === what)!;
      await waitFor(async () => expect((await row(ref)).querySelector(".nx-became")?.textContent).toContain(`${MARKS.sign[what]}. ${changeSaid("order", change, format)}`));
    }
  });
  it("another day is no sign in a row: the panel says it", async () => {
    const marks = await said<Marks>(serve(), "/api/marks?kind=order&revision=7");
    const [ref, change] = Object.entries(marks.changed).find(([, c]) => c.what === "other")!;
    open(to.order(ref));
    const panel = await screen.findByRole("complementary");
    await waitFor(() => expect(panel.textContent).toContain(changeSaid("order", change, format)));
    expect(panel.textContent).toContain(MARKS.since("13 Dec 2026"));
    expect((await row(ref)).querySelector(".nx-became")).toBeNull();
  });
  it("the foot counts them, and a press shows those alone, whatever view was open", async () => {
    const marks = await said<Marks>(serve(), "/api/marks?kind=order&revision=7");
    const router = open("/orders?view=late&months=12");
    await userEvent.click(await screen.findByRole("button", { name: `${marks.counts.worse} got worse` }));
    expect(new URLSearchParams(router.state.location.search).get("mark")).toBe("worse");
    await waitFor(() => expect(screen.getByRole("tab", { name: /^All/ }).textContent).toBe(`All${marks.counts.worse}`));
  });
  it.each([["/materials?view=all"], ["/plan"], ["/shortages"]])("%s has the same marks and the same filter", async (at) => {
    const marks = await said<Marks>(serve(), "/api/marks?kind=material&revision=7&months=6");
    const worse = Object.entries(marks.changed).filter(([, c]) => c.what === "worse").map(([key]) => key.split("|")[0]!);
    open(at);
    await userEvent.click(await screen.findByRole("button", { name: `${worse.length} got worse` }));
    await waitFor(() => {
      const codes = [...document.querySelectorAll<HTMLElement>("tbody [data-leads]")].map((e) => e.closest("tr")!.querySelector("strong")!.textContent!);
      expect([...new Set(codes)].sort()).toEqual(worse.sort());
    });
  });
  it("weeks have no state of before, so only the stars and the notes stand there", async () => {
    serve();
    open("/materials?view=all&by=week&months=3");
    await waitFor(() => expect(asked.some((a) => a.url.startsWith("/api/marks") && a.url.endsWith("months=0"))).toBe(true));
    await screen.findAllByRole("button", { name: /^Follow /, hidden: true });
    expect(document.querySelector(".nx-became")).toBeNull();
    expect(screen.queryByText(/got worse/)).toBeNull();
  });
  it("says that the plan before is still worked out, and nothing where there is none", async () => {
    serve("between");
    const { unmount } = render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/orders"] })} />);
    expect(await screen.findByText(/still being worked out/)).toBeTruthy();
    unmount();
    forget();
    serve("nobefore");
    open("/orders");
    await screen.findAllByRole("button", { name: /^Follow /, hidden: true });
    expect(screen.queryByText(/Since the files of/)).toBeNull();
  });
  it.each([["/shortages"], ["/orders?months=1&view=ready"], ["/materials?view=short"]])("the foot of %s promises no more than a press shows", async (at) => {
    serve();
    open(at);
    const part = await screen.findByRole("button", { name: /got (worse|better)$/ }).catch(async () => (await screen.findAllByRole("button", { name: /got (worse|better)$/ }))[0]!);
    const many = Number(part.textContent!.split(" ")[0]);
    await userEvent.click(part);
    await waitFor(() => expect(document.querySelectorAll(".nx-list tbody .nx-became").length).toBe(many));
  });
  it("the marks of other months do not stand on these rows", async () => {
    serve();
    instead["/api/marks?kind=material&revision=7&months=12"] = [() => new Promise(() => undefined)];
    const router = open("/materials?view=all");
    await waitFor(() => expect(document.querySelector(".nx-list tbody .nx-became")).toBeTruthy());
    await router.navigate("/materials?view=all&months=12");
    await waitFor(() => expect(document.querySelector(".nx-list tbody .nx-became")).toBeNull());
  });
  it("a filter that nothing can answer takes no row away", async () => {
    serve();
    instead["/api/marks"] = [() => Response.json({ code: "fault", message: "Not now." }, { status: 500 })];
    open("/orders?view=all&mark=worse");
    expect(await screen.findByText(/Not now\./)).toBeTruthy();
    expect(await row("P/MO/26001")).toBeTruthy();
    expect(screen.queryByText("No order fits")).toBeNull();
  });
  it("the list stays when the marks cannot be read, and says why", async () => {
    instead = { "/api/marks": [refusal("Nexus could not do that.")] };
    serve();
    open("/orders");
    expect(await screen.findByText(MARKS.failed("Nexus could not do that."))).toBeTruthy();
    expect(await row("P/MO/26001")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Follow /, hidden: true })).toBeNull();
  });
});

describe("the star", () => {
  const FREE = "P/MO/26043"; // nobody follows it
  it("is on at once, in the row and in the panel, and opens nothing", async () => {
    serve();
    const router = open("/orders");
    await userEvent.click(await star(FREE));
    expect(on(await star(FREE))).toBe(true);
    expect(sent("/api/follow")).toEqual([{ kind: "order", keys: [FREE], on: true }]);
    expect(router.state.location.search).toBe("");
    await router.navigate(to.order(FREE));
    const inPanel = await within(await screen.findByRole("complementary")).findByRole("button", { name: `Following ${FREE}` });
    expect(on(inPanel)).toBe(true);
    await userEvent.click(inPanel);
    expect(on(await star(FREE))).toBe(false);
  });
  it("goes back when the server refuses, and says why", async () => {
    instead = { "/api/follow": [refusal("The plan in use does not have this, so nothing was written.")] };
    serve();
    open("/orders");
    await userEvent.click(await star(FREE));
    expect(await screen.findByText(/does not have this, so nothing was written/)).toBeTruthy();
    expect(on(await star(FREE))).toBe(false);
  });
  it("pressed twice in a row ends as the last press said, also when the first answer comes late", async () => {
    let answerIt = () => {};
    instead = { "/api/follow": [() => new Promise((r) => { answerIt = () => r(Response.json({ follows: [FREE] })); })] };
    serve();
    open("/orders");
    await userEvent.click(await star(FREE));
    await userEvent.click(await star(FREE));
    answerIt();
    await waitFor(() => expect(sent("/api/follow").map((b) => b.on)).toEqual([true, false])); // the second waits for the first
    await waitFor(async () => expect(on(await star(FREE))).toBe(false));
  });
  it("stays on when an answer from before it was written comes in between", async () => {
    const answer = serve();
    const old = await said<Marks>(answer, "/api/marks?kind=material&revision=7&months=6");
    const { rows } = await said<{ rows: { code: string; uom: string }[] }>(answer, "/api/materials?revision=7&months=6");
    const { code, uom } = rows.find((r) => !old.follows.includes(`${r.code}|${r.uom}`))!;
    const key = `${code}|${uom}`;
    let written = () => undefined as void;
    instead["/api/follow"] = [() => new Promise((ok) => { written = () => ok(Response.json({ follows: [key, ...old.follows] })); })];
    instead["/api/marks?kind=material&revision=7&months=12"] = [() => Response.json(old)];
    const router = open("/materials?view=all");
    await userEvent.click(await star(code));
    await router.navigate("/materials?view=all&months=12");
    await waitFor(() => expect(asked.some((a) => a.url.includes("months=12") && a.url.startsWith("/api/marks"))).toBe(true));
    written();
    await waitFor(async () => expect(on(await star(code))).toBe(true));
  });
  it("stands on all the ticked rows with one press, and comes off all of them with the next", async () => {
    const answer = serve();
    const { follows } = await said<Marks>(answer, "/api/marks?kind=order&revision=7");
    const { rows } = await said<{ rows: { ref: string }[] }>(answer, "/api/orders?revision=7&months=6");
    const refs = [follows.find((ref) => rows.some((r) => r.ref === ref))!, rows.find((r) => !follows.includes(r.ref))!.ref];
    open("/orders?view=all");
    for (const ref of refs) await userEvent.click(within(await row(ref)).getByRole("checkbox"));
    await userEvent.click(await screen.findByRole("button", { name: "Follow" }));
    for (const ref of refs) expect(on(await star(ref))).toBe(true);
    await userEvent.click(await screen.findByRole("button", { name: STAR.stop }));
    for (const ref of refs) expect(on(await star(ref))).toBe(false);
    await waitFor(() => expect(sent("/api/follow").map((b) => [[...(b.keys as string[])].sort(), b.on])).toEqual([[refs.toSorted(), true], [refs.toSorted(), false]]));
  });
  it.each(["/materials?view=all", "/shortages"])("of the ticked materials goes by code and unit, on %s", async (at) => {
    const { follows } = await said<Marks>(serve(), "/api/marks?kind=material&revision=7&months=6");
    open(at);
    const free = (await waitFor(() => {
      const found = screen.getAllByRole("button", { name: /^Follow ./, hidden: true }).filter((b) => !on(b));
      expect(found.length).toBeGreaterThan(1);
      return found;
    })).slice(0, 2).map((b) => b.getAttribute("aria-label")!.slice("Follow ".length));
    for (const code of free) await userEvent.click(within(await row(code)).getByRole("checkbox"));
    await userEvent.click(await screen.findByRole("button", { name: "Follow" }));
    for (const code of free) expect(on(await star(code))).toBe(true);
    await waitFor(() => expect(sent("/api/follow")).toEqual([{ kind: "material", keys: expect.arrayContaining(free.map((code) => expect.stringMatching(new RegExp(`^${code}\\|\\w+$`)))), on: true }]));
    expect(follows).not.toContain((sent("/api/follow")[0]!.keys as string[])[0]);
  });
  it("that still waits when its person signs out is not sent for the next one, and a refusal changes nothing there", async () => {
    const { follows } = await said<Marks>(serve(), "/api/marks?kind=order&revision=7");
    let refuse!: (r: Response) => void;
    instead["/api/follow"] = [() => new Promise((r) => (refuse = r))];
    open("/orders?view=all");
    for (const ref of follows.slice(0, 2)) await userEvent.click(await star(ref));
    await waitFor(() => expect(sent("/api/follow")).toHaveLength(1));
    cleanup();
    refuse(refusal("Not now.")());
    await new Promise((r) => setTimeout(r, 50));
    expect(sent("/api/follow")).toHaveLength(1);
  });
  it("whoever only reads has stars of their own", async () => {
    serve("reads");
    open("/orders");
    await userEvent.click(await star(FREE));
    expect(on(await star(FREE))).toBe(true);
  });
});

describe("the notes", () => {
  const NONE = "P/MO/26043";
  const panel = () => screen.findByRole("complementary");
  const write = async (words: string) => {
    await userEvent.type(await within(await panel()).findByRole("textbox", { name: NOTES.add }), words);
    await userEvent.click(within(await panel()).getByRole("button", { name: /^Add/ }));
  };
  it("one is written for the team, and the row beside it says so", async () => {
    serve();
    open(to.order(NONE));
    await write("Call them on Sunday");
    expect(await within(await panel()).findByText("Call them on Sunday")).toBeTruthy();
    expect(await within(await panel()).findByRole("heading", { name: NOTES.open(1) })).toBeTruthy();
    expect((await row(NONE)).querySelector(".nx-noted")!.textContent).toContain("Call them on Sunday");
  });
  it("without an answer the words stay, and the next press is the same one", async () => {
    instead = { "/api/remarks": [] };
    serve();
    open(to.order(NONE));
    await within(await panel()).findByRole("textbox", { name: NOTES.add });
    instead["/api/remarks"]!.push(() => Response.json({ code: "fault", message: "Nexus could not do that. Try again." }, { status: 500 }));
    await write("Ask again");
    expect(await within(await panel()).findByText("Nexus could not do that. Try again.")).toBeTruthy();
    expect((await within(await panel()).findByRole<HTMLTextAreaElement>("textbox", { name: NOTES.add })).value).toBe("Ask again");
    await userEvent.click(within(await panel()).getByRole("button", { name: /^Add/ }));
    await waitFor(() => expect(sent("/api/remarks")).toHaveLength(2));
    const [first, second] = sent("/api/remarks");
    expect(second!.key).toBe(first!.key);
  });
  it("one is taken back only after a question", async () => {
    serve();
    open(to.order("P/MO/26001"));
    const trash = async () => (await within(await panel()).findAllByRole("button", { name: "Delete" }))[0]!;
    await userEvent.click(await trash());
    const ask = await screen.findByRole("alertdialog");
    expect(asked.some((a) => a.url.endsWith("/back"))).toBe(false);
    await userEvent.click(within(ask).getByRole("button", { name: NOTES.back.confirm }));
    expect(await within(await panel()).findByRole("heading", { name: NOTES.open(1) })).toBeTruthy();
  });
  it("whoever may not write reasons reads them, and has nothing to press", async () => {
    serve("reads");
    open(to.order("P/MO/26001"));
    expect(await within(await panel()).findByRole("heading", { name: NOTES.open(2) })).toBeTruthy();
    expect(within(await panel()).queryByRole("textbox", { name: NOTES.add })).toBeNull();
    expect(within(await panel()).queryByRole("button", { name: "Delete" })).toBeNull();
  });
  it.each([["/materials?view=all&open=OM-0001|L"], ["/plan?open=OM-0001|L"], ["/procurement?view=material&open=OM-0001|L"]])("a material has its notes at %s", async (at) => {
    serve();
    open(at);
    expect(await screen.findByText("Called the supplier. They answer on Sunday.")).toBeTruthy();
    expect((await screen.findAllByRole("button", { name: /^Follow(ing)? OM-0001$/ })).length).toBeGreaterThan(0); // in the panel, and in its row where there is one
  });
});

describe("the page of what I follow", () => {
  it("has each with its state, what became of it and the last note, also one that the plan does not have", async () => {
    const plant = serve();
    const all = await said<Following>(plant, "/api/following?revision=7");
    const { notes } = await said<Marks>(plant, "/api/marks?kind=order&revision=7");
    open("/following");
    for (const { key, change } of all.orders) {
      const text = (await row(key)).textContent!;
      if (change) expect(text).toContain(changeSaid("order", change, format).split(". ")[0]!.replace(/\.$/, ""));
      if (notes[key]) await waitFor(async () => expect((await row(key)).textContent).toContain(notes[key]!.words));
    }
    expect((await row("P/MO/00990")).textContent).toContain(FOLLOWING.gone);
    expect(screen.getByRole("tab", { name: /^Orders/ }).textContent).toBe(`Orders${all.orders.length}`);
  });
  it("what left the plan keeps its notes to read, and its star comes off in the panel too", async () => {
    serve();
    instead["/api/remarks"] = [() => Response.json({ notes: [{ id: 9, by: { id: 2, fullName: "Omar Planner", photo: null }, at: "2026-12-20T09:20:00Z", words: "It was cancelled.", mayTakeBack: false }], last: { count: 1, words: "It was cancelled.", by: "Omar Planner", at: "2026-12-20T09:20:00Z" }, there: false })];
    open("/orders?view=all&open=P/MO/00990");
    expect(await screen.findByText("It was cancelled.")).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Following P/MO/00990" }));
    // The server would refuse both, so neither is offered.
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Follow(ing)? P\/MO\/00990$/ })).toBeNull());
    expect(screen.queryByRole("textbox", { name: NOTES.add })).toBeNull();
  });
  it("a material that is only on its way has its star and its notes, though no list here has it", async () => {
    serve();
    instead["/api/remarks"] = [() => Response.json({ notes: [], last: null, there: true })];
    open("/materials?view=all&open=RM-09|KG");
    expect(await screen.findByText("No open order asks for RM-09, and it is only on its way.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Follow RM-09" })).toBeTruthy();
    expect(await screen.findByRole("textbox", { name: NOTES.add })).toBeTruthy();
  });
  it("a star that is taken off leaves its row until the page is opened again, so that it can be put back", async () => {
    serve();
    open("/following");
    await userEvent.click(await star("P/MO/00990"));
    await waitFor(() => expect(screen.getByRole("tab", { name: /^Orders/ }).textContent).toBe("Orders3"));
    expect(on(await star("P/MO/00990"))).toBe(false);
  });
  it("opens the order or the material where it stands", async () => {
    serve();
    const router = open("/following?view=materials");
    await userEvent.click(await screen.findByRole("button", { name: /CP-1206/ , expanded: undefined }).then(async () => within(await row("CP-1206")).getAllByRole("button")[0]!));
    await waitFor(() => expect(router.state.location.pathname + decodeURIComponent(router.state.location.search)).toBe("/materials?view=all&open=CP-1206|KG"));
  });
  it("the Excel file has those that the plan has", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:", revokeObjectURL: () => {} }));
    const all = await said<Following>(serve(), "/api/following?revision=7");
    open("/following");
    await row("P/MO/00990");
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(sent("/api/orders.xlsx")).toHaveLength(1));
    expect(sent("/api/orders.xlsx")[0]).toMatchObject({ rows: all.orders.flatMap((o) => o.row?.n ?? []), months: 12, view: "all" });
  });
  it("says how one begins, where nothing is followed", async () => {
    serve("nobefore");
    open("/following");
    expect(await screen.findByText(FOLLOWING.none.orders)).toBeTruthy();
    expect(screen.getByRole("button", { name: FOLLOWING.open.orders })).toBeTruthy();
  });
});

it("a notice says how each thing stood and how it stands, and leads to the page", () => {
  const of = (followed: object[], others = 0) => saysOfNotice({ id: 1, kind: "followed", at: "2026-12-21T07:00:00Z", read: false, by: { id: 2, fullName: "Omar Planner", photo: null }, task: null, of: { did: "published", cutoff: "2026-12-20", followed, others, things: [], tasks: 0, more: 0 } } as unknown as Notice, format);
  expect(of([{ kind: "order", label: "P/MO/1", before: "ready", now: "late" }, { kind: "material", label: "RM-1", before: "enough", now: "short" }, { kind: "order", label: "P/MO/2", before: "late", now: "" }], 2)).toEqual({
    title: "New files: what you follow changed",
    body: "P/MO/1 was “Ready Now”, now “Late Material”; RM-1 was “Enough”, now “Runs short”; P/MO/2 is not in this plan any more; 2 more. Files of 20 Dec 2026, by Omar Planner.",
    href: "/following",
  });
  expect(of([{ kind: "material", label: "RM-1", before: "", now: "idle" }])).toMatchObject({ body: expect.stringContaining("RM-1 is new, “No open order asks for it”."), href: "/following?view=materials" });
  expect(of([{ kind: "order", label: "P/MO/1", before: "late", now: "late", start: ["2026-12-28", "2027-01-04"] }]).body).toContain("P/MO/1 starts on 4 Jan 2027, not 28 Dec 2026.");
  expect(of([]).body).toBe("");
});

it("while it is not switched on there is no mark, no page, and nothing is asked", async () => {
  vi.stubEnv("VITE_ON", "orders");
  serve();
  const router = open("/following");
  await waitFor(() => expect(router.state.location.pathname).toBe("/materials"));
  await router.navigate("/orders");
  await row("P/MO/26001");
  expect(screen.queryByRole("columnheader", { name: /Marks/ })).toBeNull();
  expect(asked.filter((a) => /marks|follow|remarks/.test(a.url))).toEqual([]);
});
