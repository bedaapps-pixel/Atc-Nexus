import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { lookFaults } from "hadi-ui";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "./api/call";
import { App } from "./App";
import { look } from "./look";
import { inList, quantity } from "./quantity";
import { nearest } from "./search";
import { spare } from "./whole";
import { choose } from "./test-choose";

const user = { fullName: "Ann Planner", mustChange: false, mayPublish: true };
const summary = { orders: 3, materials: 2, conditions: { short: 1, risk: 0, wait: 0, check: 0, enough: 1 }, findings: { incoming_differs: 2 }, against: null };
const batch = { id: 1, state: "published", cutoff: "2030-01-10", uploadedBy: "Ann Planner", uploadedAt: "2030-01-10T08:00:00Z", publishedBy: "Ann", publishedAt: "2030-01-10T08:05:00Z", inUse: true, problems: [], summary, files: [] };
const row = { n: 1, code: "RM-1", uom: "KG", name: "Plate", category: "RAW", conditions: ["short"], actions: [{ kind: "buy", qty: 40 }], shortFrom: "2030-02-01", waiting: 2, onHand: 10, held: 0, opening: 10, older: 0, first: "2030-02-03", disputed: false, credit: 0, demand: [10, 10, 10, 10, 10, 10], incoming: [0, 0, 0, 0, 0, 0], dated: [0, 0, 0, 0, 0, 0], fromStock: [10, 0, 0, 0, 0, 0], gaps: [0, 40, 0, 0, 0, 0], balances: [10, -40, -40, -40, -40, -40], hangs: [false, false, false, false, false, false] };
const months = ["2030-01-01", "2030-02-01", "2030-03-01", "2030-04-01", "2030-05-01", "2030-06-01"];

const delivery = { n: 9, ref: "IN/9", po: "PO-9", supplier: "Supplier A", scheduled: "2030-01-20", usable: "2030-01-21", overdue: false, daysOverdue: null, counted: true, whyNot: "", qty: 4, uom: "KG", spare: 0, serves: 1, orders: [{ n: 5, ref: "P/MO/00005", sec: "", start: "2030-02-03", qty: 4, waits: false }], used: 4, later: 0, late: 0, lateFor: null, askFor: null };
const detail = {
  ...row, fault: "", onHand: 10, held: 0, unread: 0, control: 4, received: 4, disputed: false, lowest: -40,
  months: months.map((first, i) => ({ first, opening: 10, demand: 10, backlog: 0, incoming: 0, dated: 0, credit: 0, nextMonth: 0, closing: row.balances[i], hangs: false })),
  needs: [{ n: 5, order: "P/MO/00005", start: "2030-02-03", sec: "", product: "Type 1", qty: 50, fromStock: 6, fromOverdue: 0, fromDated: 4, uncovered: 40, status: "short", reason: "uncovered", lastUsable: null }],
  olderDemand: [], laterNeeds: 0, receipts: [delivery],
};

let answers: Record<string, [number, unknown]>;
beforeEach(() => {
  forget();
  localStorage.clear();
  answers = {
    "/api/me": [200, { csrf: "t", user }],
    "/api/data": [200, { revision: 1, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: null, published: [batch], working: true }],
    "/api/materials": [200, { revision: 1, months, rows: [row, { ...row, n: 2, code: "RM-2", conditions: ["enough"], actions: [], shortFrom: null, waiting: 0, balances: [5, 5, 5, 5, 5, 5] }] }],
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const [status, body] = answers[url.split("?")[0]!] ?? [404, { code: "missing", message: "Not there." }];
    return new Response(JSON.stringify(body), { status });
  }));
});
/** The day of the files. Nobody fills it in for the person, so every upload says it. */
const pickDay = async (day: string) => {
  await userEvent.click(screen.getByText("Choose a date"));
  await userEvent.click(within(await screen.findByRole("grid")).getAllByRole("button").find((b) => b.getAttribute("aria-label")!.startsWith(`${day} `))!);
};
/** Columns that wait in “Columns” until somebody wants them. */
const wants = (...ids: string[]) => localStorage.setItem("hadi.table.materials", JSON.stringify({ hidden: Object.fromEntries(ids.map((id) => [id, false])), order: [], widths: {} }));
const open = (at: string) => render(<MemoryRouter initialEntries={[at]}><App /></MemoryRouter>);

describe("a list that is wider than its room", () => {
  // A first column that moves of 130, then five of 90: 580 in all.
  const edges = [156, 286, 376, 466, 556, 646, 736];
  it("covers nothing when all of it can be seen, or when its columns end at the edge", () => {
    expect(spare(edges, 580, 0)).toEqual({ cover: 0, tail: 0 });
    expect(spare(edges, 400, 0).cover).toBe(0);
  });
  it("covers the column that the edge would cut, wherever it rests", () => {
    expect(spare(edges, 350, 0).cover).toBe(40);
    expect(spare(edges, 350, 130).cover).toBe(80);
  });
  it("has room behind the last column to rest at the start of one, and covers nothing there", () => {
    expect(spare(edges, 350, 0).tail).toBe(80);
    expect(spare(edges, 350, 310)).toEqual({ cover: 0, tail: 80 });
  });
  it("leaves a column alone that is wider than the room", () => {
    expect(spare([0, 500, 600], 300, 0).cover).toBe(0);
    expect(spare([0, 500, 600], 300, 100).cover).toBe(0);
  });
});

describe("quantity", () => {
  it("never hides a shortage by rounding it", () => {
    expect(quantity(-0.001)).toBe("> −0.01");
    expect(quantity(0.004)).toBe("< 0.01");
    expect(quantity(0)).toBe("0");
    expect(quantity(null)).toBe("—");
    expect(inList(-1234567.89)).toBe("−1,234,568");
    expect(quantity(-1234.567)).toBe("−1,234.57");
  });
});

it("keeps to a look that can be read", () => expect(lookFaults(look)).toEqual([]));
it("stands in the letters of the computer, as page 18 of the book asks", async () => {
  open("/materials");
  await screen.findByRole("navigation");
  expect(document.querySelector<HTMLElement>(".hd-root")!.style.getPropertyValue("--hd-font-latin")).toMatch(/^system-ui/);
});

it("asks who it is first", async () => {
  answers["/api/me"] = [200, { csrf: "t", user: null }];
  open("/");
  expect(await screen.findByRole("button", { name: /sign in/i })).toBeTruthy();
});

it("lets nobody go on with the temporary password", async () => {
  answers["/api/me"] = [200, { csrf: "t", user: { ...user, mustChange: true } }];
  open("/materials");
  expect(await screen.findByText("Choose your own password")).toBeTruthy();
});

it("opens on what runs short, and shows all when asked", async () => {
  open("/materials");
  expect(await screen.findByText("RM-1")).toBeTruthy();
  expect(screen.queryByText("RM-2")).toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: /All/ }));
  expect(await screen.findByText("RM-2")).toBeTruthy();
});

