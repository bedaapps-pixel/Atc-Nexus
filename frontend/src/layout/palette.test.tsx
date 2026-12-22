import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePanel } from "@/features/planning/panel";
import { forgetViewedRevision } from "@/lib/revision";
import { useUi } from "@/theme/theme";
import { engineer, mockFetch, renderApp } from "@/test/utils";

const active = {
  revision: 4, changed_at: "2026-12-16T08:00:00Z", exclusions: { applied: 2, wanted: 2 },
  batch: { id: 9, publication: 3, snapshot_date: "2026-12-16", published_at: "2026-12-16T08:00:00Z", published_by: "Eng One", rule_version: "1", files: [], summary: {} },
};
const groups = [
  { kind: "material", more: true, results: [{ code: "CU/1", uom: "KG", note: "Copper" }] },
  { kind: "order", more: false, results: [{ ref: "P/MO/1", note: "Transformer" }] },
  { kind: "po", more: false, results: [{ ref: "PO-1", note: "2 open receipt lines" }] },
];
const order = { ref: "P/MO/1", product: "Transformer", product_group: null, sec_item: null, sec_source: "Unassigned", so_line: null, order_qty: "1", product_uom: "PC", start: "2026-12-10", state: "Confirmed", status: "uncovered_shortage", reasons: [], blockers: [{ code: "CU/1", uom: "KG", name: "Copper", status: "uncovered_shortage" }], blocker_count: 1, issue_count: 0, ready_date: null, days_late: null, awaiting_confirmation: false, overlap_review: false, excluded_codes: [], children: [], parent: null };
const missing = { code: "CU/1", uom: "KG", name: "Copper", status: "uncovered_shortage", kind: "shortage", required: "30", missing: "12.5", expected: null, reasons: ["No supply covers it"] };

function serve() {
  let favorites = [{ id: 1, kind: "material", key: "OIL", uom: "L", label: "OIL", note: "Oil", status: null, available: true }, { id: 2, kind: "order", key: "GONE", uom: "", label: "GONE", note: "", status: null, available: false }];
  return mockFetch((url, init) => {
    const [path, query] = url.replace("/api/v1", "").split("?") as [string, string | undefined];
    const q = new URLSearchParams(query);
    if (path === "/favorites/" && init?.method === "PUT") {
      const { on, ...f } = JSON.parse(init.body as string);
      favorites = on ? [...favorites, { ...f, uom: f.uom ?? "", id: 9, label: f.key, note: "", status: null, available: true }] : favorites.filter((x) => x.key !== f.key);
    }
    const bodies: Record<string, unknown> = {
      "/auth/me": engineer, "/snapshots/active": active, "/notifications/": { unread: 0, results: [] }, "/favorites/": { results: favorites },
      "/plan/search": { groups: q.get("q") === "p/mo" ? groups : [] },
      "/plan/orders": { count: 1, status_counts: { uncovered_shortage: 1 }, results: [q.get("one_blocker") ? { ...order, last_missing: missing } : order] },
      "/plan/order": { ...order, warnings: [], end: null, bom: null, source: null, row: 2, lines: [], issues: [], other_components: [], linked: [], overlap_with: [] },
      "/plan/facets": { categories: [], uoms: [], groups: [], sec_items: [], states: [], suppliers: [] },
    };
    return path in bodies ? { status: 200, body: bodies[path] } : undefined;
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  forgetViewedRevision();
  localStorage.clear();
  usePanel.setState({ stack: [], wide: false });
  useUi.setState({ paletteOpen: false });
});

describe("Ctrl+K", () => {
  it("offers favorites and quick filters, then groups the records that match", async () => {
    serve();
    const { router } = renderApp("/settings");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Settings" });
    await user.keyboard("{Control>}k{/Control}");
    const box = await screen.findByRole("combobox", { name: "Search" });
    const starred = await screen.findByRole("group", { name: "Favorites" });
    expect(within(starred).getAllByRole("option")).toHaveLength(1); // not the one missing from the data
    expect(within(screen.getByRole("group", { name: "Quick filters" })).getAllByRole("option")).toHaveLength(8);
    await user.type(box, "p/mo");
    expect(await screen.findByRole("group", { name: "Materials" })).toHaveTextContent("More match");
    expect(screen.queryByRole("group", { name: "Pages" })).toBeNull();
    await user.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/mo-readiness"));
    expect(await screen.findByRole("dialog", { name: "P/MO/1" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("?last=11&search=P%2FMO%2F1");
  });

  it("opens with the same key on an Arabic layout and from the menu", async () => {
    serve();
    renderApp("/settings");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Settings" });
    fireEvent.keyDown(document.body, { key: "ن", code: "KeyK", ctrlKey: true });
    expect(await screen.findByRole("combobox", { name: "Search" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "Search" })).toBeNull());
    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByRole("combobox", { name: "Search" })).toBeInTheDocument();
  });

  it("says when nothing matches", async () => {
    serve();
    renderApp("/settings");
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Settings" });
    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox", { name: "Search" }), "zzzz");
    expect(await screen.findByText("No matches")).toBeInTheDocument();
  });
});

describe("Favorites and last missing material", () => {
  it("stars an order from its panel", async () => {
    const calls = serve();
    renderApp("/mo-readiness?open=order:P/MO/1");
    const user = userEvent.setup();
    const star = await screen.findByRole("button", { name: "Favorite P/MO/1" });
    await waitFor(() => expect(star).toBeEnabled());
    expect(star).toHaveAttribute("aria-pressed", "false");
    await user.click(star);
    await waitFor(() => expect(star).toHaveAttribute("aria-pressed", "true"));
    expect(calls.filter((c) => c.init?.method === "PUT").map((c) => JSON.parse(c.init!.body as string))).toEqual([{ kind: "order", key: "P/MO/1", on: true }]);
  });

  it("shows the remaining material with its quantities and reason", async () => {
    serve();
    renderApp("/mo-readiness?one_blocker=1");
    const row = (await screen.findByRole("button", { name: "P/MO/1" })).closest("tr") ?? screen.getAllByRole("row")[1]!;
    expect(row).toHaveTextContent("CU/1");
    expect(row).toHaveTextContent("Shortage");
    expect(row).toHaveTextContent("12.5");
    expect(row).toHaveTextContent("No supply covers it");
  });
});
