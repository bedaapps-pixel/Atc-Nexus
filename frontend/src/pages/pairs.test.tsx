/** Written twice? on Data (T087), and what every page says of a need that was taken off (T086). The answers are those of the real server (made/pairs.ts). */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget, showing } from "../api/call";
import type { PairDetail } from "../api/pairs";
import { App } from "../App";
import { pretend, type Scene } from "../made/server";
import { exactly } from "../quantity";
import { DECIDED, DONE, LOOK, PAIRS, PANEL, TAKEN, TOLD, UNDO } from "../words/data";
import { SIDE } from "../words/panel";

let asked: { url: string; body?: Record<string, unknown>; written?: string }[] = [];
/** Its worker needs a second (made/twice.ts), and the frame asks again every one and a half. */
const LATER = { timeout: 5000 };
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined, written: (init?.headers as Record<string, string> | undefined)?.["Nexus-Written"] });
    return answer(url, init);
  }));
};
/** The pair as the server would say it of another plan, or a moment later. */
const pairIs = (more: (p: PairDetail) => Partial<PairDetail>, after = 0) => {
  const server = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const said = await server(url, init);
    if (!/^\/api\/pairs\/\d/.test(url)) return said;
    if (after) await new Promise((r) => setTimeout(r, after));
    const p = (await said.json()) as PairDetail;
    return new Response(JSON.stringify({ ...p, ...more(p) }), { status: said.status });
  });
};
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const FIRST = "/data/twice?open=P/MO/00001%7CP/PCON/00002";
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  showing(1);
  localStorage.clear();
  asked = [];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const posted = (url: string) => asked.filter((a) => a.url === url && a.body);
const rows = async () => [...(await screen.findByRole("table", { name: PAIRS.title })).querySelectorAll("tbody tr")].map((r) => r.textContent!);
const panel = () => screen.findByRole("complementary");
/** The panel once it says this: it stands there before the pair was read. */
const panelSays = async (what: string) => {
  await waitFor(async () => expect((await panel()).textContent).toContain(what));
  return panel();
};
const boxOf = async (code: string) => within(await panel()).findByRole("textbox", { name: new RegExp(`^Take ${code} off`) }) as Promise<HTMLInputElement>;
const proof = async () => within(await panel()).findByRole("textbox", { name: new RegExp(`^${PANEL.proof.slice(0, -1)}`) });
const main = async (name: string) => within(await panel()).findByRole("button", { name });
/** Both quantities as they are offered, each by its own press. */
const putIn = async () => {
  for (const code of ["RM-01", "RM-02"]) await userEvent.click(await within(await panel()).findByRole("button", { name: new RegExp(`^Put in .*: ${code}$`) }));
};
const approve = async (why = "Both are on the sales order") => {
  await putIn();
  await userEvent.type(await proof(), why);
  await userEvent.click(await main(PANEL.button.ready));
};

describe("the list", () => {
  it("stands beside the files, with how many somebody has to look at, those first", async () => {
    serve("twice");
    const router = open("/data");
    const tab = await screen.findByRole("tab", { name: new RegExp(PAIRS.title.slice(0, -1)) });
    await waitFor(() => expect(tab.textContent).toContain("2"));
    await userEvent.click(tab);
    expect(router.state.location.pathname).toBe("/data/twice");
    const all = await rows();
    expect(all.map((r) => r.slice(0, 3))).toEqual(["S-A", "S-B", "S-D"]);
    expect(all[0]).toMatch(/P\/MO\/00001P\/PCON\/0000227 Dec 2026To look at$/);
    expect(all[2]).toContain(DECIDED.none.label);
    expect(screen.getByText(PAIRS.foot)).toBeTruthy();
  });
  it("says that none was found, and shows no empty table", async () => {
    serve();
    open("/data/twice");
    expect(await screen.findByText(PAIRS.none)).toBeTruthy();
    expect(screen.getByText(PAIRS.noneMeans)).toBeTruthy();
    expect(screen.queryByText(PAIRS.foot)).toBeNull();
  });
  it("is searched, and exported as it is shown", async () => {
    serve("twice");
    open("/data/twice");
    await rows();
    await userEvent.type(screen.getByRole("searchbox"), "00004");
    await waitFor(async () => expect((await rows()).length).toBe(1));
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made", revokeObjectURL: () => undefined }));
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(posted("/api/pairs.xlsx").map((a) => a.body)).toEqual([{ revision: 1, text: "00004" }]));
  });
  it("says that it could not be read", async () => {
    serve("failed");
    open("/data/twice");
    expect(await screen.findByText(PAIRS.failed)).toBeTruthy();
  });
  it("has no view and no address before it is released, and none before the first plan", async () => {
    vi.stubEnv("VITE_ON", "orders");
    serve("twice");
    open("/data/twice");
    expect(await screen.findByText(/There is no such page|does not exist|not found|Open the materials/i)).toBeTruthy();
    cleanup();
    open("/data");
    expect(await screen.findByText("The plan in use")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
    cleanup();
    vi.stubEnv("VITE_ON", "all");
    serve("noplan");
    const router = open("/data/twice");
    await waitFor(() => expect(router.state.location.pathname).toBe("/data"));
  });
});

