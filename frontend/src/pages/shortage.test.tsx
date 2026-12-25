/** Shortage Analysis, on the real answers of the server (made/materials.ts). */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import type { Shortages } from "../api/materials";
import { App } from "../App";
import { materialAnswers } from "../made/materials";
import { pretend, type Scene } from "../made/server";
import { inList } from "../quantity";
import { partsOf } from "../several";
import { NONE } from "../words";
import { TO_DO } from "../words/actions";
import { choicesOf, choose } from "../test-choose";

const real: Shortages = materialAnswers.shortages;
/** One that nothing is to be done about: every order has it in time. */
const enough = { ...real.rows[0]!, n: 98, code: "ENOUGH", conditions: ["enough" as const], actions: [], shortage: 0, closing: 4, waiting: 0, first: null };
const asked: { path: string; body?: Record<string, unknown> }[] = [];
/** The frame is of the made-up plant, the shortages are the real answer, or what a test says. */
const serve = (said: Partial<Shortages> | [number, object] | "plant" = real, ...scenes: Scene[]) => {
  const plant = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url, "http://made");
    asked.push({ path: at.pathname + at.search, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (said === "plant" || at.pathname !== "/api/shortages") return plant(url, init);
    const [status, body] = Array.isArray(said) ? said : [200, { ...real, ...said, revision: 7 }];
    return new Response(JSON.stringify(body), { status });
  }));
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "shortages,procurement");
  URL.createObjectURL = () => "blob:made";
  URL.revokeObjectURL = () => undefined;
  forget();
  localStorage.clear();
  asked.length = 0;
  serve();
});
const open = (at = "/shortages") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
/** The first page of a run is still being fetched, so it has its time. */
const table = () => screen.findByRole("table", { name: "Shortage Analysis" }, { timeout: 5000 });
const drawn = async () => within(await table()).getAllByRole("row").slice(1);
/** Without the tick that stands before them. */
const cells = (row: HTMLElement) => [...row.querySelectorAll("th:not(.hd-lead), td:not(.hd-lead)")].map((c) => c.textContent);
const codes = async () => (await drawn()).map((r) => cells(r)[0]);
/** The row of a code, by the heads of its columns. */
const row = async (code: string) => {
  const heads = within(await table()).getAllByRole("columnheader").slice(1).map((h) => h.textContent);
  const found = (await drawn()).map(cells).find((c) => c[0] === code)!;
  return Object.fromEntries(heads.map((h, i) => [h, found[i]]));
};
const pick = async (name: string, label: string) => choose(await screen.findByRole("combobox", { name }), label);
const choices = (name: string) => choicesOf(screen.getByRole("combobox", { name }));

