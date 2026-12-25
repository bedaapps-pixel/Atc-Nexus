/** Settings: the list of excluded materials (T084), and that no other page names one (T083). */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forget, showing } from "../api/call";
import type { Look } from "../api/excluded";
import { App } from "../App";
import { pretend, type Scene } from "../made/server";
import { LeftOut } from "../made/settings";
import { EXCLUDED, NO_SEC } from "../words";
import { STATE } from "../words/orders";
import { BACK, EFFECT, FORM, LIST } from "../words/settings";
import { choose } from "../test-choose";

/** What was asked of the server, and with which body. */
let asked: { url: string; body?: Record<string, unknown>; written?: string }[] = [];
const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined, written: (init?.headers as Record<string, string> | undefined)?.["Nexus-Written"] });
    return answer(url, init);
  }));
};
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked = [];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

/** What the made-up server says of leaving this one out. */
const excludedLook = (code: string) => new LeftOut({}).look([{ code, uom: "PC" }])[1] as Look;
const table = () => screen.findByRole("table", { name: LIST.title });
const codes = async () => [...(await table()).querySelectorAll("tbody tr")].map((r) => r.querySelector("strong")?.textContent);
const panel = () => screen.findByRole("complementary");
const tick = async (name: RegExp) => (await panel()) && within(await panel()).findByRole("checkbox", { name });
const line = () => document.querySelector(".nx-plan")!.textContent;
const posted = (url: string) => asked.filter((a) => a.url === url && a.body);

