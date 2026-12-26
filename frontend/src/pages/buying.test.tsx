/** Procurement, By Supplier: the rows under their supplier, the filters over them, and the message to copy (T062). */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fold } from "hadi-ui";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import type { Action, ActionRow } from "../api/buying";
import { forget } from "../api/call";
import { App } from "../App";
import { answers } from "../made/answers";
import { Plant } from "../made/plant";
import { pretend, type Scene } from "../made/server";
import { ACTIONS } from "../words/actions";
import { choose } from "../test-choose";

const posted: Record<string, unknown>[] = [];
/** `real`: the list and the suppliers are those that the tests of the server wrote down. */
const serve = (scenes: Scene[] = [], real = false) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(url, "http://nexus");
    if (init?.method === "POST") posted.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    const said = !real ? undefined : pathname === "/api/buying" ? answers.buying : pathname === "/api/buying/supplier" ? answers.supplier[searchParams.get("key") as keyof typeof answers.supplier] : undefined;
    return said ? Promise.resolve(new Response(JSON.stringify(said))) : answer(url, init);
  }));
};
const open = (...at: string[]) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: at });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "procurement");
  forget();
  localStorage.clear();
  posted.length = 0;
  serve();
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const table = () => screen.findByRole("table", { name: /^Procurement/ });
/** Each heading with its rows: what to do, the name beside it, then the figures. The first of them are drawn before the rest, so it waits for as many as the foot says. */
const groups = async () => {
  await waitFor(() => expect(document.querySelectorAll(".nx-groups tbody tr:not(.nx-group)")).toHaveLength(Number(/(\d+) actions?$/.exec(document.querySelector(".hd-table-foot > .hd-end")!.textContent)![1])));
  return [...(await table()).querySelectorAll("tbody")].map((g) => {
    const [head, ...rows] = [...g.querySelectorAll("tr")];
    return { name: g.querySelector(".nx-head .hd-link, .nx-head b")!.textContent, head: head!.textContent, rows: rows.map((r) => [...r.children].map((c) => c.textContent.replace(/^(PO|Open|Action qty|Needed by|Scheduled|Usable from|Target day|Days|Orders) /, ""))) };
  });
};
const all = async () => (await groups()).flatMap((g) => g.rows);
const count = async (name: string) => Number(/\d+$/.exec((await screen.findByRole("radio", { name: new RegExp(`^${name} ?\\d`) })).textContent)![0]);
const panel = () => screen.findByRole("complementary");
const MADE = new Plant({}).buying(6).actions;