describe("taking off", () => {
  it("fills in nothing by itself, and its button says what is missing and leads there", async () => {
    serve("twice");
    open(FIRST);
    expect([(await boxOf("RM-01")).value, (await boxOf("RM-02")).value]).toEqual(["", ""]);
    expect((await proof() as HTMLInputElement).value).toBe("");
    await userEvent.click(await main(PANEL.button.qty));
    expect(document.activeElement).toBe(await boxOf("RM-01"));
    await userEvent.type(await boxOf("RM-02"), "5");
    await userEvent.click(await main(PANEL.button.proof));
    expect(document.activeElement).toBe(await proof());
    expect(screen.getByText(PANEL.proofMissing)).toBeTruthy();
    expect(posted("/api/pairs/approve")).toEqual([]);
  });
  it("writes a limit to its last digit", () => {
    expect([0.117, 1314.6, 6, 0.0000001].map(exactly)).toEqual(["0.117", "1,314.6", "6", "0.0000001"]);
  });
  it("offers the smaller of the two, takes less, and nothing above it", async () => {
    serve("twice");
    open(FIRST);
    await putIn();
    const box = await boxOf("RM-01");
    expect([box.value, (await boxOf("RM-02")).value]).toEqual(["6", "5"]);
    await userEvent.type(await proof(), "x");
    fireEvent.change(box, { target: { value: "6.01" } });
    expect(await screen.findByText("At most 6 KG")).toBeTruthy();
    expect(box.getAttribute("aria-invalid")).toBe("true");
    await userEvent.click(await main(PANEL.button.qty));
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: "0" } });
    expect(await screen.findByText(PANEL.above)).toBeTruthy();
    fireEvent.change(box, { target: { value: "4" } });
    await main(PANEL.button.ready);
    expect(posted("/api/pairs/look").at(-1)!.body!.off).toEqual([{ keep: 2, reduce: 4, qty: 4 }, { keep: 3, reduce: 5, qty: 5 }]);
    expect(posted("/api/pairs/look").every((a) => a.written === "1")).toBe(true);
  });
  it("does not read a figure that cannot be read as an empty box", async () => {
    serve("twice");
    open(FIRST);
    await putIn();
    await userEvent.type(await proof(), "x");
    const box = await boxOf("RM-01");
    await userEvent.clear(box);
    await userEvent.type(box, "4,5x");
    await userEvent.click(await main(PANEL.button.ready));
    expect(document.activeElement).toBe(box);
    expect(posted("/api/pairs/approve")).toEqual([]);
  });
  it("can take it off the order in place of the reservation", async () => {
    serve("twice");
    open(FIRST);
    await userEvent.click(await within(await panel()).findByRole("radio", { name: "The order P/MO/00001" }));
    await userEvent.type(await proof(), "x");
    await putIn();
    await main(PANEL.button.ready);
    expect(posted("/api/pairs/look").at(-1)!.body!.off).toEqual([{ keep: 4, reduce: 2, qty: 6 }, { keep: 5, reduce: 3, qty: 5 }]);
  });
  it("says what would change before the yes, then that it is worked out, then every page has the new figures", async () => {
    serve("twice");
    open(FIRST);
    await putIn();
    const looked = (await within(await panel()).findByRole("table", { name: LOOK.title })).textContent;
    expect(looked).toMatch(/RM-01.*Needed2014Buy60Last balance−60RM-02/);
    expect((await panel()).textContent).toContain("1 other order becomes ready. No order gets worse.");
    await userEvent.type(await proof(), "Both are on the sales order");
    await userEvent.click(await main(PANEL.button.ready));
    expect(await screen.findByText(DONE.approve)).toBeTruthy();
    expect(posted("/api/pairs/approve")[0]!.body).toEqual({ revision: 1, pair: [2, 4], version: 0, off: [{ keep: 2, reduce: 4, qty: 6 }, { keep: 3, reduce: 5, qty: 5 }], proof: "Both are on the sales order" });
    expect(within(await panel()).getByText(PANEL.due)).toBeTruthy();
    expect(await screen.findByText(TAKEN.due.says)).toBeTruthy();
    expect(within(await panel()).queryByRole("button", { name: PANEL.undo })).toBeNull();
    expect(await screen.findByText(TOLD.again, {}, LATER)).toBeTruthy();
    expect(document.querySelector(".nx-plan")!.textContent).toBe("Files of 1 Dec 2026 Plan 2 · 2 taken off");
    await waitFor(async () => expect((await rows()).find((r) => r.startsWith("S-A"))).toContain(DECIDED.off.label));
    expect((await panel()).textContent).toContain("Both are on the sales order");
  });
  it("is told that the plan could not be worked out again, and that nothing was taken off", async () => {
    serve("twice", "stays");
    open(FIRST);
    await approve();
    expect(await screen.findByText(TOLD.stayed, {}, LATER)).toBeTruthy();
    expect(await within(await panel()).findByText(PANEL.fail)).toBeTruthy();
    expect(document.querySelector(".nx-plan")!.textContent).toBe("1 Dec 2026 Odoo files · plan 1");
    expect((await boxOf("RM-01")).value).toBe("");
  });
  it("is undone after a question, and everything counts in full again", async () => {
    serve("twice");
    open(FIRST);
    await approve();
    await screen.findByText(TOLD.again, {}, LATER);
    await userEvent.click(await main(PANEL.undo));
    expect(await screen.findByText(UNDO.body)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: UNDO.button }));
    expect(await within(await panel()).findByText(PANEL.undone)).toBeTruthy();
    await waitFor(() => expect(document.querySelector(".nx-plan")!.textContent).toBe("1 Dec 2026 Odoo files · plan 3"), LATER);
    expect((await boxOf("RM-01")).value).toBe("");
  });
  it("says two real needs, and lets it be looked at again", async () => {
    serve("twice");
    open(FIRST);
    await userEvent.click(await main(PANEL.twoNeeds));
    expect(await screen.findByText(DONE.both)).toBeTruthy();
    expect((await panel()).textContent).toContain("are two real needs. Both count in full.");
    await waitFor(async () => expect((await rows()).find((r) => r.startsWith("S-A"))).toContain(`${DECIDED.both.label}Ann Planner`));
    await userEvent.click(await main(PANEL.again));
    expect((await boxOf("RM-01")).value).toBe("");
  });
  it("shows what somebody else decided just before, and changes nothing", async () => {
    serve("twice", "another");
    open(FIRST);
    await approve();
    expect(await screen.findByText(/^Somebody decided about this pair after this page read it/)).toBeTruthy();
    expect((await panel()).textContent).toContain("are two real needs. Both count in full.Decided by Omar Planner");
  });
  it("asks to confirm again after new files, and puts in what was approved only by a press", async () => {
    serve("confirm");
    open(FIRST);
    expect((await rows())[0]).toContain(DECIDED.again.label);
    await panelSays("6 KG of RM-01 off P/PCON/00002, 5 KG of RM-02 off P/PCON/00002, by Pat, 3 Dec 2026: “Both are written on the sales order, read by Sam”");
    expect((await boxOf("RM-01")).value).toBe("");
    await userEvent.click(await main(PANEL.putBefore));
    expect([(await boxOf("RM-01")).value, (await boxOf("RM-02")).value]).toEqual(["6", "5"]);
    expect((await proof() as HTMLInputElement).value).toBe(""); // the proof is asked again: these are other files
    await main(PANEL.button.proof);
  });
  it("shows the pairs and what was decided to whoever only reads, and no button", async () => {
    serve("confirm", "reads");
    open(FIRST);
    const there = await panel();
    expect(await within(there).findByText(PANEL.readers)).toBeTruthy();
    expect(there.textContent).toContain("6 KG of RM-01 off P/PCON/00002, 5 KG of RM-02 off P/PCON/00002, by Pat, 3 Dec 2026: “Both are written on the sales order, read by Sam”");
    expect(within(there).queryByRole("button", { name: PANEL.putBefore })).toBeNull();
    expect(within(there).getByRole("table").textContent).toMatch(/RM-01.*106.*RM-02.*55/);
    expect(within(there).queryByRole("textbox")).toBeNull();
    expect(within(there).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([SIDE.previous, SIDE.next, "Close"]);
    expect((await rows()).find((r) => r.startsWith("S-B"))).toContain(DECIDED.both.label);
  });
  it("has nothing to decide where the two have no material in common", async () => {
    serve("twice");
    open("/data/twice?open=P/MO/00006%7CP/PCON/00007");
    pairIs(() => ({}), 80); // the panel is there first, and says that it reads
    expect(within(await panelSays(PANEL.none)).queryByRole("textbox")).toBeNull();
  });
  it("says what was taken off before also where so much cannot be taken off any more, or it lay on other lines", async () => {
    serve("confirm");
    // Of the server: it offers 5 on another line, and 3 were taken off.
    pairIs((p) => ({ before: { ...p.before!, off: [{ ...p.before!.off[0]!, qty: 3 }], put: { side: "reservation", off: [{ keep: 2, reduce: 4, qty: 3 }] } } }));
    open(FIRST);
    await panelSays("3 KG of RM-01 off P/PCON/00002, by Pat");
    await userEvent.click(await main(PANEL.putBefore));
    expect([(await boxOf("RM-01")).value, (await boxOf("RM-02")).value]).toEqual(["3", ""]);
    cleanup();
    forget();
    serve("confirm");
    pairIs((p) => ({ before: { ...p.before!, put: null } }));
    open(FIRST);
    const there = await panelSays(PANEL.beforeLess);
    expect(there.textContent).toContain("6 KG of RM-01 off P/PCON/00002");
    expect(within(there).queryByRole("button", { name: PANEL.putBefore })).toBeNull();
  });
  it("names what still counts in both when only a part was taken off", async () => {
    serve("twice");
    open(FIRST);
    await approve();
    expect((await panelSays(PANEL.once)).textContent).not.toContain("in both.");
    cleanup();
    forget();
    showing(1);
    serve("twice");
    open(FIRST);
    await userEvent.type(await boxOf("RM-01"), "4");
    await userEvent.type(await proof(), "x");
    await userEvent.click(await main(PANEL.button.ready));
    expect((await panelSays(PANEL.inPart)).textContent).toContain("2 KG of RM-01, 5 KG of RM-02 still count in both.");
    expect((await panel()).textContent).not.toContain(PANEL.once);
  });
  it("p18: names the two by their SEC item, each with its number under it and its Start", async () => {
    serve("twice");
    pairIs(() => ({ secs: { order: "TEST-01", reservation: "" } }));
    open(FIRST);
    await panelSays(PANEL.mayBe[1]!);
    const two = [...(await panel()).querySelectorAll(".nx-ends")].slice(0, 2).map((l) => [l.querySelector("strong")!.textContent, l.querySelector("small")!.textContent, l.lastElementChild!.textContent]);
    expect(two).toEqual([["TEST-01", "P/MO/00001", "Starts 9 Dec 2026"], ["P/PCON/00002", "No SEC item", "Starts 7 Dec 2026"]]);
  });
  it("a decided pair says what nobody saw when it was decided, and how to confirm it", async () => {
    serve("twice");
    const before = { off: [{ code: "ST-1", uom: "KG", name: "Steel 1", qty: 2, order: "P/PCON/00002", keep: "P/MO/00001" }], put: null, proof: "Drawing 7", by: "Pat", at: "2026-12-01T08:00:00Z" };
    pairIs(() => ({ decision: "both", work: "", again: true, before }));
    open(FIRST);
    await panelSays(PANEL.wasExcluded);
    expect((await panel()).textContent).toContain("2 KG of ST-1 off P/PCON/00002, by Pat");
    expect(within(await panel()).getByRole("button", { name: PANEL.again })).toBeTruthy();
  });
  it("of many that still count in both names the first three, and the others open the list of all", async () => {
    serve("twice");
    const still = Array.from({ length: 21 }, (_, i) => ({ code: `ST-${i + 1}`, uom: "KG", name: `Steel ${i + 1}`, qty: i + 1 }));
    pairIs(() => ({ decision: "off", work: "", still }));
    open(FIRST);
    await panelSays("1 KG of ST-1, 2 KG of ST-2, 3 KG of ST-3 and 18 more still count in both.");
    const more = within(await panel()).getByRole("button", { name: "18 more" });
    expect((await panel()).textContent).not.toContain("ST-21");
    await userEvent.click(more);
    const list = document.getElementById(more.getAttribute("aria-controls")!)!;
    expect(within(list).getAllByRole("listitem")).toHaveLength(21);
    expect(within(list).getAllByRole("listitem").at(-1)!.textContent).toBe("ST-21 Steel 2121 KG");
    await userEvent.click(more);
    expect(list.isConnected).toBe(false);
  });
  it("takes no proof in which nothing can be seen", async () => {
    serve("twice");
    open(FIRST);
    await putIn();
    fireEvent.change(await proof(), { target: { value: "\u200b\u3164 ." } });
    await userEvent.click(await main(PANEL.button.proof));
    expect(screen.getByText(PANEL.proofMissing)).toBeTruthy();
    fireEvent.change(await proof(), { target: { value: "بريد" } });
    await main(PANEL.button.ready);
  });
});

