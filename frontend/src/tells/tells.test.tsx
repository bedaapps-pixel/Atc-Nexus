/** The cards over figures and names: what they say adds up to what the page says, and they are found where they belong. */
import { cleanup, render, screen } from "@testing-library/react";
import { createFormat, HadiProvider } from "hadi-ui";
import { afterEach, describe, expect, it } from "vitest";
import type { ActionRow, Delivery } from "../api/buying";
import type { Figures, MaterialRow, PeriodRow, ReceiptLine } from "../api/materials";
import type { OrderLine } from "../api/orders";
import { materialAnswers } from "../made/materials";
import { quantity } from "../quantity";
import { COLUMNS } from "../words/buying";
import { STATE } from "../words/orders";
import { CARD, HEAD, SAID } from "../words/tells";
import { MONTH } from "../words/plan";
import { ofAction } from "./buying";
import { Card } from "./Card";
import { ofDelivery, ofLine, ofReceipt } from "./deliveries";
import { headOf, ofColumn, ofMonth, rowOf, wholeMonths, type Over } from "./figures";
import { subjectOf } from "./Tells";
import { ofMaterial } from "./things";
import { isThing, telling, type Told } from "./told";

const format = createFormat("en-GB", "latn");
afterEach(cleanup);
const plain = (s: string) => s.replace("\u00a0", " ");
const sum = (of: { qty: number }[]) => of.reduce((all, x) => all + x.qty, 0);

/** Each period of a row, under the heads that the list writes. */
function agree(r: Figures, over: Over) {
  over.periods.forEach((t, i) => {
    const head = (what: string) => (over.by === "month" ? `${what} ${plain(headOf(t, "month", format))}` : plain(headOf(t, over.by, format)));
    const balance = ofColumn(r, head("Balance"), over, format)!;
    expect(balance.value!.text).toBe(quantity(r.balances[i]));
    if (balance.lines) {
      const total = balance.lines.at(-1)!.qty;
      expect(total).toBe(r.balances[i]);
      expect(Math.abs(sum(balance.lines.slice(0, -1)) - total), `${r.code} ${head("Balance")}`).toBeLessThan(0.02);
    }
    if (over.by !== "month") return;
    for (const [what, all] of [["Demand", r.demand], ["Incoming", r.incoming]] as const) {
      const told = ofColumn(r, head(what), over, format)!;
      expect(told.value!.text).toBe(quantity(all[i]));
      for (const share of told.shares ?? []) {
        expect(Math.abs(sum(share.of) - all[i]!)).toBeLessThan(0.02);
        expect(share.of.every((x) => x.qty >= 0), `${r.code} ${head(what)}`).toBe(true);
      }
    }
  });
}

describe("the sum in a card", () => {
  const { list, cut, detail } = materialAnswers;
  it("makes the balance of every material in every month", () => {
    expect(list.rows.length).toBeGreaterThan(5);
    for (const r of list.rows) agree(r, wholeMonths(list.months));
  });
  it("makes it by half month and week, and from a later month on", () => {
    let later = 0;
    for (const { list: of } of Object.values(cut))
      for (const r of of.rows) {
        const from = of.months[0] !== list.months[0];
        later += from ? 1 : 0;
        agree(r as PeriodRow, { periods: of.periods, by: of.by, later: from });
      }
    expect(later).toBeGreaterThan(0);
  });
  it("is the same out of the details of a material as out of its row", () => {
    for (const m of Object.values(detail)) {
      const row = list.rows.find((r) => r.code === m.code && r.uom === m.uom);
      if (!row || m.months.length !== list.months.length) continue;
      const months = list.months;
      for (const column of Object.values(MONTH))
        months.forEach((_, i) => {
          const [a, b] = [ofMonth(rowOf(m), column, i, months, format), ofMonth(row as MaterialRow, column, i, months, format)];
          expect(a?.value, `${m.code} ${column} ${i}`).toEqual(b?.value);
          expect(a?.lines).toEqual(b?.lines);
        });
    }
  });
  it("is not drawn where its lines do not make the total", () => {
    const told: Told = { title: "Balance", counts: "So much.", lines: [{ label: "Before", qty: 5, look: "good" }, { label: "Left", qty: 9, look: "good" }] };
    const { container, rerender } = render(<HadiProvider locale="en-GB"><Card told={told} /></HadiProvider>);
    expect(container.querySelector(".nx-tell-sum")).toBeNull();
    rerender(<HadiProvider locale="en-GB"><Card told={{ ...told, lines: [{ label: "Before", qty: 5, look: "good" }, { label: "Come", qty: 4, look: "comes" }, { label: "Left", qty: 9, look: "good" }] }} /></HadiProvider>);
    expect([...container.querySelectorAll(".nx-tell-sum li")].map((li) => li.textContent)).toEqual(["Before5", "Come+ 4", "Left9"]);
  });
  it("leaves a gap in the chart where a month is not known", () => {
    const { container } = render(<HadiProvider locale="en-GB"><Card told={{ title: "Balance", counts: "So much.", months: { label: "By month", months: ["Dec", "Jan", "Feb", "Mar", "Apr"], values: [4, 5, null, -3, -8] } }} /></HadiProvider>);
    expect(container.querySelectorAll('[data-look="good"] .nx-tell-stroke')).toHaveLength(2);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("By month: Dec 4, Jan 5, Feb —, Mar −3, Apr −8");
  });
});