describe("the suppliers and what is under them", () => {
  it("says how many of the late lines orders need, in lines and in materials, and does not take what is not known for none (R027)", async () => {
    open("/procurement?action=late&view=material");
    await groups();
    const said = document.querySelector(".hd-table-foot > span")!.textContent;
    expect(said).toMatch(/ \d+ late lines of \d+ materials\. Orders need \d+ late lines? of \d+ materials?, and of 1 late line of 1 material it is not known\.$/);
  });
  it("stand by their late lines, then the oldest, then what is to be bought, then what no supplier answers (R036)", async () => {
    open("/procurement");
    const names = (await groups()).map((g) => g.name);
    expect(names[0]).toBe("Norrvik Steel"); // four late lines
    expect(names[1]).toBe("Dune Wire Works"); // three
    expect(names.slice(-2)).toEqual(["Unassigned", "No supplier"]);
    const late = (await groups()).slice(0, -2).map((g) => [Number(/(\d+) late line/.exec(g.head)?.[1] ?? 0), Number(/oldest (\d+)/.exec(g.head)?.[1] ?? 0)]);
    expect(late).toEqual(late.toSorted((a, b) => b[0]! - a[0]! || b[1]! - a[1]!));
    // Two purchase orders whose supplier the file does not name are two that can be asked.
    expect(names).toEqual(expect.arrayContaining(["Supplier not named, P03131", "Supplier not named, P03153", "Supplier not named, RM01/IN/4303"]));
  });

  it("say where they are, what is late and who waits", async () => {
    serve([], true);
    open("/procurement");
    const by = Object.fromEntries((await groups()).map((g) => [g.name, g.head]));
    expect(by["Dune Wire Works"]).toMatch(/Local, saudi arabia2 late lines, oldest 21 days4 orders wait for late lines3 can start after its answerMessage$/);
    expect(by["Hexley Gauges"]).toMatch(/Import, Germany1 late line, oldest 77 days.*Copied 3 Dec$/);
    expect(by["Norrvik Steel"]).toMatch(/Unknown country1 late line, oldest 78 days2 orders wait, 1 of them for late linesMessage$/);
    expect(by["Juniper Pallets"]).toContain("No order waits");
  });

  it("have one row for one action on one line, also when no order needs it", async () => {
    serve([], true);
    open("/procurement");
    const rows = await all();
    expect(rows).toHaveLength(answers.buying.actions.length);
    const row = (code: string) => rows.filter((r) => r[0]!.replace(/^(Late|Expedite) delivery/, "") === `${code}Test wire`);
    expect(row("IDLE")).toEqual([["Late deliveryIDLETest wire", "PO-06", "3KG", "0KG", "—", "1 Nov 2026", "Not known", "—", "30 overdue", "0"]]);
    expect(row("NO-HOLD")[0]![3]).toBe("—"); // a fault: how much is not known
    expect(row("SOON")).toEqual([["Expedite deliverySOONTest wire", "PO-01", "9KG", "8KG", "4 Dec 2026", "9 Dec 2026", "10 Dec 2026", "3 Dec 2026", "6 earlier", "1"]]);
    expect(row("OLD")[0]).toEqual(expect.arrayContaining(["Not known", "77 overdueStill coming?"]));
    expect(row("NO-PO")[0]![1]).toBe("No POIN/9");
  });

  it("never name a day that has passed as the one to ask for", async () => {
    open("/procurement");
    const rows = await all();
    const target = (r: string[]) => (r.length === 10 ? r[7] : undefined);
    const asked = rows.filter((r) => /^(Purchase|Expedite)/.test(r[0]!));
    expect(asked).toHaveLength(31);
    for (const r of asked) {
      const day = target(r)!;
      if (/\d/.test(day)) expect(new Date(`${day} UTC`).toISOString().slice(0, 10) >= "2026-12-22", r.join(" ")).toBe(true);
      else expect(["as soon as possible", "Ask when it arrives"]).toContain(day);
    }
    expect(asked.map(target)).toEqual(expect.arrayContaining(["as soon as possible", "Ask when it arrives", "12 Jan 2027"]));
    for (const r of rows.filter((x) => x[0]!.startsWith("Late"))) expect([r[6], r[7]]).toEqual(["Not known", "—"]); // no promise at all
  });
});