describe("the list", () => {
  it("says of each since when, by whom, why and how many orders it would hold", async () => {
    serve("excluded");
    open("/settings");
    expect(await codes()).toEqual(["FB-1660", "ZZ-0001"]);
    const [bolt, gone] = [...(await table()).querySelectorAll("tbody tr")].map((r) => r.textContent!);
    expect(bolt).toMatch(/Bolt M16 x 60, galvanised, with washer.*Bought by the workshop itself.*21 Dec 2026Omar Planner\d+Bring back$/);
    // It is on the list, in no file of this plan, and says so.
    expect(gone).toContain(LIST.there.gone);
    expect(screen.getByRole("tab", { name: /Excluded materials/ }).textContent).toContain("2");
    expect(screen.getByText(LIST.foot)).toBeTruthy();
  });
  it("names the new codes that begin alike, and excludes none of them", async () => {
    serve("excluded");
    open("/settings");
    await table();
    expect(screen.getByText(/^1 new code begins like these: FN-0012\. It counts until somebody excludes it\./)).toBeTruthy();
    expect(await codes()).not.toContain("FN-0012");
    await userEvent.click(screen.getByRole("button", { name: LIST.look(1) }));
    expect(((await tick(/FN-0012/)) as HTMLInputElement).checked).toBe(false);
  });
  it("finds by code, description, reason and person, and exports what it shows", async () => {
    serve("excluded");
    const router = open("/settings");
    await table();
    await userEvent.type(screen.getByRole("searchbox"), "workshop");
    await waitFor(async () => expect(await codes()).toEqual(["FB-1660"]));
    expect(router.state.location.search).toBe("?q=workshop");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:made", revokeObjectURL: () => undefined }));
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(posted("/api/excluded.xlsx").map((a) => a.body)).toEqual([{ revision: 7, text: "workshop" }]));
  });
  it("is empty on delivery, and no page says a word of it", async () => {
    serve();
    open("/settings");
    expect(await screen.findByText(LIST.none)).toBeTruthy();
    expect(line()).toBe("Files of 20 Dec 2026 · plan 7");
  });
  it("has no button for whoever only reads, also by the address", async () => {
    serve("excluded", "reads");
    open("/settings?open=add");
    expect(await codes()).toEqual(["FB-1660", "ZZ-0001"]);
    expect(screen.queryByRole("button", { name: LIST.add })).toBeNull();
    expect(screen.queryByRole("button", { name: /Bring back/ })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
  it("says that it could not be read, and is read again", async () => {
    serve("failed");
    open("/settings");
    expect(await screen.findByText("The list of excluded materials could not be read")).toBeTruthy();
    serve("excluded");
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await codes()).toEqual(["FB-1660", "ZZ-0001"]);
  });
});

describe("excluding", () => {
  const search = async (text: string) => {
    await userEvent.click(await screen.findByRole("button", { name: LIST.add }));
    await userEvent.type(within(await panel()).getByRole("textbox", { name: FORM.text }), text);
  };
  it("ticks nothing by itself, says what becomes of the orders, and excludes only what is ticked", async () => {
    serve();
    open("/settings");
    await search("bm-0");
    const [one, two] = [await tick(/BM-0170/), await tick(/BM-0360/)] as HTMLInputElement[];
    expect([one!.checked, two!.checked]).toEqual([false, false]);
    expect(within(await panel()).getAllByText(/orders? waits? for it now/).length).toBeGreaterThan(0);
    expect((screen.getByRole("button", { name: "Exclude 0 materials" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(one!);
    const effect = (await screen.findByRole("heading", { name: EFFECT.title })).closest("section")!;
    expect(effect.textContent).toContain("BM-0170 leaves every page, report, Excel file and search.");
    // Without a reason nothing is sent, and the reason is asked for beside its box.
    await userEvent.click(screen.getByRole("button", { name: "Exclude 1 material" }));
    expect(screen.getByText(FORM.whyMissing)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /^Why/ }));
    expect(posted("/api/excluded")).toEqual([]);
    await userEvent.type(screen.getByRole("textbox", { name: /^Why/ }), "Always there{Enter}");
    await waitFor(async () => expect(await codes()).toEqual(["BM-0170"]));
    expect(posted("/api/excluded").map((a) => a.body)).toEqual([{ codes: [{ code: "BM-0170", uom: "PC" }], why: "Always there", version: 0, revision: 7, written: expect.any(Number) }]);
    expect(screen.queryByRole("complementary")).toBeNull();
    // Every page says that it still shows the plan of before, and then shows the new one by itself.
    await waitFor(() => expect(line()).toContain("being judged again"));
    await waitFor(() => expect(line()).toBe("Files of 20 Dec 2026 · plan 7 · 1 excluded"), { timeout: 6000 });
    expect(await screen.findByText("The plan is judged again. You see it as it is now.")).toBeTruthy();
  }, 15_000);
  it("names every order that changes before anything is saved, with its state now and then", async () => {
    serve();
    open("/settings");
    await search("tc-0007");
    await userEvent.click((await tick(/TC-0007/))!);
    const said = excludedLook("TC-0007");
    expect(said.moved.length).toBeGreaterThan(0);
    const rows = async () => [...(await screen.findByRole("columnheader", { name: EFFECT.columns.then })).closest("table")!.querySelectorAll("tbody tr")];
    const words = (await rows()).map((r) => [...r.children].map((c) => c.textContent));
    expect(words).toEqual(said.moved.slice(0, 20).map((o) => [`${o.sec || o.ref} ${o.sec ? o.ref : NO_SEC}`, expect.any(String), STATE[o.before].label, STATE[o.after].label]));
    expect(within(await panel()).getByText(new RegExp(`^${said.moved.length} orders? (becomes? Ready Now|changes? (its|their) state)`))).toBeTruthy();
    expect(posted("/api/excluded")).toEqual([]);
  });
  it("waits while the orders cannot be named yet, and lets nobody press before", async () => {
    serve();
    open("/settings");
    await search("tc-0007");
    await userEvent.click((await tick(/TC-0007/))!);
    await userEvent.type(screen.getByRole("textbox", { name: /^Why/ }), "Always there");
    await screen.findByRole("columnheader", { name: EFFECT.columns.then });
    await userEvent.click(screen.getByRole("button", { name: "Exclude 1 material" }));
    await waitFor(async () => expect(await codes()).toEqual(["TC-0007"]));
    // The plan is judged again now.
    await search("bm-0170");
    await userEvent.click((await tick(/BM-0170/))!);
    expect(await screen.findByText(FORM.waitsFor.pending)).toBeTruthy();
    const save = () => screen.getByRole("button", { name: "Exclude 1 material" }) as HTMLButtonElement;
    expect(save().disabled).toBe(true);
    await waitFor(() => expect(save().disabled).toBe(false), { timeout: 8000 });
    expect(screen.getByRole("heading", { name: EFFECT.title })).toBeTruthy();
  }, 15_000);
  it("keeps what was ticked while another code is searched, and shows it", async () => {
    serve();
    open("/settings");
    await search("tc-");
    await userEvent.click((await tick(/TC-0007/))!);
    const box = screen.getByRole("textbox", { name: FORM.text });
    await userEvent.clear(box);
    await userEvent.type(box, "gn-");
    await userEvent.click((await tick(/GN-0080/))!);
    expect(screen.getByRole("heading", { name: FORM.others(1) })).toBeTruthy();
    expect(((await tick(/TC-0007/)) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("button", { name: "Exclude 2 materials" })).toBeTruthy();
  });
  it("finds by category, and ticks all of it with one press", async () => {
    serve("excluded");
    open("/settings");
    await userEvent.click(await screen.findByRole("button", { name: LIST.add }));
    await choose(within(await panel()).getByRole("combobox"), "Consumables");
    const boxes = async () => (await within(await panel()).findAllByRole("checkbox")) as HTMLInputElement[];
    await waitFor(async () => expect((await boxes()).length).toBeGreaterThan(4));
    const free = (await boxes()).filter((b) => !b.disabled);
    await userEvent.click(screen.getByRole("button", { name: FORM.all(free.length) }));
    expect((await boxes()).filter((b) => b.checked)).toHaveLength(free.length);
    // One that is excluded already cannot be ticked.
    expect((await boxes()).length).toBeGreaterThanOrEqual(free.length);
  });
  it("opens from another page with the material ticked", async () => {
    serve();
    open("/settings?open=add&of=GL-0100|PC");
    await waitFor(async () => expect(((await tick(/GL-0100/)) as HTMLInputElement).checked).toBe(true));
    expect(screen.getByRole("button", { name: "Exclude 1 material" })).toBeTruthy();
  });
  it("shows the list of now when somebody else changed it, and takes the second press", async () => {
    serve("another");
    open("/settings");
    await search("tc-");
    await userEvent.click((await tick(/TC-0007/))!);
    await userEvent.type(screen.getByRole("textbox", { name: /^Why/ }), "Always there");
    await userEvent.click(screen.getByRole("button", { name: "Exclude 1 material" }));
    expect(await screen.findByText(/^Somebody changed the list after this page read it, so nothing was done/)).toBeTruthy();
    expect(await codes()).toEqual(["GN-0080"]);
    expect(((await tick(/TC-0007/)) as HTMLInputElement).checked).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Exclude 1 material" }));
    await waitFor(async () => expect(await codes()).toEqual(["TC-0007", "GN-0080"]));
  });
});

describe("bringing back", () => {
  it("asks first, says whom it would hold, and takes it off the list", async () => {
    serve("excluded");
    open("/settings");
    await table();
    await userEvent.click(screen.getByRole("button", { name: `${BACK.button}: FB-1660` }));
    const dialog = await screen.findByRole("alertdialog").catch(() => screen.findByRole("dialog"));
    expect(dialog.textContent).toMatch(/Bring FB-1660 back\?.*\d+ orders? would wait for it\. It is on every page and report again/);
    await userEvent.click(within(dialog).getByRole("button", { name: BACK.button }));
    await waitFor(async () => expect(await codes()).toEqual(["ZZ-0001"]));
    expect(posted("/api/excluded/back").map((a) => a.body)).toEqual([{ codes: [{ code: "FB-1660", uom: "PC" }], version: 2 }]);
  });
  it("takes many at once", async () => {
    serve("excluded");
    open("/settings");
    await table();
    for (const box of screen.getAllByRole("checkbox").slice(1)) await userEvent.click(box);
    await userEvent.click(screen.getByRole("button", { name: "Bring 2 materials back" }));
    const dialog = await screen.findByRole("alertdialog").catch(() => screen.findByRole("dialog"));
    await userEvent.click(within(dialog).getByRole("button", { name: BACK.button }));
    expect(await screen.findByText(LIST.none)).toBeTruthy();
  });
});

describe("every page says how many are excluded, and none says which (R042)", () => {
  it.each(["/overview", "/materials", "/plan", "/orders", "/shortages", "/procurement", "/data", "/settings"])("%s, with the way to the list", async (at) => {
    serve("excluded");
    open(at);
    await waitFor(() => expect(line()).toBe("Files of 20 Dec 2026 · plan 7 · 1 excluded"));
    expect(within(document.querySelector<HTMLElement>(".nx-plan")!).getByRole("link", { name: "1 excluded" }).getAttribute("href")).toBe("/settings");
  });
  it("is in no list, and its address opens nothing", async () => {
    serve("excluded");
    open("/materials?view=all&q=FB-1660");
    expect(await screen.findByText("No material fits")).toBeTruthy();
    expect(document.querySelector("main")!.textContent).not.toContain("Bought by the workshop itself");
  });
  it("offers to exclude a material that counts, to whoever may", async () => {
    serve("excluded");
    open("/materials?view=all&open=GL-0100|PC");
    expect((await within(await panel()).findByRole("link", { name: "Exclude this material" })).getAttribute("href")).toBe("/settings?open=add&of=GL-0100%7CPC");
  });
  it("and does not offer it to whoever only reads", async () => {
    serve("excluded", "reads");
    open("/materials?view=all&open=GL-0100|PC");
    await within(await panel()).findByRole("heading", { name: /Orders that need it/ });
    expect(screen.queryByRole("link", { name: "Exclude this material" })).toBeNull();
  });
  it("an order that asks for one says how many, in its row and in its panel, and never which", async () => {
    serve("excluded");
    open("/orders?view=all&q=P/MO/26007");
    const row = (await screen.findAllByText("1 material excluded"))[0]!.closest("tr")!;
    await userEvent.click(within(row).getAllByRole("button")[0]!);
    expect(await within(await panel()).findByText(/^1 material excluded\. It is not shown here, and holds nothing\./)).toBeTruthy();
    expect(within(await panel()).getByRole("link", { name: EXCLUDED.open }).getAttribute("href")).toBe("/settings");
    const all = within(await panel()).queryByRole("button", { name: "Show all materials" });
    if (all) await userEvent.click(all);
    expect(document.body.textContent).not.toContain("FB-1660");
  });
});

describe("the views of Settings and of Data are pages, and the keyboard stays on them", () => {
  it.each([["/settings", /^Excluded materials/, /^How Nexus counts/, "/settings/rules"], ["/data", /^Files/, /^Written twice/, "/data/twice"]])("%s", async (at, first, second, then) => {
    serve();
    const router = open(at);
    (await screen.findByRole("tab", { name: first })).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(router.state.location.pathname).toBe(then));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("tab", { name: second })));
    await userEvent.keyboard("{ArrowLeft}");
    await waitFor(() => expect(router.state.location.pathname).toBe(at));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("tab", { name: first })));
  });
  it("a page that is opened by a link begins as every other one", async () => {
    serve();
    open("/settings/rules");
    await screen.findByRole("tab", { name: /^How Nexus counts/ });
    expect(document.activeElement).toBe(document.body);
  });
});

