# T113 · Procurement meeting, Expedite delivery, QC hold impact, Verify supply
State: planned. After: T110, T055. Feature: P051. Rules: R033, R048, R052. Batch: 4.
Release: own, the eight reports (T115). Book: C21 to C27, C36, C43, A28 to A32, A46, A50, A52; p14, p19.

## What
Two reports, and two ready-made views that p19 wants accepted one by one.

## Why now
Overdue and Purchase are there since T089. With these the eight are whole.

## How
- `planning/reports/buying.py`, from the answer of Procurement (`planning/buying.py`).
- **Procurement meeting:** a row for an action on a delivery line, or for what is to be bought. PO, supplier, local or import, material, open, action quantity, needed by, scheduled, usable from, target day, days, affected orders.
- **Expedite delivery:** a row for a dated delivery line that comes too late for an order; the part that is to come earlier, and its target day as p14 has it. A target that has passed says “as soon as possible” and no day.
- **QC hold impact**, a view of the meeting's report with columns of its own: held, the month end, short on that day, what a release would cover, what stays short, orders. The month end can be chosen; without a choice it is the one that runs lowest (R052). Held stock is supply nowhere.
- **Verify supply**, the other view: what the stock report says, what the deliveries say, the difference, and the lines behind it. It gives no advice to buy or to bring forward (R033).

## Done when
- Every row and quantity is one of the page Procurement, and none is missing.
- QC, on a material short of 34 with 7 held: covers 7, stays 27. On another month end where it is short of 5: covers 5, stays 0.
- Where two totals differ, no row of any report says buy or expedite for that material.
- Both views are written into `docs/tests.md` with a line each, to be accepted by a person.

## Test
- `test_t113_…` in `backend/tests/test_report_buying.py`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built

## Review