describe("where a need was taken off, every page says so", () => {
  /** The plan with the two deductions, reached as a person does. */
  const after = async () => {
    serve("twice");
    const router = open(FIRST);
    await approve();
    await screen.findByText(TOLD.again, {}, LATER);
    return router;
  };
  it("in every list, in the panels of the material and of the order, and in Procurement", async () => {
    const router = await after();
    const go = (at: string) => act(() => router.navigate(at));
    await go("/materials?view=all");
    expect((await screen.findAllByText("6 taken off")).length).toBe(1);
    expect(screen.getAllByText("5 taken off").length).toBe(1);
    await go(to.material({ code: "RM-01", uom: "KG" }));
    const material = await panel();
    expect(await within(material).findByRole("heading", { name: "6 KG taken off, written twice" })).toBeTruthy();
    expect(material.textContent).toContain("Off P/PCON/00002, still in P/MO/000016 KGBoth are written on the sales order, read by SamApproved by Pat, 3 Dec 2026");
    await go(to.plan({ code: "RM-02", uom: "KG" }));
    expect(await screen.findByRole("heading", { name: "5 KG taken off, written twice" })).toBeTruthy();
    await go(to.plan());
    expect((await screen.findAllByText("5 taken off")).length).toBe(6);
    await go("/shortages");
    expect((await screen.findAllByText("5 taken off")).length).toBe(1);
    await go("/overview");
    expect((await screen.findAllByText("5 taken off")).length).toBe(1);
    await go("/procurement?view=material");
    expect((await screen.findAllByText("5 taken off")).length).toBe(1);
    await go("/procurement?view=material&open=RM-02%7CKG");
    expect((await panel()).textContent).toContain("5 KG taken off, written twice: it counts once, and is not to be bought twice.");
    await go("/orders?view=all");
    expect((await screen.findAllByText("Written twice with P/MO/00001")).length).toBe(1);
    await go(to.order("P/PCON/00002"));
    const order = await panel();
    await waitFor(() => expect(order.textContent).toContain("Written twice with P/MO/00001. What was taken off here is still asked for there."));
    await userEvent.click(within(order).getByRole("button", { name: "Show all materials" }));
    expect(order.textContent).toContain("6 KG taken off, written twice in P/MO/00001");
  }, 30_000);
  it("and before there is one, no page says a word", async () => {
    serve();
    const router = open("/materials?view=all");
    for (const at of ["/materials?view=all", "/plan", "/orders?view=all", "/shortages", "/overview", "/procurement?view=material"]) {
      await act(() => router.navigate(at));
      await screen.findByText(/plan \d+$/, { selector: ".nx-plan .nx-bit" });
      expect(document.body.textContent).not.toMatch(/taken off|written twice/i);
    }
  });
});