describe("Shortage Analysis", () => {
  it("has a row for each code and unit that needs something, in the order of the server, with every field of page 18", async () => {
    serve({ rows: [...real.rows, enough] }); // it is in Material Explorer, and not here
    open();
    const needs = real.rows.filter((r) => r.actions.length);
    expect(await codes()).toEqual(needs.map((r) => r.code));
    expect(screen.getByText(`${needs.length} materials`, { selector: "b" }).parentElement!.textContent).toBe(`${needs.length} materials that need something, December 2026 to May 2027`);
    expect(await row("RM-01")).toEqual({
      Code: "RM-01", Description: "Name of RM-01KG", Category: "WireRaw Material", Usable: "10", Demand: "182.5", Receipts: "11440 late", Shortage: "82.5", Closing: "−58.5",
      "What to do, how much": "Purchase required58.5Expedite delivery74Late delivery40QC hold review2", "First affected start": "9 Oct 2026", "Affected orders": "5",
    });
    // Late, and nobody needs it: the quantity is 0, as in Procurement.
    expect((await row("ZERO"))["What to do, how much"]).toBe("Late delivery0");
  });
  it("names the actions as Procurement does", () => {
    expect(Object.values(TO_DO).map((a) => a.label)).toEqual(["Purchase required", "Expedite delivery", "Late delivery", "QC hold review", "Verify Supply", "Data Issue"]);
  });
  it("shows a dash for what is not known, and no quantity to buy or expedite where the totals differ", async () => {
    open();
    const absent = await row("ABSENT");
    expect([absent.Usable, absent.Demand, absent.Shortage, absent.Closing, absent["What to do, how much"]]).toEqual(["—", "3", "—", "—", "Data Issue"]);
    expect(screen.getAllByTitle("This material is not in the stock file, so nobody can say how much there is.").length).toBe(1);
    const blind = await row("BLIND");
    expect([blind.Demand, blind.Shortage, blind["Affected orders"], blind["First affected start"]]).toEqual(["—", "—", "—", ""]);
    expect((await row("UNIT")).Receipts).toBe("—");
    expect((await row("DIFFER"))["What to do, how much"]).toBe("Verify Supply");
  });
  it("keeps one code in two units apart and adds nothing up over the rows", async () => {
    const [first] = real.rows;
    serve({ rows: [first!, { ...first!, n: 99, uom: "M", demand: 7 }] });
    open();
    expect(await codes()).toEqual(["RM-01", "RM-01"]);
    expect((await drawn()).map((r) => cells(r)[1])).toEqual(["Name of RM-01KG", "Name of RM-01M"]);
    expect(document.querySelector("tfoot")).toBeNull();
  });
  it("says what stops the others first, as every page does", async () => {
    const [first] = real.rows;
    const kinds = ["purchase", "late", "hold", "verify", "data"] as const;
    serve({ rows: [{ ...first!, actions: kinds.map((kind) => ({ kind, qty: null })) }] });
    open();
    await codes();
    expect([...document.querySelectorAll(".nx-todo .hd-badge")].map((b) => b.textContent)).toEqual(["Data Issue", "Verify Supply", "Purchase required", "Late delivery", "QC hold review"]);
  });
  it("rounds a half to the same figure above and below zero, and hides no shortage", () => {
    expect([inList(33847.5), inList(-33847.5), inList(0.001), inList(-0.001), inList(0), inList(null)]).toEqual(["33,848", "−33,848", "< 0.01", "> −0.01", "0", "—"]);
  });
  it("says that the shortage adds up months, that quantities are plant-wide, and what stands only in Procurement", async () => {
    serve({ lateUnasked: 2 });
    open();
    const note = await screen.findByText(/adds up what the orders of each month miss at its end\. Every quantity is plant-wide\./);
    expect(note.textContent).toContain("No open order asks for 2 materials with a late delivery: Procurement has them.");
    expect(within(note).getByRole("link", { name: "Procurement" }).getAttribute("href")).toBe(to.procurement({ view: "material", action: "late", months: 6 }));
  });
});