it("sends whoever has no plan to the upload", async () => {
  answers["/api/data"] = [200, { revision: 0, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: null, published: [], working: true }];
  open("/materials");
  expect(await screen.findByText("Upload the Odoo files")).toBeTruthy();
});

it("shows why files were refused, and keeps the plan in use in sight", async () => {
  answers["/api/data"] = [200, { revision: 1, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: { ...batch, id: 2, state: "refused", inUse: false, problems: ["Row 7 has no code."] }, published: [batch], working: true }];
  open("/data");
  expect(await screen.findByText("Row 7 has no code.")).toBeTruthy();
  expect(screen.getByText("The plan in use")).toBeTruthy();
});

it("has nothing to publish while the files are worked out", async () => {
  answers["/api/data"] = [200, { revision: 1, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: { ...batch, id: 2, state: "working", inUse: false }, published: [batch], working: true }];
  open("/data");
  expect(await screen.findByText("Nexus works the files out")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Publish/ })).toBeNull();
});

it("publishes what the preview shows, against the plan that was on the screen", async () => {
  answers["/api/data"] = [200, { revision: 1, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: { ...batch, id: 2, state: "ready", inUse: false, summary: { ...summary, against: { cutoff: "2030-01-10", conditions: summary.conditions, newlyShort: 1, noLongerShort: 0 } } }, published: [batch], working: true }];
  answers["/api/uploads/2/publish"] = [200, {}];
  open("/data");
  await userEvent.click(await screen.findByRole("button", { name: /^Publish the plan of/ }));
  await waitFor(() => {
    const sent = vi.mocked(fetch).mock.calls.find(([u]) => u === "/api/uploads/2/publish");
    expect(sent?.[1]?.body).toBe('{"revision":1}');
  });
});

it("lists what is to be put right in Odoo, the worst first", async () => {
  answers["/api/data"] = [200, { revision: 1, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: null, published: [{ ...batch, summary: { ...summary, findings: { bom_none: 293, no_quantity: 1, incoming_differs: 2 } } }], working: true }];
  open("/data");
  const table = await screen.findByRole("table", { name: "Findings in the files" });
  // Two that matter come before the many that do not, the larger of them first.
  expect(within(table).getAllByRole("row").slice(1).map((r) => /^[A-Z][^0-9]*/.exec(r.textContent ?? "")?.[0])).toEqual([
    "Deliveries and stock report differ", "Component without a quantity", "Component without a BoM line",
  ]);
});

it("T011: does not say that nothing is on its way when a delivery is only too small", async () => {
  answers["/api/materials/1"] = [200, detail];
  open("/materials?open=RM-1|KG");
  expect(await screen.findByText(/first order that needs it starts/i)).toBeTruthy();
  expect(screen.queryByText(/No delivery is open/)).toBeNull();
});

it("T011: speaks of the two reports only when the calculation held its advice back for that", async () => {
  answers["/api/materials/1"] = [200, { ...detail, control: 9, actions: [{ kind: "check", qty: null }], unread: 2 }];
  open("/materials?open=RM-1|KG");
  expect(await screen.findByText(/2 of its order lines/)).toBeTruthy();
  expect(screen.queryByText(/See in Odoo which is right/)).toBeNull();
  expect(screen.getByText(/the stock report says 9 is coming. No order of these months hangs on the difference/)).toBeTruthy();
});

/** Somebody else publishes while the page is open: whatever is asked with revision 1 is stale from then on. */
function publishedByAnother() {
  const before = vi.mocked(fetch).getMockImplementation()!;
  answers["/api/data"] = [200, { revision: 2, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: null, published: [batch], working: true }];
  answers["/api/revision"] = [200, { revision: 2 }];
  answers["/api/findings"] = [200, { total: 1, rows: [{ n: 1, role: "receipts", row: 8, ref: "", code: "RM-NEW", detail: "25" }] }];
  vi.mocked(fetch).mockImplementation(async (url, init) =>
    /revision=1\b/.test(String(url)) ? new Response(JSON.stringify({ code: "stale", message: "The plan changed." }), { status: 409 }) : before(url, init),
  );
}

it("T015: reads the plan again on the Data page when somebody else published", async () => {
  open("/data");
  const table = await screen.findByRole("table", { name: "Findings in the files" });
  publishedByAnother();
  await userEvent.click(within(table).getByText("Deliveries and stock report differ"));
  expect(await screen.findByText("RM-NEW")).toBeTruthy();
});

/** The new plan has one code more, so every place in the list has moved. */
const newPlan = { revision: 2, months, rows: [{ ...row, n: 1, code: "RM-0" }, { ...row, n: 2 }] };
const details = (n: number) => ({ ...detail, n, code: newPlan.rows[n - 1]!.code, name: `of the new plan, ${newPlan.rows[n - 1]!.code}` });

it("T015, T027: goes on with the same material when somebody else published", async () => {
  answers["/api/materials/1"] = [200, detail];
  open("/materials");
  await userEvent.click(await screen.findByText("RM-1"));
  expect(await screen.findByRole("heading", { name: "RM-1" })).toBeTruthy();
  publishedByAnother();
  answers["/api/materials"] = [200, newPlan];
  answers["/api/materials/1"] = [200, details(1)];
  answers["/api/materials/2"] = [200, details(2)];
  window.dispatchEvent(new Event("focus"));
  expect(await screen.findByText("of the new plan, RM-1")).toBeTruthy();
  expect(screen.queryByText("of the new plan, RM-0")).toBeNull();
});

it("T027: says so when the material of the address is not in the plan", async () => {
  open("/materials?open=GONE-1|KG");
  expect(await screen.findByText(/GONE-1.*is not in the plan in use/)).toBeTruthy();
});

it("T027: shows no old rows under a new period that could not be read", async () => {
  open("/materials");
  await screen.findByText("RM-1");
  answers["/api/materials"] = [500, { code: "fault", message: "Nexus could not do that. Try again." }];
  await choose(screen.getByRole("combobox", { name: "Period" }), "12");
  expect(await screen.findByText("The materials could not be read")).toBeTruthy();
  expect(screen.queryByText("RM-1")).toBeNull();
});

it("T016: writes to Excel exactly the rows that are on the screen, in their order", async () => {
  answers["/api/materials.xlsx"] = [200, {}];
  wants("waiting");
  open("/materials?view=all");
  const asked = () => JSON.parse(String(vi.mocked(fetch).mock.calls.filter(([u]) => u === "/api/materials.xlsx").at(-1)?.[1]?.body));
  await screen.findByText("RM-2");
  await userEvent.click(screen.getByTitle("Affected orders")); // the fewest first, as the person sorts it
  await userEvent.click(screen.getByRole("button", { name: /Excel|Export/ }));
  await waitFor(() => expect(asked()).toEqual({ revision: 1, months: 6, rows: [2, 1], shown: "All" }));
  await userEvent.click(screen.getByRole("button", { name: "Filter: Affected orders" }));
  await userEvent.click(within(await screen.findByRole("dialog")).getByRole("checkbox", { name: /^2/ }));
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByText("RM-2")).toBeNull());
  await userEvent.click(screen.getByRole("button", { name: /Excel|Export/ }));
  await waitFor(() => expect(asked()).toMatchObject({ rows: [1], shown: "All, Affected orders: 2" }));
});