describe("the filters", () => {
  it("count the rows they show, each action and all", async () => {
    open("/procurement");
    await table();
    let sum = 0;
    for (const [action, { label }] of Object.entries(ACTIONS)) {
      await userEvent.click(screen.getByRole("radio", { name: new RegExp(`^${label}`) }));
      const rows = await all();
      expect(rows).toHaveLength(await count(label));
      expect(rows).toHaveLength(MADE.filter((r) => r.action === action).length);
      expect(rows.every((r) => r[0]!.startsWith(label))).toBe(true);
      sum += rows.length;
    }
    expect(await count("All")).toBe(sum);
  });

  it("count what the other filters leave", async () => {
    open("/procurement?origin=import&country=sweden");
    expect((await groups()).map((g) => g.name)).toEqual(["Norrvik Steel"]);
    expect([await count("All"), await count("Late delivery"), await count("Purchase required")]).toEqual([4, 4, 0]);
  });

  // The links of Overview, of the orders and of the materials are made by these names.
  const links: [string, (r: ActionRow) => boolean][] = [
    ...(Object.keys(ACTIONS) as Action[]).map((action): [string, (r: ActionRow) => boolean] => [to.procurement({ action, months: 6 }), (r) => r.action === action]),
    [to.procurement({ action: "expedite", origin: "local" }), (r) => r.action === "expedite" && r.origin === "local"],
    [to.procurement({ origin: "unknown" }), (r) => r.origin === "unknown"],
    [to.procurement({ q: "P03131" }), (r) => r.po === "P03131"],
    ["/procurement?supplier=supplier:Hexley+Gauges", (r) => r.supplierKey === "supplier:Hexley Gauges"],
    ["/procurement?material=PB-0030|KG", (r) => r.code === "PB-0030"],
  ];
  it.each(links)("open exactly the rows of the link %s", async (at, fits) => {
    open(at);
    const rows = await all();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((r) => r[0]!.replace(/^(Purchase required|Expedite delivery|Late delivery|QC hold review|Verify Supply)/, "$1 ")).sort()).toEqual(MADE.filter(fits).map((r) => `${ACTIONS[r.action].label} ${r.code}${r.name}`).sort());
  });

  it.each([
    ["the supplier", "norrvik", (r: ActionRow) => r.supplier === "Norrvik Steel"],
    ["the country", "japan", (r: ActionRow) => r.country === "Japan"],
    ["the purchase order", "P02999", (r: ActionRow) => r.po === "P02999"],
    ["the code", "pb-0030", (r: ActionRow) => r.code === "PB-0030"],
    ["the name of the material", "bushing epoxy", (r: ActionRow) => fold(r.name).includes("epoxy")],
  ])("find rows by %s", async (_, letters, fits) => {
    const router = open("/procurement");
    await table();
    await userEvent.type(screen.getByLabelText("Search the actions"), letters);
    await waitFor(() => expect(router.state.location.search).toContain("q="));
    await waitFor(async () => expect(await all()).toHaveLength(MADE.filter(fits).length));
  });

  it("take several of one filter: any of them, with one of each other", async () => {
    open("/procurement?origin=local&country=saudi+arabia");
    await table();
    await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    const box = (name: string) => screen.findByRole<HTMLButtonElement>("combobox", { name });
    await choose(await box("Country"), "Sweden", "Japan");
    await choose(await box("Purchase type"), "Import", "Local");
    const lands = MADE.filter((r) => ["Sweden", "Japan"].includes(r.country ?? "") && ["import", "local"].includes(r.origin ?? ""));
    expect(new Set(lands.map((r) => r.country)).size).toBe(2);
    await waitFor(async () => expect(await count("All")).toBe(lands.length));
    const [one, other] = [...new Set(lands.map((r) => `${r.code}|${r.uom}`))];
    await choose(await box("Material"), one!, other!);
    await waitFor(async () => expect(await count("All")).toBe(lands.filter((r) => [one, other].includes(`${r.code}|${r.uom}`)).length));
    expect((await box("Material")).textContent).toBe("2 materials");
  });

  it("stay in the address, and can be taken off", async () => {
    const router = open("/procurement?action=late&origin=local&months=3");
    await table();
    await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
    await choose(await screen.findByRole("combobox", { name: "Country" }), "Saudi Arabia");
    expect(router.state.location.search).toBe("?action=late&origin=local&months=3&country=Saudi+Arabia");
    await userEvent.click(screen.getByRole("button", { name: "Take the filters off" }));
    expect(router.state.location.search).toBe("?action=late&months=3");
  });

  it("say it when nothing fits, and lead back to all", async () => {
    const router = open("/procurement?q=nowhere&action=hold&view=material");
    await userEvent.click(await screen.findByRole("button", { name: "Take the filters off" }));
    expect(router.state.location.search).toBe("?view=material");
    expect(await all()).toHaveLength(MADE.length);
  });
});

