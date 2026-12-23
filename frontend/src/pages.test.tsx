import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { lookFaults } from "hadi-ui";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { look } from "./look";
import { inList, quantity } from "./quantity";

const user = { name: "ann", fullName: "Ann Planner", mustChange: false, mayPublish: true };
const summary = { orders: 3, materials: 2, receipts: 1, overdue: 0, conditions: { short: 1, risk: 0, check: 0, enough: 1 }, findings: { incoming_differs: 2 }, against: null };
const batch = { id: 1, state: "published", cutoff: "2030-01-10", uploadedBy: "Ann", uploadedAt: "2030-01-10T08:00:00Z", publishedBy: "Ann", publishedAt: "2030-01-10T08:05:00Z", inUse: true, problems: [], summary, files: [] };
const row = { n: 1, code: "RM-1", uom: "KG", name: "Plate", category: "RAW", fault: "", conditions: ["short"], actions: [{ kind: "buy", qty: 40 }], shortFrom: "2030-02-01", waiting: 2, onHand: 10, held: 0, opening: 10, balances: [10, -40, -40, -40, -40, -40] };
const months = ["2030-01-01", "2030-02-01", "2030-03-01", "2030-04-01", "2030-05-01", "2030-06-01"];

let answers: Record<string, [number, unknown]>;
beforeEach(() => {
  localStorage.clear();
  answers = {
    "/api/me": [200, { csrf: "t", user }],
    "/api/data": [200, { revision: 1, today: "2030-01-12", upload: null, published: [batch], working: true }],
    "/api/materials": [200, { revision: 1, cutoff: "2030-01-10", publishedAt: batch.publishedAt, months, rows: [row, { ...row, n: 2, code: "RM-2", conditions: ["enough"], actions: [], shortFrom: null, waiting: 0, balances: [5, 5, 5, 5, 5, 5] }] }],
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const [status, body] = answers[url.split("?")[0]!] ?? [404, { code: "missing", message: "Not there." }];
    return new Response(JSON.stringify(body), { status });
  }));
});
const open = (at: string) => render(<MemoryRouter initialEntries={[at]}><App /></MemoryRouter>);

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
  open("/");
  expect(await screen.findByText("RM-1")).toBeTruthy();
  expect(screen.queryByText("RM-2")).toBeNull();
  expect(screen.getByText("Buy 40")).toBeTruthy();
  await userEvent.click(screen.getByRole("tab", { name: /All/ }));
  expect(await screen.findByText("RM-2")).toBeTruthy();
});

it("sends whoever has no plan to the upload", async () => {
  answers["/api/data"] = [200, { revision: 0, today: "2030-01-12", upload: null, published: [], working: true }];
  open("/materials");
  expect(await screen.findByText("Upload the Odoo files")).toBeTruthy();
});

it("shows why files were refused, and keeps the plan in use in sight", async () => {
  answers["/api/data"] = [200, { revision: 1, today: "2030-01-12", upload: { ...batch, id: 2, state: "refused", inUse: false, problems: ["Row 7 has no code."] }, published: [batch], working: true }];
  open("/data");
  expect(await screen.findByText("Row 7 has no code.")).toBeTruthy();
  expect(screen.getByText("The plan in use")).toBeTruthy();
});

it("publishes only after the preview, with the plan that was on the screen", async () => {
  answers["/api/data"] = [200, { revision: 1, today: "2030-01-12", upload: { ...batch, id: 2, state: "ready", inUse: false, summary: { ...summary, against: { cutoff: "2030-01-10", conditions: summary.conditions, newlyShort: 1, noLongerShort: 0, newMaterials: 0, goneMaterials: 0 } } }, published: [batch], working: true }];
  answers["/api/uploads/2/publish"] = [200, {}];
  open("/data");
  await userEvent.click(await screen.findByRole("button", { name: "Publish the new plan" }));
  await waitFor(() => {
    const sent = vi.mocked(fetch).mock.calls.find(([u]) => u === "/api/uploads/2/publish");
    expect(sent?.[1]?.body).toBe('{"revision":1}');
  });
});

it("lists what is to be put right in Odoo, the worst first", async () => {
  open("/data");
  const table = await screen.findByRole("table", { name: "Findings in the files" });
  expect(within(table).getByText("Receipts and stock report differ")).toBeTruthy();
});