it("T017: finds the same with Ctrl and K as on the page", async () => {
  open("/materials?view=all&q=plate 2");
  expect(await screen.findByText("RM-2")).toBeTruthy();
  expect(screen.queryByText("RM-1")).toBeNull();
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.type(await screen.findByRole("combobox", { name: /search/i }), "plate 2");
  expect(await screen.findByRole("option", { name: /RM-2/ })).toBeTruthy();
});

it("T097: a part of the path of a category finds its materials, in the list, in its Excel file and with Ctrl and K", async () => {
  const of = (n: number, category: string, name = "Plate") => ({ ...row, n, code: `RM-${n}`, name, category });
  answers["/api/materials"] = [200, { revision: 1, months, rows: [of(1, "Raw Material / Insulation / Paper"), of(2, "Raw Material / Wire"), of(3, "Consumables", "Insulation tape"), of(4, "Raw Material / Insulation")] }];
  answers["/api/materials.xlsx"] = [200, {}];
  const none = { total: 0, rows: [] };
  answers["/api/find"] = [200, { revision: 1, orders: none, salesLines: none, secs: none, purchaseOrders: none, suppliers: none, idle: none }];
  open("/materials?view=all");
  await screen.findByText("RM-2");
  await userEvent.type(screen.getByRole("searchbox", { name: "Search the materials" }), "material/insul");
  await waitFor(() => expect(screen.queryByText("RM-2")).toBeNull());
  for (const code of ["RM-1", "RM-4"]) expect(screen.getByText(code)).toBeTruthy();
  expect(screen.queryByText("RM-3")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: /Excel|Export/ }));
  const asked = () => JSON.parse(String(vi.mocked(fetch).mock.calls.filter(([u]) => u === "/api/materials.xlsx").at(-1)?.[1]?.body));
  await waitFor(() => expect(asked()).toMatchObject({ rows: [1, 4], shown: "All, “material/insul”" }));
  // With Ctrl and K those whose own name has the word come first: a category can hold hundreds.
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.type(await screen.findByRole("combobox", { name: /search/i }), "insul");
  await screen.findByRole("option", { name: /RM-1/ });
  expect(screen.getAllByRole("option").map((o) => /RM-\d/.exec(o.textContent)?.[0])).toEqual(["RM-3", "RM-1", "RM-4"]);
});

it("T097: a slash in a code or a size is searched as it stands, and one in the path with or without its spaces", () => {
  const of = (code: string, name: string, category = "Raw Material / Wire") => ({ code, name, category });
  const rows = [of("BOLT-12-5", "Bolt 2, 1 of 12"), of("RM/12/5", "Plate"), of("RM-41", "Elbow 1/2 in"), of("RM-42", "Paper", "Raw Material / Insulation")];
  const finds = (text: string) => nearest(text, rows).map((r) => r.code);
  expect(finds("12/5")).toEqual(["RM/12/5"]);
  expect(finds("elbow 1/2")).toEqual(["RM-41"]);
  expect(finds("1/2")).toEqual(["RM-41"]);
  for (const text of ["material/ins", "raw material / ins", "ins raw"]) expect(finds(text)).toEqual(["RM-42"]);
});

it("T017: opens the search on a phone with a press", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: /max-width/.test(query), media: query, addEventListener() {}, removeEventListener() {} }));
  open("/materials");
  await userEvent.click(await screen.findByRole("button", { name: /search/i }));
  expect(await screen.findByRole("dialog")).toBeTruthy();
  vi.unstubAllGlobals();
});

it("T025: a material that orders wait for stands in a tab, and is not called enough", async () => {
  answers["/api/materials"] = [200, { revision: 1, months, rows: [row, { ...row, n: 2, code: "RM-2", conditions: ["wait"], actions: [{ kind: "advance", qty: 5 }], shortFrom: null }, { ...row, n: 3, code: "RM-3", conditions: ["risk"], shortFrom: null }] }];
  open("/materials?view=wait");
  expect(await screen.findByText("RM-2")).toBeTruthy();
  expect(screen.getByText("RM-3")).toBeTruthy();
  expect(screen.getByRole("tab", { name: /Waits for a delivery.*2/ })).toBeTruthy();
});

it("T026: asks for a day that is still to come, or as soon as possible", async () => {
  const advance = { ...detail, actions: [{ kind: "advance", qty: 6 }], receipts: [
    { ...delivery, n: 1, po: "PO-1", late: 4, lateFor: "2030-02-03", askFor: "2030-02-02" },
    { ...delivery, n: 2, po: "PO-2", late: 2, lateFor: "2029-12-20", askFor: null },
  ] };
  answers["/api/materials/1"] = [200, advance];
  open("/materials?open=RM-1|KG");
  expect(await screen.findByText(/PO-1 by 2 Feb 2030/)).toBeTruthy();
  expect(screen.getByText(/PO-2 as soon as possible, for an order of 20 Dec 2029/)).toBeTruthy();
});

describe("T028: every sentence is true", () => {
  const show = async (change: object) => {
    answers["/api/materials/1"] = [200, { ...detail, ...change }];
    open("/materials?open=RM-1|KG");
    await screen.findByRole("heading", { name: "RM-1" });
  };
  it("names the delivery that is not counted before it says buy", async () => {
    await show({ receipts: [{ ...delivery, counted: false, whyNot: "not_ready", qty: 10, serves: 0, used: 0 }] });
    expect(screen.getByText(/10 KG is on PO-9, which is not Ready in Odoo. See that first/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "No delivery that counts" })).toBeTruthy();
    expect(screen.queryByText("No delivery is open")).toBeNull();
  });
  it("does not call a material enough when nobody can be sure", async () => {
    await show({ conditions: ["check"], shortFrom: null, actions: [{ kind: "check", qty: null }] });
    expect(screen.getByText(/Not certain/)).toBeTruthy();
    expect(screen.queryByText(/^Enough/)).toBeNull();
  });
  it("says through the end of the month, not until it", async () => {
    await show({ conditions: ["enough"], shortFrom: null, actions: [] });
    expect(screen.getByText(/Enough through the end of/)).toBeTruthy();
  });
  it("offers of a hold only what its release would really add", async () => {
    await show({ onHand: 5, held: 20, opening: 0, actions: [{ kind: "buy", qty: 40 }, { kind: "hold", qty: 3 }] });
    expect(screen.getByText(/If it is released, 5 KG more can be used at once. That covers 3 KG of what is missing/)).toBeTruthy();
  });
  it("does not speak of a plan in use when there is none", async () => {
    answers["/api/data"] = [200, { revision: 0, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: null, published: [], working: true }];
    open("/data");
    expect(await screen.findByText("Odoo files")).toBeTruthy();
    expect(screen.queryByText(/The plan in use stays/)).toBeNull();
  });
});