describe("its filters", () => {
  it("say beside each choice how many materials it leaves, with all else that is chosen", async () => {
    open();
    await table();
    for (const name of ["Action", "Category", "Product group", "SEC item"]) {
      await userEvent.click(screen.getByRole("combobox", { name }));
      const many = screen.getAllByRole("option").flatMap((o) => (o.dataset.value ? [[o.dataset.value, Number(o.querySelector("b")!.textContent)] as const] : []));
      await userEvent.keyboard("{Escape}");
      expect(many.length).toBeGreaterThan(0);
      for (const [value, n] of many) {
        await pick(name, value);
        const seen = () => screen.queryByRole("table", { name: "Shortage Analysis" })?.querySelectorAll("tbody tr").length ?? 0;
        await waitFor(() => expect([name, value, seen()]).toEqual([name, value, n]));
      }
      // The one that leaves most stays, so that the next filter counts under it.
      await pick(name, many.toSorted((a, b) => b[1] - a[1])[0]![0]);
    }
  });
  it("choose rows by product group and SEC item, change no quantity, and say so", async () => {
    const router = open();
    const before = await row("RM-01");
    const all = await codes();
    expect(screen.queryByText("Plant-wide quantities.")).toBeNull();
    expect(await choices("SEC item")).toEqual(["All SEC items", "TEST-01", "TEST-02", "No SEC item"]);
    await pick("Product group", "SUB");
    await waitFor(async () => expect((await codes()).length).toBeLessThan(all.length));
    expect(await row("RM-01")).toEqual(before);
    expect(screen.getByText("Plant-wide quantities.").parentElement!.textContent).toBe("Plant-wide quantities. The rows are what orders of product group SUB ask for. Each quantity is that of all orders of the plant.");
    expect(await choices("SEC item")).toEqual(["All SEC items", "TEST-02"]);
    await pick("SEC item", "TEST-02");
    expect(router.state.location.search).toBe("?group=SUB&sec=TEST-02");
    expect(screen.getByText(/what orders of product group SUB with SEC item TEST-02 ask for/)).toBeTruthy();
    expect(await row("RM-01")).toEqual(before);
    await pick("Product group", "No product group"); // TEST-02 is not in it, so it is taken off
    expect(router.state.location.search).toBe("?group=-");
    expect(screen.getByText(/what orders without a product group ask for/)).toBeTruthy();
    const none = real.asks.findIndex((a) => !a.group);
    expect(await codes()).toEqual(real.rows.filter((r) => r.actions.length && r.asks.includes(none)).map((r) => r.code));
    await userEvent.click(screen.getByRole("button", { name: "Take the filters off" }));
    await waitFor(async () => expect(await codes()).toEqual(all));
  });
  it("asks one order for both, the group and the SEC item", async () => {
    const at = to.shortages({ group: "SUB", sec: "TEST-01" }); // each is there, and no order has both
    open(at);
    expect(await screen.findByText("No material fits")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "SEC item" }) as HTMLButtonElement).value).toBe("TEST-01"); // a filter that is on is seen
  });
  it("a material that needs nothing is in Material Explorer, and the link searches there; an excluded one is not (R042)", async () => {
    serve("plant", "excluded");
    const router = open("/shortages?q=fb-1660&months=3");
    await screen.findByText("No material fits");
    expect(document.querySelector(".hd-empty")!.textContent).toContain("A material that has enough is in Material Explorer.");
    await userEvent.click(within(document.querySelector<HTMLElement>(".hd-empty")!).getByRole("link", { name: "Material Explorer" }));
    expect(router.state.location.pathname + router.state.location.search).toBe("/materials?view=all&q=fb-1660&months=3");
    await waitFor(() => expect(document.querySelector(".hd-empty")!.textContent).toContain("No material fits"));
  });
  it("choose by action, category and words, and the address holds them", async () => {
    const router = open(to.shortages({ action: "hold" }));
    const holds = real.rows.filter((r) => r.actions.some((a) => a.kind === "hold")).map((r) => r.code);
    expect(await codes()).toEqual(holds);
    await pick("Action", "Verify Supply");
    await waitFor(async () => expect(await codes()).toEqual(["DIFFER"]));
    await pick("Action", "All actions");
    await userEvent.type(screen.getByRole("searchbox", { name: "Search the materials" }), "wire held"); // in its category and in its code
    await waitFor(async () => expect(await codes()).toEqual(["HELD"]));
    expect(router.state.location.search).toBe("?q=wire+held");
    await pick("Category", "Raw Material / Wire");
    await pick("Period", "3 months");
    await waitFor(() => expect(router.state.location.search).toBe("?q=wire+held&category=Raw+Material+%2F+Wire&months=3"));
    expect(asked.filter((a) => a.path.startsWith("/api/shortages")).map((a) => a.path)).toEqual(["/api/shortages?months=6&revision=7", "/api/shortages?months=3&revision=7"]);
  });
  it("choose several of one filter: any of them, with one of each other filter", async () => {
    const router = open();
    const said = () => new URLSearchParams(router.state.location.search);
    const box = (name: string) => screen.findByRole<HTMLButtonElement>("combobox", { name });
    const of = (fits: (r: (typeof real.rows)[number]) => boolean) => real.rows.filter((r) => r.actions.length && fits(r)).map((r) => r.code);
    await table();
    await choose(await box("Action"), "QC hold review", "Verify Supply");
    await waitFor(async () => expect(await codes()).toEqual(of((r) => r.actions.some((a) => a.kind === "hold" || a.kind === "verify"))));
    expect((await box("Action")).textContent).toBe("2 actions");
    await choose(await box("Action"));
    await choose(await box("Product group"), "SUB", "No product group");
    expect(await choices("SEC item")).toEqual(["All SEC items", "TEST-02", "No SEC item"]);
    await choose(await box("SEC item"), "TEST-02", "No SEC item");
    expect([said().get("group"), said().get("sec")].map((x) => partsOf(x!))).toEqual([["SUB", NONE], ["TEST-02", NONE]]);
    const asks = new Set(real.asks.flatMap((a, i) => (["SUB", ""].includes(a.group) && ["TEST-02", ""].includes(a.sec) ? [i] : [])));
    await waitFor(async () => expect(await codes()).toEqual(of((r) => r.asks.some((i) => asks.has(i)))));
    expect(screen.getByText(/what orders of product group SUB or without a product group with SEC item TEST-02 or without a SEC item ask for/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(asked.at(-1)!.body?.shown).toBe("Product group SUB or No product group, SEC item TEST-02 or No SEC item"));
    // Of the SEC items those stay that one of the product groups has.
    await userEvent.click(await box("Product group"));
    await userEvent.click(screen.getByRole("option", { name: /^No product group/ }));
    expect(said().get("sec")).toBe("TEST-02");
  });
  it("takes an action of the address that there is not for none", async () => {
    open("/shortages?action=toString");
    expect((await codes()).length).toBe(real.rows.filter((r) => r.actions.length).length);
  });
});