describe("what a card says of what is not certain", () => {
  const row = materialAnswers.list.rows.find((r) => r.opening !== null && r.balances.every((q) => q !== null))!;
  const says = (of: Partial<MaterialRow>) => ofMaterial({ ...row, shortFrom: null, waiting: 3, first: "2027-01-05", ...of }, materialAnswers.list.months, format).counts;
  it("never calls a material enough that nobody can judge, or that comes too late", () => {
    expect(says({ opening: null, conditions: ["check"] })).toMatch(/^Nobody can judge it.*3 orders are affected/);
    // Its stock is known, and in which turn the orders come is not: nothing was worked out.
    expect(says({ conditions: ["check"], balances: row.balances.map(() => null) })).toMatch(/^Nobody can judge it/);
    expect(says({ opening: null, conditions: ["enough"] })).toBe("No order of these months asks for it.");
    expect(says({ waiting: null, conditions: ["check"] })).toMatch(/^Nobody can judge it/);
    expect(says({ conditions: ["check"] })).toMatch(/^Not certain/);
    expect(says({ conditions: ["wait"] })).toMatch(/not in time/);
    expect(says({ conditions: ["risk", "wait"] })).toMatch(/only if a late delivery/);
    expect(says({ conditions: ["short"], shortFrom: "2027-01-01" })).toMatch(/^It runs short in January 2027/);
  });
  it("never says in time where the share of a delivery or a line is not known", () => {
    const delivery = { row: 1, transfer: "T1", po: "PO1", material: "RM-1", uom: "KG", name: "Copper", open: 100, due: "2027-01-05", usable: "2027-01-06", days: null, kind: "other", passed: false, needed: 0, check: null, target: null, serves: [{ ref: "MO/1", sec: "", qty: 2, waits: false }], excluded: false } as unknown as Delivery;
    const of = (more: Partial<Delivery>) => ofDelivery({ ...delivery, ...more }, format).counts;
    expect(of({})).toMatch(/^It comes in time/);
    expect(of({ needed: null })).toBe(CARD.unshared);
    expect(of({ serves: [] })).toMatch(/^No order of these months/);
    expect(ofDelivery(delivery, format).shares![0]!.of.map((x) => x.qty)).toEqual([2, 98]);
    expect(of({ check: { deliveries: 5, stockReport: 4 } })).toBe(CARD.differ);
    const receipt = { n: 1, ref: "T1", po: "PO1", supplier: "S", scheduled: "2027-01-05", usable: "2027-01-06", overdue: false, daysOverdue: null, counted: true, whyNot: "", qty: 100, uom: "KG", spare: 0, serves: 1, orders: [], used: 100, later: 0, late: 0, lateFor: null, askFor: null } as ReceiptLine;
    const got = (more: Partial<ReceiptLine>) => ofReceipt({ ...receipt, ...more }, format).counts;
    expect(got({})).toMatch(/in time/);
    expect(got({ spare: null, later: null })).toBe(CARD.unshared);
    expect(got({ usable: null, qty: 0 })).toMatch(/^Nothing of it is open/);
    const line = { row: 1, code: "RM-1", name: "", uom: "KG", via: "", need: 8, stock: null, overdue: null, dated: null, late: null, missing: null, last: null, noDay: true, holds: true, excluded: false, check: null } as OrderLine;
    expect(ofLine(line, format).counts).toBe(CARD.unshared);
    expect(ofLine({ ...line, stock: 8, overdue: 0, dated: 0, late: 0, missing: 0 }, format).counts).toMatch(/in time/);
  });
  it("of a delivery to come earlier it does not say that the rest is not needed", () => {
    const row = { key: "expedite:1", action: "expedite", code: "RM-1", uom: "KG", name: "Copper", qty: 40, open: 100, due: null, usable: null, target: null, first: null, passed: false } as unknown as ActionRow;
    const words = (r: ActionRow) => ofAction(r, COLUMNS.open.label, format)!.shares![0]!.of.map((x) => x.label);
    expect(words(row)).toEqual(["Too late for its orders", "The rest of it"]);
    expect(words({ ...row, action: "late" })).toContain("Not needed in these months");
  });
  it("a state of an order means what page 12 says, under every page", () => {
    for (const s of Object.values(STATE)) expect(SAID[s.label]!.means.replace(/\.$/, "")).toBe(s.means.replace(/\.$/, ""));
  });
  it("dated and late stand apart on Material Plan, as in its columns", () => {
    const some = { ...row, dated: row.balances.map(() => 10), incoming: row.balances.map((_, i) => (i ? 10 : 14)), credit: 4 } as MaterialRow;
    const months = materialAnswers.list.months;
    expect(months.slice(0, 2).map((_, i) => ofMonth(some, MONTH.dated, i, months, format)!.value!.text)).toEqual(["10", "10"]);
    expect(months.slice(0, 2).map((_, i) => ofMonth(some, MONTH.credit, i, months, format)!.value!.text)).toEqual(["4", "0"]);
  });
});