it("T029: keeps the chosen day and files when the files were refused", async () => {
  const at = (upload: unknown) => (answers["/api/data"] = [200, { revision: 1, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload, published: [batch], working: true }]);
  const mine = { ...batch, id: 2, inUse: false, cutoff: "2030-01-09" };
  at({ ...mine, state: "refused", problems: ["Row 7 has no code."] });
  answers["/api/uploads"] = [200, { id: 3 }];
  open("/data");
  await screen.findByText("Row 7 has no code.");
  const names = ["a.xlsx", "b.xlsx", "c.xlsx", "d.xlsx"];
  await userEvent.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, names.map((n) => new File(["x"], n)));
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Check the files" }).disabled).toBe(true); // the day is not said yet
  expect(screen.getByText("Choose the day too.")).toBeTruthy();
  await pickDay("5");
  at({ ...mine, state: "working", problems: [] });
  await userEvent.click(screen.getByRole("button", { name: "Check the files" }));
  expect(await screen.findByText("Nexus works the files out")).toBeTruthy();
  at({ ...mine, state: "refused", problems: ["Row 8 has no code."] });
  expect(await screen.findByText("Row 8 has no code.", undefined, { timeout: 4000 })).toBeTruthy();
  for (const n of names) expect(screen.getByText(n)).toBeTruthy();
  expect(screen.getByText(/^5 \w+ \d{4}$/)).toBeTruthy();
});

describe("T030: the table shows what the person came for", () => {
  it("T072: names what is to be done in the panel and in the filter, and has no column for it", async () => {
    const two = { ...row, actions: [{ kind: "confirm", qty: 40 }, { kind: "buy", qty: 5 }] };
    answers["/api/materials"] = [200, { revision: 1, months, rows: [two, { ...row, n: 2, code: "RM-2", actions: [{ kind: "hold", qty: 1 }] }] }];
    answers["/api/materials/1"] = [200, { ...detail, ...two, months: detail.months }];
    open("/materials?do=buy&open=RM-1|KG");
    const done = (await screen.findByRole("heading", { name: "What to do" })).closest("section")!;
    expect(within(done).getAllByRole("listitem").map((l) => l.querySelector(".hd-row")!.textContent)).toEqual(["Purchase required5 KG", "Late delivery40 KG"]);
    expect(screen.queryByRole("columnheader", { name: /What to do/ })).toBeNull();
    expect(screen.queryByText("RM-2")).toBeNull();
  });
  it("T072: has both columns that stand still and three whole months in sight on 1440, beside the open menu and a scroll bar", async () => {
    open("/materials");
    await screen.findByText("RM-1");
    const widths = [...document.querySelectorAll("col")].map((c) => parseFloat(c.style.width || c.style.inlineSize));
    expect(widths).toHaveLength(4 + 6 * 3);
    expect(widths.slice(0, 4 + 3 * 3).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1440 - 236 - 17);
  });
  it("puts the month it runs short beside the code on a phone", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("640px"), media: q, addEventListener() {}, removeEventListener() {} }));
    open("/materials");
    await screen.findByText("RM-1");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent).slice(0, 4)).toEqual(["Code", "Short", "Description", "On Hand"]);
    vi.unstubAllGlobals();
  });
  it("forgets the sorting of last time, and keeps the widths", async () => {
    localStorage.setItem("hadi.table.materials", JSON.stringify({ sort: [{ id: "code", desc: true }], filters: { short: ["x"] }, hidden: { uom: true }, order: [], widths: {}, page: 1 }));
    answers["/api/materials"] = [200, { revision: 1, months: ["2030-01-01"], rows: [row] }];
    open("/materials");
    expect(await screen.findByText(row.code)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /clear/i })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: /Unit/ })).toBeNull();
  });
});

describe("T031: the pages keep up with the person", () => {
  const at = (upload: unknown, revision = 1) => (answers["/api/data"] = [200, { revision, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload, published: [batch], working: true }]);
  const mine = { ...batch, id: 2, inUse: false, files: [], until: null };

  it("keeps every letter of fast typing, and follows the address", async () => {
    open("/materials?view=all");
    await screen.findByText("RM-1");
    const box = screen.getByRole<HTMLInputElement>("searchbox", { name: "Search the materials" });
    act(() => {
      for (const c of "plate 77") {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        set.call(box, box.value + c);
        box.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    expect(box.value).toBe("plate 77");
    expect(await screen.findByText("No material fits")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Take the filters off" }));
    await waitFor(() => expect(box.value).toBe(""));
  });
  it("tells wherever the person is that an upload is ready, and until when it waits", async () => {
    at({ ...mine, state: "working" });
    open("/materials");
    await screen.findByText("RM-1");
    at({ ...mine, state: "ready", until: "2030-01-12T09:40:00Z" });
    expect(await screen.findByText(/The new files are worked out/, undefined, { timeout: 4000 })).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: /Data.*1/ }));
    expect(await screen.findByText(/They wait until/)).toBeTruthy();
  });
  it("says why an upload is gone", async () => {
    at({ ...mine, state: "ready", until: "2020-01-12T09:40:00Z" });
    open("/data");
    await screen.findByRole("button", { name: /^Publish the plan of/ });
    at(null);
    fireEvent.focus(window);
    expect(await screen.findByText(/waited an hour/)).toBeTruthy();
  });
  it("lets a slow answer come in while it asks again and again", async () => {
    at({ ...mine, state: "working" });
    let asked = 0;
    const quick = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/data" && ++asked > 1) {
        at({ ...mine, state: "ready", until: "2030-01-12T09:40:00Z" });
        await new Promise((r) => setTimeout(r, 2200));
      }
      return quick(url);
    }));
    open("/data");
    expect(await screen.findByRole("button", { name: /^Publish the plan of/ }, { timeout: 5500 })).toBeTruthy();
  }, 8000);
  it("shows that it tries again", async () => {
    answers["/api/materials/1"] = [500, { code: "fault", message: "It broke." }];
    open("/materials?open=RM-1|KG");
    await screen.findByText("It broke.");
    answers["/api/materials/1"] = [200, detail];
    const quick = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (await new Promise((r) => setTimeout(r, 200)), quick(url))));
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(screen.queryByText("It broke.")).toBeNull();
    expect(await screen.findByRole("heading", { name: "What to do" })).toBeTruthy();
  });
  it("says that the search could not be done", async () => {
    open("/data");
    await screen.findByText("Odoo files");
    answers["/api/materials"] = [500, { code: "fault", message: "It broke." }];
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.keyboard("plate");
    expect(await screen.findByText(/The materials could not be searched/)).toBeTruthy();
  });
  it("keeps the newest of two files with one name, and says when there are too many", async () => {
    open("/data");
    await screen.findByText("Odoo files");
    const put = (...n: string[]) => userEvent.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, n.map((x) => new File(["x"], x)));
    await put("a.xlsx", "b.xlsx");
    await put("a.xlsx");
    expect(screen.getAllByText("a.xlsx")).toHaveLength(1);
    await put("c.xlsx", "d.xlsx", "e.xlsx", "f.xlsx");
    expect(screen.getByText(/Five files at most/)).toBeTruthy();
  });
  it("says why it asks for the password again", async () => {
    open("/materials");
    await screen.findByText("RM-1");
    answers["/api/me"] = [200, { csrf: "t", user: null }];
    answers["/api/revision"] = [403, { code: "sign_in", message: "Sign in first." }];
    fireEvent.focus(window);
    expect(await screen.findByText(/You were signed out/)).toBeTruthy();
  });
  it("goes back to the list once, and not to the closed material", async () => {
    answers["/api/materials/1"] = [200, detail];
    const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/data", "/materials"], initialIndex: 1 });
    render(<RouterProvider router={router} />);
    await userEvent.click(await screen.findByText("RM-1"));
    await screen.findByRole("heading", { name: "RM-1" });
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe("/data");
  });
});