describe("what a row and the green button do", () => {
  it("opens the panel of the material in Material Explorer, with the period, and Back finds the filters", async () => {
    serve("plant");
    const router = open("/shortages?action=purchase&months=3");
    const [first] = await codes();
    const uom = (await drawn())[0]!.querySelectorAll(".hd-note")[0]!.textContent!;
    await userEvent.click(within((await drawn())[0]!).getByRole("button", { name: first! }));
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe(to.material({ code: first!, uom }, 3)));
    expect(await screen.findByRole("heading", { name: first! })).toBeTruthy(); // the panel
    await router.navigate(-1);
    await waitFor(async () => expect((await codes())[0]).toBe(first));
    expect(router.state.location.search).toBe("?action=purchase&months=3");
  });
  it("opens Material Plan once that page is released", async () => {
    vi.stubEnv("VITE_ON", "shortages,plan");
    serve("plant");
    const router = open("/shortages?months=3");
    const [first] = await codes();
    const uom = (await drawn())[0]!.querySelectorAll(".hd-note")[0]!.textContent!;
    await userEvent.click(within((await drawn())[0]!).getByRole("button", { name: first! }));
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe(to.plan({ code: first!, uom }, 3)));
  });
  it("writes the rows of the screen in their order, and names every filter that is on", async () => {
    open("/shortages?group=-&action=purchase&q=name");
    await userEvent.click(within(await table()).getByRole("button", { name: "Code" }));
    await waitFor(async () => expect(await codes()).toEqual(["HELD", "RM-01"]));
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await screen.findByText("2 materials written to Excel.");
    const n = (code: string) => real.rows.find((r) => r.code === code)!.n;
    expect(asked.at(-1)).toEqual({ path: "/api/shortages.xlsx", body: { revision: 7, months: 6, rows: [n("HELD"), n("RM-01")], shown: "Purchase required, No product group, “name”" } });
  });
  it("writes no empty file", async () => {
    open("/shortages?q=nothing-like-it");
    await screen.findByText("No material fits");
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await screen.findByText("No material is on the page, so there is nothing to write.")).toBeTruthy();
    expect(asked.some((a) => a.path.endsWith(".xlsx"))).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Take the filters off" }));
    expect((await codes()).length).toBeGreaterThan(3);
  });
});

describe("every state has its words", () => {
  it("nothing to do", async () => {
    serve({ rows: [enough] });
    open();
    expect(await screen.findByText("Nothing is missing, late or to be checked in 6 months")).toBeTruthy();
  });
  it("nobody asks for anything", async () => {
    serve({ rows: [], asks: [] });
    open();
    expect(await screen.findByText("No open order asks for a material")).toBeTruthy();
  });
  it("it could not be read, and is read again", async () => {
    serve([500, { code: "fault", message: "Nexus could not do that. Try again." }]);
    open();
    expect(await screen.findByText("The shortages could not be read")).toBeTruthy();
    expect(screen.queryByText(/that need something/)).toBeNull();
    serve();
    await userEvent.click(screen.getByRole("button", { name: /again/i }));
    expect((await codes()).length).toBeGreaterThan(3);
  });
  it("it is on its way", async () => {
    serve();
    const answer = fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (url.startsWith("/api/shortages") ? new Promise(() => undefined) : answer(url, init)));
    open();
    await waitFor(() => expect(document.querySelector("[aria-busy=true], .hd-skeleton, [role=status]")).toBeTruthy());
    expect(screen.queryByText(/that need something/)).toBeNull();
    expect(screen.queryByText("No open order asks for a material")).toBeNull();
  });
  it("the files are old", async () => {
    serve(real, "old");
    open();
    expect(await screen.findByText(/9 days old/)).toBeTruthy();
  });
});