describe("the message to a supplier", () => {
  it("is the one of the server, first what may not come any more, and says nothing of the plant", async () => {
    serve([], true);
    const router = open("/procurement");
    await userEvent.click(await screen.findByRole("button", { name: "Message to Hexley Gauges" }));
    expect(router.state.location.search).toBe("?open=supplier%3AHexley+Gauges");
    // Before the text, which can be some hundred lines.
    const button = await within(await panel()).findByRole("button", { name: "Copy the message" });
    expect(button.compareDocumentPosition(within(await panel()).getByText(/^Dear Hexley Gauges,/))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const text = (await within(await panel()).findByText(/^Dear Hexley Gauges,/)).textContent;
    const at = ["Are they still coming", "PO-01: OLD, Test wire, 6 KG, was due 15 Sep 2026", "Have they left", "PO-01: CAME, Test wire, 2 KG", "earlier than planned", "PO-01: SOON, Test wire, 9 KG, due 9 Dec 2026, 8 KG of it to deliver by 3 Dec 2026"].map((s) => text.indexOf(s));
    expect(at).toEqual(at.toSorted((a, b) => a - b));
    expect(at[0]).toBeGreaterThan(0);
    expect(text).not.toMatch(/P\/MO|stock|Norrvik|Dune|Juniper/i);
  });

  it("has the late ones under the heading of the book, each with its transfer and its row", async () => {
    serve([], true);
    open("/procurement?action=late&open=supplier:Hexley+Gauges");
    const part = (await within(await panel()).findByRole("heading", { name: "Overdue Incoming — Delivery Date Unconfirmed (1)" })).closest("section")!;
    expect(part.textContent).toContain("77 days overdue");
    expect(part.textContent).toContain("Still coming?");
    expect(part.textContent).toContain("Transfer IN/1, row 2 of the transfers");
    expect(part.textContent).not.toMatch(/usable from/i);
    for (const title of ["Have they left? (1)", "Ask for an earlier day (1)", "Orders that wait (3)"]) expect(within(await panel()).getByRole("heading", { name: title })).toBeTruthy();
  });

  it("p18: names every order by its SEC item, its number small under it, and one without says so", async () => {
    const said = answers.supplier["supplier:Norrvik Steel"];
    const want = (o: { ref: string; sec: string }) => (o.sec ? [o.sec, o.ref] : [o.ref, "No SEC item"]);
    const names = (of: Element) => [...of.querySelectorAll(".nx-mo")].map((n) => [n.querySelector("strong")!.textContent, n.querySelector("small")!.textContent]);
    serve([], true);
    open("/procurement?open=supplier:Norrvik+Steel");
    const wait = (await within(await panel()).findByRole("heading", { name: /^Orders that wait/ })).closest("section")!;
    expect(names(wait)).toEqual(said.orders.map(want));
    expect(said.orders.some((o) => !o.sec) && said.orders.some((o) => o.sec)).toBe(true);
    const late = (await within(await panel()).findByRole("heading", { name: /^Overdue Incoming/ })).closest("section")!;
    for (const more of within(late).getAllByRole("button", { name: /goes to/ })) await userEvent.click(more);
    expect(names(late)).toEqual(said.deliveries.filter((d) => d.days !== null).flatMap((d) => d.serves.map(want)));
  });

  it("is counted as the late rows of that supplier, for whoever comes from Overview", async () => {
    open("/procurement?action=late&open=supplier:Norrvik+Steel&months=6");
    const rows = (await groups()).find((g) => g.name === "Norrvik Steel")!.rows;
    expect(rows).toHaveLength(4);
    expect(await within(await panel()).findByRole("heading", { name: "Overdue Incoming — Delivery Date Unconfirmed (4)" })).toBeTruthy();
  });

  it("leaves its day at that supplier and at no other", async () => {
    const user = userEvent.setup();
    open("/procurement?open=supplier:Dune+Wire+Works");
    await user.click(await within(await panel()).findByRole("button", { name: "Copy the message" }));
    await waitFor(async () => expect((await groups()).find((g) => g.name === "Dune Wire Works")!.head).toMatch(/Copied 22 Dec$/));
    expect(await navigator.clipboard.readText()).toMatch(/^Dear Dune Wire Works,/);
    expect(posted).toEqual([expect.objectContaining({ supplier: "supplier:Dune Wire Works", version: 0 })]);
    expect((await groups()).filter((g) => g.head.includes("Copied")).map((g) => g.name)).toEqual(["Norrvik Steel", "Dune Wire Works"]); // the first was there
    expect(within(await panel()).getByText(/^Copied 22 Dec by Ann Planner$/)).toBeTruthy();
  });

  it("is copied by somebody who only reads, without a mark", async () => {
    serve(["reads"]);
    const user = userEvent.setup();
    open("/procurement?open=supplier:Dune+Wire+Works");
    await user.click(await within(await panel()).findByRole("button", { name: "Copy the message" }));
    expect(await screen.findByText("The message is copied.")).toBeTruthy();
    expect(posted).toEqual([]);
  });

  it("is marked to copy by hand when the browser refuses, and leaves no mark", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
    open("/procurement?open=supplier:Dune+Wire+Works");
    await user.click(await within(await panel()).findByRole("button", { name: "Copy the message" }));
    expect(await screen.findByText(/The text is marked/)).toBeTruthy();
    expect(String(getSelection())).toMatch(/^Dear Dune Wire Works,/);
    expect(posted).toEqual([]);
  });

  it("says who marked it meanwhile, and the next copy goes through", async () => {
    serve(["changed"]);
    const user = userEvent.setup();
    open("/procurement?open=supplier:Dune+Wire+Works");
    const copy = await within(await panel()).findByRole("button", { name: "Copy the message" });
    await user.click(copy);
    expect(await within(await panel()).findByText(answers.refusals.changedMark.body.message)).toBeTruthy();
    expect(await within(await panel()).findByText(/by Omar Planner$/)).toBeTruthy();
    await user.click(copy);
    expect(await within(await panel()).findByText(/by Ann Planner$/)).toBeTruthy();
  });
});