it("T034: does not alarm over a material that is not in the stock file and that nobody asks for", async () => {
  answers["/api/materials/1"] = [200, { ...detail, fault: "no_stock", conditions: ["enough"], actions: [], shortFrom: null, waiting: 0, opening: null, onHand: null, needs: [], laterNeeds: 1 }];
  open("/materials?open=RM-1|KG");
  expect(await screen.findByText(/No order asks for it through the end of/)).toBeTruthy();
});

describe("T038: every page in every state", () => {
  const base = { revision: 1, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: null as unknown, published: [batch] as unknown[], working: true };
  const at = (change: Partial<typeof base>) => (answers["/api/data"] = [200, { ...base, ...change }]);
  const mine = { ...batch, id: 2, inUse: false, files: [], until: "2030-01-12T09:40:00Z" };
  const conditions = { short: 1, risk: 2, wait: 3, check: 4, enough: 5 };
  const cells = (table: HTMLElement) => within(table).getAllByRole("row").slice(1).map((r) => [...r.querySelectorAll("td, th")].map((c) => c.textContent));

  it("shows what was found in the new files before they are published, and the lines behind it", async () => {
    at({ upload: { ...mine, state: "ready", summary: { ...summary, findings: { no_components: 12, bom_none: 3 } } } });
    answers["/api/findings"] = [200, { total: 1, rows: [{ n: 1, role: "orders", row: 8, ref: "P/MO/1", code: "", detail: "Tank" }] }];
    open("/data");
    expect(await screen.findByRole("heading", { name: "What was found in the new files" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "What was found in the files" })).toBeNull();
    const table = screen.getByRole("table", { name: "Findings in the files" });
    expect(cells(table)[0]!.slice(0, 3)).toEqual(["Order without components", "12", "0"]);
    await userEvent.click(within(table).getByText("Order without components"));
    expect(await screen.findByText("P/MO/1")).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u) === "/api/findings?kind=no_components&upload=2")).toBe(true);
  });
  it("counts before publishing in the same groups as the tabs", async () => {
    at({ upload: { ...mine, state: "ready", summary: { ...summary, conditions, against: { cutoff: "2030-01-10", conditions: { ...conditions, wait: 0 }, newlyShort: 0, noLongerShort: 0 } } } });
    open("/data");
    expect(cells(await screen.findByRole("table", { name: "What changes" }))).toEqual([
      ["Runs short", "1", "1"], ["Waits for a delivery", "2", "5"], ["To check", "4", "4"], ["Enough", "5", "5"],
    ]);
  });
  it("speaks of the plan in use only when there is one", async () => {
    at({ revision: 0, published: [], upload: { ...mine, state: "ready" } });
    answers["/api/uploads/2/withdraw"] = [200, {}];
    open("/data");
    await userEvent.click(await screen.findByRole("button", { name: "Drop the upload" }));
    const asked = await screen.findByRole("alertdialog");
    expect(within(asked).queryByText(/The plan in use/)).toBeNull();
    await userEvent.click(within(asked).getByRole("button", { name: "Drop the upload" }));
    expect(await screen.findByText("The upload is dropped.")).toBeTruthy();
  });
  it.each([
    ["ready", { summary }, true],
    ["refused", { problems: ["Row 7: there is no quantity."] }, true],
    ["failed", { problems: ["The calculation stopped twice. Upload the files again."] }, true],
    ["waiting", {}, false], // the worker is silent
  ])("asks before an upload that is %s is deleted, and deletes nothing without a yes", async (state, more, working) => {
    at({ working, upload: { ...mine, state, ...more } });
    answers["/api/uploads/2/withdraw"] = [200, {}];
    const sent = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).endsWith("/withdraw")).length;
    open("/data");
    const drop = await screen.findByRole("button", { name: "Drop the upload" });
    await userEvent.click(drop);
    const asked = await screen.findByRole("alertdialog", { name: "Drop the upload?" });
    expect(within(asked).getByText(/are deleted and not published\..*upload them again\. The plan in use stays as it is\./)).toBeTruthy();
    expect(!!within(asked).queryByText(/put right/)).toBe(state === "refused");
    await userEvent.click(within(asked).getByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await userEvent.click(drop);
    await screen.findByRole("alertdialog");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(sent()).toBe(0);
    await userEvent.click(drop);
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Drop the upload" }));
    expect(await screen.findByText("The upload is dropped. The plan in use did not change.")).toBeTruthy();
    expect(sent()).toBe(1);
  });
  it("does not send somebody who only reads to the upload, and leaves no page empty", async () => {
    answers["/api/me"] = [200, { csrf: "t", user: { ...user, mayPublish: false } }];
    at({ revision: 0, published: [], upload: { ...mine, state: "working" } });
    open("/materials");
    expect(await screen.findByText("No plan yet")).toBeTruthy();
    expect(screen.queryByText("Upload the Odoo files")).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: /Data/ }));
    expect(await screen.findByText(/There is no plan yet. It shows here/)).toBeTruthy();
  });
  it("promises nothing while the worker is silent", async () => {
    at({ working: false, upload: { ...mine, state: "waiting" } });
    open("/data");
    expect(await screen.findByText(/does not answer: tell whoever/)).toBeTruthy();
    expect(screen.queryByText(/less than a minute/)).toBeNull();
  });
  it("says that somebody else changed the plan, whichever page finds it first, and not what the person did", async () => {
    at({ upload: { ...mine, state: "ready" } });
    answers["/api/uploads/2/publish"] = [200, { revision: 2 }];
    open("/data");
    const button = await screen.findByRole("button", { name: /^Publish the plan of/ });
    at({ revision: 2 });
    await userEvent.click(button);
    expect(await screen.findByText("The new plan is in use.")).toBeTruthy();
    expect(screen.queryByText(/Somebody changed/)).toBeNull();
    cleanup();
    at({ upload: { ...mine, state: "ready" } });
    open("/data");
    await screen.findByRole("button", { name: /^Publish the plan of/ });
    at({ revision: 2 });
    fireEvent.focus(window);
    expect(await screen.findByText(/Somebody changed the plan in use/)).toBeTruthy();
  });
  it("says that Nexus does not answer, and when it does again", async () => {
    open("/materials");
    await screen.findByText("RM-1");
    const quick = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    fireEvent.focus(window);
    expect(await screen.findByText(/What you see stays, and may be old/)).toBeTruthy();
    vi.stubGlobal("fetch", quick);
    answers["/api/revision"] = [200, { revision: 1, today: "2030-01-12" }];
    fireEvent.focus(window);
    expect(await screen.findByText("Nexus answers again.")).toBeTruthy();
  });
  it("keeps the chosen files and the day over a look at another page", async () => {
    open("/data");
    await screen.findByText("Odoo files");
    await userEvent.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, ["a.xlsx", "b.xlsx", "c.xlsx"].map((n) => new File(["x"], n)));
    expect(screen.getByText("One more file is needed.")).toBeTruthy();
    await pickDay("5");
    await userEvent.click(screen.getByRole("link", { name: "Material Explorer" }));
    await screen.findByText("RM-1");
    at({ today: "2030-01-13" });
    answers["/api/revision"] = [200, { revision: 1, today: "2030-01-13" }];
    fireEvent.focus(window);
    await userEvent.click(screen.getByRole("link", { name: /Data/ }));
    expect(await screen.findByText("b.xlsx")).toBeTruthy();
    expect(screen.getByText(/^5 \w+ \d{4}$/)).toBeTruthy();
  });
  it("names a file that was saved again, and lets the new one take its place", async () => {
    open("/data");
    await screen.findByText("Odoo files");
    const input = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const old = new File(["x"], "stock.xlsx");
    const others = ["a.xlsx", "b.xlsx", "c.xlsx"].map((n) => new File(["x"], n));
    await userEvent.upload(input(), [...others, old]);
    old.slice = () => ({ arrayBuffer: () => Promise.reject(new DOMException("changed", "NotReadableError")) }) as unknown as Blob;
    await userEvent.upload(input(), new File(["put right"], "stock.xlsx")); // chosen once more by itself
    await waitFor(() => expect(screen.getAllByText("stock.xlsx")).toHaveLength(1));
    cleanup();
    open("/data");
    await screen.findByText("Odoo files");
    await userEvent.upload(input(), [...others, old]);
    await pickDay("5");
    await userEvent.click(screen.getByRole("button", { name: "Check the files" }));
    expect(await screen.findByText("stock.xlsx was saved again after you chose it. Choose it once more.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("stock.xlsx")).toBeNull());
    expect(screen.getByText("a.xlsx")).toBeTruthy();
  });
  it("says of each empty view what it means", async () => {
    answers["/api/materials"] = [200, { revision: 1, months, rows: [] }];
    for (const [view, says] of [["short", "Nothing runs short in 6 months"], ["wait", "Nothing waits for a delivery in 6 months"], ["check", "Nothing has to be checked"], ["all", "No open order asks for a material"]] as const) {
      open(`/materials?view=${view}`);
      expect(await screen.findByText(says)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Take the filters off" })).toBeNull();
      cleanup();
    }
  });
  it("shows a filter that is on, also when no material has it any more", async () => {
    open("/materials?view=all&category=OLD");
    expect(await screen.findByText("No material fits")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("combobox", { name: "Category" }).value).toBe("OLD");
  });
  it("tells one code in two units apart in the search, and keeps the period", async () => {
    answers["/api/materials"] = [200, { revision: 1, months, rows: [row, { ...row, n: 2, uom: "M" }] }];
    answers["/api/materials/2"] = [200, { ...detail, n: 2, uom: "M" }];
    const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/materials?months=12"] });
    render(<RouterProvider router={router} />);
    await screen.findAllByText("RM-1");
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(await screen.findByRole("combobox", { name: /search/i }), "plate");
    expect(await screen.findByRole("option", { name: /RM-1.*in KG/ })).toBeTruthy();
    await userEvent.click(screen.getByRole("option", { name: /RM-1.*in M$/ }));
    await waitFor(() => expect(router.state.location.search).toContain("months=12"));
  });
  it("writes one Excel file for two quick presses", async () => {
    open("/materials");
    await screen.findByText("RM-1");
    const quick = globalThis.fetch;
    const slow = vi.fn(async (url: string) => (await new Promise((r) => setTimeout(r, 150)), quick(url)));
    vi.stubGlobal("fetch", slow);
    const button = screen.getByRole("button", { name: /Excel|Export/ });
    await userEvent.dblClick(button);
    expect(slow.mock.calls.filter(([u]) => u === "/api/materials.xlsx")).toHaveLength(1);
  });
  it("answers in words when something else answers in place of Nexus", async () => {
    answers["/api/me"] = [200, { csrf: "t", user: null }];
    open("/");
    await userEvent.type(await screen.findByLabelText(/name/i), "ann");
    await userEvent.type(document.querySelector('input[type="password"]')!, "x");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 200 })));
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByText(/Nexus does not answer/)).toBeTruthy();
    expect(screen.queryByText(/JSON|Unexpected/)).toBeNull();
  });
  it("says it when the proxy holds a whole network back, and what Nexus itself says when it is Nexus", async () => {
    answers["/api/me"] = [200, { csrf: "t", user: null }];
    open("/");
    await userEvent.type(await screen.findByLabelText(/name/i), "ann");
    await userEvent.type(document.querySelector('input[type="password"]')!, "x");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Too Many Requests", { status: 429 })));
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByText(/Too many requests came from your network/)).toBeTruthy();
    const own = JSON.stringify({ code: "wait", message: "Too many tries for this name." });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(own, { status: 429, headers: { "Content-Type": "application/json" } })));
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByText(/Too many tries for this name/)).toBeTruthy();
  });
  it("says how much of a late delivery the orders use, and asks about one that nobody needs yet", async () => {
    const late = { ...delivery, scheduled: "2029-12-20", usable: null, overdue: true, daysOverdue: 21, qty: 20 };
    answers["/api/materials/1"] = [200, { ...detail, actions: [{ kind: "confirm", qty: 12 }], receipts: [{ ...late, used: 12 }, { ...late, n: 10, po: "PO-10", used: 0, serves: 0 }] }];
    open("/materials?open=RM-1|KG");
    expect(await screen.findByText(/PO-9: 20 KG was due.*The orders of these months use 12 KG of it/)).toBeTruthy();
    expect(screen.getByText(/PO-10: 20 KG was due.*No order of these months needs it yet/)).toBeTruthy();
  });
  it("shows a dash and not a zero for what is not known", async () => {
    answers["/api/materials/1"] = [200, { ...detail, waiting: null, unread: 1, conditions: ["check"], shortFrom: null, lowest: null, actions: [{ kind: "check", qty: null }], needs: [], months: detail.months.map((m) => ({ ...m, demand: null, closing: null, gap: null })) }];
    open("/materials?open=RM-1|KG");
    expect(await screen.findByText(/None of the order lines that ask for it can be read/)).toBeTruthy();
    expect(screen.getByText("1 of its order lines has no quantity, unit, category or start date.")).toBeTruthy();
    expect(cells(screen.getByRole("table", { name: "RM-1 month by month" }))[0]!.slice(1)).toEqual(["—", "0", "—"]);
  });
  it.each([[4, false], [5, true]])("P11: files of %i days ago are called old: %s", async (days, old) => {
    at({ today: `2030-01-${10 + days}` });
    open("/materials");
    await screen.findByText("RM-1");
    const line = document.querySelector(".nx-plan")!;
    expect([line.getAttribute("data-tone"), / days old/.test(line.textContent)]).toEqual([old ? "warning" : null, old]);
  });
});