describe("what lies under the pointer", () => {
  const page = (inside: string) => {
    document.body.innerHTML = `<main id="hd-main">${inside}</main>`;
    return (of: string) => subjectOf(document.querySelector(of), "/materials")?.what;
  };
  afterEach(() => { document.body.innerHTML = ""; });
  const table = (cells: string) => `<table><thead><tr><th>Description</th><th>Demand Dec 2026</th><th>Its own word</th><th>Start</th></tr></thead><tbody><tr>${cells}</tr></tbody></table>`;

  it("a name is its material, and so is the description beside it", () => {
    const under = page(table(`<td><button data-opens="RM-1|KG" id="a">RM-1</button> <span class="nx-one" id="b">Copper wire</span></td><td data-kind="number" id="c">7</td><td data-kind="number" id="d">9</td><td id="e">word</td>`));
    for (const id of ["#a", "#b"]) expect(under(id)).toEqual({ kind: "material", key: "RM-1|KG" });
    // A figure says what its column means. Where nobody knows that, it is a figure of the name.
    expect(under("#c")).toMatchObject({ counts: HEAD.Demand!.counts, value: { text: "7" } });
    expect(under("#d")).toEqual({ kind: "material", key: "RM-1|KG" });
  });
  it("a button that opens something is no name", () => {
    const under = page(`<p><a href="/materials?open=RM-1%7CKG" id="a">Material Explorer</a></p>`);
    expect(under("#a")).toBeUndefined();
  });
  it("a state, a tab with its count, a head, and a fact", () => {
    const label = Object.keys(SAID)[0]!;
    const under = page(`<span class="hd-status" id="a">${label}</span><button role="tab" id="b">${label} <span>12</span></button><dl><div><dt>In Odoo</dt><dd id="c">Confirmed</dd></div></dl>${table("<td></td>")}`);
    expect(under("#a")).toMatchObject({ title: label });
    expect(under("#b")).toMatchObject({ title: label, value: { text: "12" } });
    expect(under("#c")).toMatchObject({ title: "In Odoo" });
    expect(under("th:nth-child(2)")).toMatchObject({ title: "Demand Dec 2026", counts: HEAD.Demand!.counts });
  });
  it("is asked of the page first, and nothing where a hint of its own stands", () => {
    const under = page(`<ul><li id="a"><span id="b">1</span><button data-state="closed" id="c">?</button></li></ul>`);
    telling(() => ({ title: "Mine", counts: "So much." }))(document.querySelector("#a"));
    expect(under("#b")).toMatchObject({ title: "Mine" });
    expect(under("#c")).toBeUndefined();
  });
  it("a cell that takes the place of several does not move the heads after it", () => {
    const under = page(`<table><thead><tr><th>Code</th><th>Scheduled</th><th>Usable from</th><th>Quantity</th></tr></thead><tbody><tr><td>x</td><td colspan="2" id="a">on hold</td><td data-kind="number" id="b">5</td></tr></tbody></table>`);
    expect(under("#a")).toBeUndefined();
    expect(under("#b")).toMatchObject({ title: "Quantity", value: { text: "5" } });
  });
  it("the hint that a page gives its head goes before the general one, and a sign before its column", () => {
    const label = STATE.short.label;
    const under = page(`<table><thead><tr><th>Material</th><th title="Orders wait for them">Orders</th><th>State</th></tr></thead><tbody><tr><th><strong>RM-1</strong><small>Copper</small></th><td data-kind="number" id="a">5</td><td id="c"><span class="hd-status" id="b">${label}</span></td></tr></tbody></table>`);
    expect(under("#a")).toMatchObject({ counts: "Orders wait for them.", of: "RM-1, Copper" });
    expect(under("#b")).toMatchObject({ title: label, counts: SAID[label]!.means });
  });
  it("nothing outside the page", () => {
    document.body.innerHTML = `<nav><span class="hd-status" id="a">${Object.keys(SAID)[0]}</span></nav><main id="hd-main"></main>`;
    expect(subjectOf(document.querySelector("#a"), "/")).toBeNull();
  });
});

it("every word that explains is one sentence or more, and never the old name", () => {
  for (const [head, m] of Object.entries(HEAD)) {
    expect(m.counts, head).toMatch(/^[A-Z].*[.]$/);
    if (m.rule) expect(m.rule, head).toMatch(/^[A-Z].*[.]$/);
    expect(`${m.counts}${m.rule}${m.source}`, head).not.toMatch(/ATC/);
  }
  expect(isThing({ kind: "order", key: "MO/1" })).toBe(true);
});