describe("the Excel file", () => {
  it.each([
    ["/procurement?action=late&origin=import", "By Supplier, Late delivery, Import", "supplier"],
    ["/procurement?view=material&q=bushing", "By Material, “bushing”", "material"],
    ["/procurement?view=material&country=Germany", "By Material, Germany", "material"],
  ])("has the rows of the screen in their order, and names the view and the filters: %s", async (at, shown, view) => {
    vi.stubEnv("VITE_ON", "procurement,excel");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:", revokeObjectURL: () => undefined }));
    open(at);
    const rows = (await all()).map((r) => r.slice(1).join(" "));
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await screen.findByText(`${rows.length} actions written to Excel.`);
    const { rows: keys, ...rest } = posted.at(-1) as { rows: string[] };
    expect(rest).toEqual({ revision: 7, months: 6, view, shown });
    const of = new Map(MADE.map((r) => [r.key, r]));
    expect(keys).toHaveLength(rows.length);
    for (const [i, key] of keys.entries()) expect(rows[i]).toContain((of.get(key)!.po || of.get(key)!.transfer) ?? "");
    const labels = [...document.querySelectorAll(".nx-groups tbody tr:not(.nx-group) .hd-badge")].map((b) => b.textContent);
    expect(keys.map((k) => ACTIONS[of.get(k)!.action].label)).toEqual(labels);
  });
  it("is not offered before its switch is on, and says so when nothing is on the page", async () => {
    open("/procurement");
    await all();
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
    cleanup();
    vi.stubEnv("VITE_ON", "procurement,excel");
    open("/procurement?q=nothing-like-it");
    await screen.findByText("No action fits");
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await screen.findByText("No action is on the page, so there is nothing to write.")).toBeTruthy();
    expect(posted).toEqual([]);
  });
});

describe("the list and its panels", () => {
  it("copies a purchase order and opens nothing", async () => {
    const user = userEvent.setup();
    const router = open("/procurement");
    await user.click(within(await table()).getAllByRole("button", { name: "Copy P02966" })[0]!);
    expect(await navigator.clipboard.readText()).toBe("P02966");
    expect(router.state.location.search).toBe("");
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("copies the request for all that is shown to be bought", async () => {
    serve([], true);
    const user = userEvent.setup();
    const router = open("/procurement");
    await user.click(within(await table()).getByRole("button", { name: "Copy the request" }));
    expect(await navigator.clipboard.readText()).toBe("BUY  Test wire\nQuantity: 6 KG\nDeliver as soon as possible\n\nHELD  Test wire\nQuantity: 9 KG\nDeliver by 19 Dec 2026");
    expect(router.state.location.search).toBe("");
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("no"));
    await user.click(within(await table()).getByRole("button", { name: "Copy the request" }));
    expect((await panel()).textContent).toContain("Request for 2 materials"); // to mark by hand
  });

  it("goes from a supplier to a material, and Back returns", async () => {
    const router = open("/procurement?open=supplier:Norrvik+Steel");
    await userEvent.click((await within(await panel()).findAllByRole("button", { name: "SP-0100" }))[0]!);
    expect(router.state.location.search).toBe("?open=SP-0100%7CKG");
    expect(await within(await panel()).findByRole("heading", { name: /SP-0100/ })).toBeTruthy();
    await router.navigate(-1);
    await waitFor(() => expect(within(screen.getByRole("complementary")).getByRole("heading", { name: "Norrvik Steel" })).toBeTruthy());
    await userEvent.click(within(await panel()).getByRole("button", { name: /close/i }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("says it plainly when the address names what is not there", async () => {
    open("/procurement?open=supplier:Nobody");
    expect((await panel()).textContent).toMatch(/Nobody.*There is nothing to buy, to expedite or to ask about it in these months\./);
  });

  it("says it plainly when there is nothing to do", async () => {
    vi.stubGlobal("fetch", ((answer) => (url: string, init?: RequestInit) => (url.startsWith("/api/buying?") ? Promise.resolve(new Response(JSON.stringify({ ...answers.buying, actions: [], materials: [], calls: [] }))) : answer(url, init)))(pretend()));
    open("/procurement?view=material");
    expect(await screen.findByText("Nothing has to be bought, expedited or asked about")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Take the filters off" })).toBeNull();
  });

  it.each([
    ["never", /cannot be worked out/i],
    ["pending", "Nexus works out what each order waits for"],
    ["failed", "The actions could not be read"],
  ] as const)("says it when there is no list: %s", async (scene, words) => {
    serve([scene]);
    open("/procurement");
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