describe("Review 1", () => {
  const at = (data: object) => (answers["/api/data"] = [200, { revision: 1, today: "2030-01-12", staleAfter: 4, defaultMonths: 6, upload: null, published: [batch], working: true, ...data }]);
  const mine = { ...batch, id: 2, inUse: false, summary: { ...summary, against: { cutoff: "2030-01-10", conditions: summary.conditions, newlyShort: 0, noLongerShort: 0 } } };

  it("T048: says in the cell that a balance hangs on a late delivery", async () => {
    answers["/api/materials"] = [200, { revision: 1, months, rows: [{ ...row, balances: [10, 3, -40, -40, -40, -40], hangs: [false, true, false, false, false, false] }] }];
    answers["/api/materials/1"] = [200, { ...detail, months: detail.months.map((m, i) => ({ ...m, hangs: i === 1, credit: 6 })) }];
    open("/materials?open=RM-1|KG");
    const said = await screen.findAllByText("if it comes");
    expect(said[0]!.parentElement!.textContent).toBe("3if it comes");
    await waitFor(() => expect(screen.getAllByText("if it comes")).toHaveLength(2)); // in the list, and in the panel
  });
  it("T048: whoever may upload finds the way from old data to the upload", async () => {
    at({ today: "2030-01-15" });
    open("/materials");
    expect((await screen.findByRole("link", { name: "Upload" })).getAttribute("href")).toBe("/data");
    cleanup();
    at({ today: "2030-01-14" }); // four days: not old yet
    open("/materials");
    await screen.findByText("RM-1");
    expect(screen.queryByRole("link", { name: "Upload" })).toBeNull();
  });
  it("T044: names a delivery in another unit before it says buy", async () => {
    answers["/api/materials/1"] = [200, { ...detail, receipts: [{ ...delivery, counted: false, whyNot: "unit", uom: "M", serves: 0, used: 0 }] }];
    open("/materials?open=RM-1|KG");
    expect(await screen.findByText("4 M is on PO-9, which is in another unit. See that first.")).toBeTruthy();
    expect(screen.queryByText("No delivery is open")).toBeNull();
    expect(screen.getByText("PO-9, 4 M")).toBeTruthy();
  });
  it("T046: a balance is the last line of its own sum", async () => {
    answers["/api/materials/1"] = [200, { ...detail, months: detail.months.map((m) => ({ ...m, gap: 5 })) }];
    open("/materials?open=RM-1|KG");
    const table = await screen.findByRole("table", { name: /month by month/ });
    await userEvent.click(within(table).getAllByRole("button", { name: "−40" })[0]!);
    const card = await screen.findByRole("dialog");
    expect(within(card).getByText(/still miss 5/)).toBeTruthy();
    expect([...card.querySelectorAll("dt, li, tr")].at(-1)?.textContent).toMatch(/^Balance/);
  });
  it("T045: says whose files wait, and hears when somebody else's took their place", async () => {
    at({ upload: { ...mine, state: "ready", until: "2030-01-12T09:00:00Z" } });
    open("/data");
    expect(await screen.findByText(/Ann Planner uploaded them/)).toBeTruthy();
    at({ upload: { ...mine, id: 3, state: "ready", uploadedBy: "Omar", until: "2030-01-12T09:30:00Z" } });
    answers["/api/revision"] = [200, { revision: 1, today: "2030-01-13" }];
    fireEvent.focus(window);
    expect(await screen.findByText(/^Omar uploaded other files/)).toBeTruthy();
    expect(await screen.findByText(/Omar uploaded them/)).toBeTruthy();
  });
  const his = { ...mine, state: "ready", mine: false, uploadedBy: "Omar", cutoff: "2030-01-11", summary: {}, files: undefined, until: "2030-01-12T09:30:00Z" };
  it("p5: a preview of somebody else says whose it is and until when, offers neither to publish nor to drop it, and leaves the way to upload", async () => {
    at({ upload: his });
    answers["/api/uploads"] = [409, { code: "theirs", message: "Omar uploaded files in the meantime." }];
    open("/data");
    const said = await screen.findByText(/^Omar uploaded the files of 11 Jan 2030/);
    expect(said.textContent).toMatch(/Only Omar sees what they change, and can publish or drop them\. They wait until .*Files that you upload take their place\./);
    for (const name of [/^Publish the plan of/, "Drop the upload"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("heading", { name: "What was found in the new files" })).toBeNull();
    expect(screen.getByRole("link", { name: /Data/ }).textContent).not.toContain("1"); // there is nothing for this person to do
    // The files go with the upload that this page showed, so that they never take the place of one it did not.
    await userEvent.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, ["a.xlsx", "b.xlsx", "c.xlsx", "d.xlsx"].map((n) => new File(["x"], n)));
    await pickDay("5");
    await userEvent.click(screen.getByRole("button", { name: "Check the files" }));
    expect(await screen.findByText("Omar uploaded files in the meantime.")).toBeTruthy();
    const [, sent] = vi.mocked(fetch).mock.calls.find(([u]) => String(u) === "/api/uploads")!;
    expect((sent!.body as FormData).get("instead")).toBe("2");
    expect(screen.getByText("a.xlsx")).toBeTruthy(); // nothing has to be chosen again
  });
  it("p5: nobody is called to publish the files of somebody else, wherever they are", async () => {
    at({ upload: { ...his, state: "working" } });
    open("/materials");
    await screen.findByText("RM-1");
    at({ upload: his });
    await new Promise((r) => setTimeout(r, 1800));
    expect(vi.mocked(fetch).mock.calls.filter(([u]) => String(u) === "/api/data").length).toBeGreaterThan(1);
    expect(screen.queryByText(/The new files are worked out/)).toBeNull();
    at({ upload: { ...his, state: "working" } });
    cleanup();
    open("/data");
    expect(await screen.findByText("Nexus works out the files of Omar")).toBeTruthy();
  });
  it("T045: a refusal has the focus, and goes when the plan it speaks of has gone", async () => {
    at({ upload: { ...mine, state: "ready", until: "2030-01-12T09:00:00Z" } });
    answers["/api/uploads/2/publish"] = [409, { code: "gone", message: "This upload no longer waits." }];
    open("/data");
    await userEvent.click(await screen.findByRole("button", { name: /^Publish the plan of/ }));
    const said = await screen.findByText("This upload no longer waits.");
    expect(document.activeElement?.contains(said)).toBe(true);
    at({ revision: 2 });
    answers["/api/revision"] = [200, { revision: 2, today: "2030-01-12" }];
    fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByText("This upload no longer waits.")).toBeNull());
  });
  it("T046: no tick of the plan before hides what is new in this one", async () => {
    wants("waiting");
    open("/materials?view=all");
    await screen.findByText("RM-2");
    await userEvent.click(screen.getByRole("button", { name: "Filter: Affected orders" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("checkbox", { name: /^2/ }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("RM-2")).toBeNull());
    at({ revision: 2 });
    answers["/api/revision"] = [200, { revision: 2, today: "2030-01-12" }];
    fireEvent.focus(window);
    expect(await screen.findByText("RM-2")).toBeTruthy();
  });
  it("T046: the page of the first password has the mark, and a way out", async () => {
    answers["/api/me"] = [200, { csrf: "t", user: { ...user, mustChange: true } }];
    answers["/api/sign-out"] = [200, { csrf: "t", user: null }];
    open("/materials");
    await screen.findByText("Choose your own password");
    expect(screen.getByRole("img", { name: "Nexus" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it("T049: the empty value of a column goes into the notes of the Excel file as a dash", async () => {
    answers["/api/materials.xlsx"] = [200, {}];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
    wants("short");
    open("/materials?view=all");
    await screen.findByText("RM-2");
    await userEvent.click(screen.getByRole("button", { name: "Filter: Short from" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("checkbox", { name: /^—/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    const sent = await waitFor(() => vi.mocked(fetch).mock.calls.find(([url]) => url === "/api/materials.xlsx")!);
    expect(JSON.parse(String(sent[1]!.body))).toMatchObject({ rows: [2], shown: "All, Short from: —" });
  });
  it("T049: a refusal to publish stays while the files are compared once more, and nobody is told twice", async () => {
    const until = "2030-01-12T09:00:00Z";
    at({ upload: { ...mine, state: "ready", until } });
    answers["/api/uploads/2/publish"] = [409, { code: "compare", message: "Another plan came into use." }];
    open("/data");
    await userEvent.click(await screen.findByRole("button", { name: /^Publish the plan of/ }));
    await screen.findByText("Another plan came into use.");
    at({ upload: { ...mine, state: "waiting" } });
    answers["/api/revision"] = [200, { revision: 1, today: "2030-01-13" }];
    fireEvent.focus(window);
    await screen.findByText("Nexus works the files out");
    at({ upload: { ...mine, state: "ready", until } });
    fireEvent.focus(window);
    await screen.findByRole("button", { name: /^Publish the plan of/ });
    expect(screen.getByText("Another plan came into use.")).toBeTruthy();
    expect(screen.queryByText(/new files are worked out/)).toBeNull();
  });
  it("T049: the findings close with the upload they stand in, whoever drops it", async () => {
    at({ published: [], upload: { ...mine, state: "ready", until: "2030-01-12T09:00:00Z" } });
    answers["/api/findings"] = [200, { total: 1, rows: [{ n: 1, role: "stock", row: 2, ref: "", code: "RM-1", detail: "4" }] }];
    open("/data");
    await userEvent.click(await screen.findByText("Deliveries and stock report differ"));
    await screen.findByText("Stock on hand", { selector: "[role=complementary] *, aside *" }).catch(() => undefined);
    expect(await screen.findByRole("button", { name: /close/i })).toBeTruthy();
    at({ published: [], upload: null });
    answers["/api/revision"] = [200, { revision: 1, today: "2030-01-13" }];
    fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByRole("button", { name: /close/i })).toBeNull());
    expect(screen.queryByText("The findings could not be read")).toBeNull();
  });
  it("T049: the day is asked again when all files are other ones, and a name chosen twice is said", async () => {
    open("/data");
    const box = (await screen.findByLabelText(/Odoo files/)) as HTMLInputElement;
    const file = (name: string, text: string) => new File([text], name);
    await userEvent.upload(box, [file("a.xlsx", "1"), file("b.xlsx", "1")]);
    await pickDay("10");
    expect(screen.queryByText("Choose a date")).toBeNull();
    await userEvent.upload(box, [file("a.xlsx", "22")]);
    expect(screen.getByText(/a\.xlsx was there already/)).toBeTruthy();
    expect(screen.queryByText("Choose a date")).toBeNull(); // one was put right: the day still holds
    await userEvent.upload(box, [file("a.xlsx", "333"), file("b.xlsx", "333")]);
    expect(screen.getByText("Choose a date")).toBeTruthy();
  });
  it("T049: on another page nobody hears of a comparison as if it were a new upload", async () => {
    const until = "2030-01-12T09:00:00Z";
    at({ upload: { ...mine, state: "ready", until } });
    open("/materials"); // the preview was ready before this page was opened
    await screen.findByText("RM-1");
    at({ upload: { ...mine, state: "waiting" } });
    answers["/api/revision"] = [200, { revision: 1, today: "2030-01-13" }];
    fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByText("1", { selector: "nav *" })).toBeNull());
    at({ upload: { ...mine, state: "ready", until } });
    fireEvent.focus(window);
    await screen.findByText("1", { selector: "nav *" });
    await new Promise((r) => setTimeout(r, 150)); // a message comes a moment after the count
    expect(screen.queryByText(/new files are worked out/)).toBeNull();
  });
  it("T049: with a plan in use too, the findings and their filter end with the files", async () => {
    at({ upload: { ...mine, state: "ready", until: "2030-01-12T09:00:00Z" } });
    answers["/api/findings"] = [200, { total: 1, rows: [{ n: 1, role: "stock", row: 2, ref: "", code: "RM-1", detail: "4" }] }];
    open("/data");
    await userEvent.click(await screen.findByText("Deliveries and stock report differ"));
    expect(await screen.findByRole("button", { name: /close/i })).toBeTruthy();
    at({ upload: null });
    answers["/api/revision"] = [200, { revision: 1, today: "2030-01-13" }];
    fireEvent.focus(window);
    await screen.findByText("What was found in the files");
    expect(screen.queryByRole("button", { name: /close/i })).toBeNull();
  });
});