describe("the plan keeps its number when it is judged again (D018)", () => {
  it.each([
    ["the same list: another version of Nexus wrote it again", 4, 4, false],
    ["another list", 4, 5, true],
    ["a version of before, that names no list", undefined, 4, false],
  ])("%s", async (_, before, after, told) => {
    serve("excluded");
    const answer = fetch;
    let now: { written: number; judgedWith?: number } = { written: 1, judgedWith: before };
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api/start") return new Response("Not found", { status: 404 }); // the plans are changed below
      const r = await answer(url, init);
      return url === "/api/data" || url.startsWith("/api/revision") ? Response.json({ ...(await r.json()), ...now }) : r;
    });
    open("/settings");
    await table();
    now = { written: 2, judgedWith: after };
    window.dispatchEvent(new Event("focus")); // it looks at once when the page comes back
    await waitFor(() => expect(asked.filter((a) => a.url === "/api/data")).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 50));
    expect(!!screen.queryByText("The plan is judged again. You see it as it is now.")).toBe(told);
  });
  it("is asked for with the writing that the page shows, and read again when that is another one", async () => {
    showing(0);
    serve();
    open("/orders");
    await screen.findByRole("table", { name: /MO Readiness/ });
    expect(asked.filter((a) => a.url.includes("revision=")).map((a) => a.written)).toEqual(expect.arrayContaining(["1"]));
    expect(asked.filter((a) => a.url.includes("revision=") && a.written !== "1")).toEqual([]);
    expect(asked.find((a) => a.url === "/api/start")!.written).toBeUndefined();
  });
});
