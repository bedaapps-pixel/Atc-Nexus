# T113 · Procurement meeting, Expedite delivery, QC hold impact, Verify supply
State: done. After: T110, T055. Feature: P051. Rules: R033, R048, R052. Batch: 4.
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
`backend/planning/reports/buying.py`, from the actions of Procurement (`Source.actions`). Procurement meeting and Expedite delivery are reports; QC hold impact and Verify supply are ready-made views of the first (`of="meeting"`), chosen beside it on the page. Each has columns, kept views and a file of its own, and neither is counted among the eight.

Chosen:
- The month end of QC hold impact is one of the months that are shown: `end=2027-01` in the address, in a kept view, in the file and in its notes. Another period lets one go that is not in it; a kept view with one that has passed opens without it and says so.
- What a release covers is worked out in one place, `engine/advice.py` (`release`), for Procurement and for any month end. It goes by what a release would add, which is less than what is on hold where less is on hand; the row says so in small letters.
- Material that is held and not short stays in the view with 0, since an order waits for a late delivery of it.
- The delivery lines behind a total of Verify supply stand as text in one cell, 200 at most, and then how many more there are.
- A target day that has passed is “as soon as possible”; what the files hide is “Not known”, and never 0.
- A row of the meeting and of both views opens the material on Procurement; one of Expedite delivery opens the supplier there.

Both views stand in `docs/tests.md` with what a person looks at to accept them. That has not been done yet.

Run: `backend/tests/test_report_buying.py`: every row and figure against Procurement and the balances of Material Explorer on made-up plans, for every month end, and once at the size of the plant; that no report says buy or expedite where two totals differ; 34 short with 7 held, and 5 short at another month end. In a browser at 1440, 1280 and 390, light and dark. Not run: desktop Excel.

## Review
ok: read and tried by a separate agent who built none of it, 25 December 2026: every figure worked out again on 110 random plans and one of the plant's size, no difference. What it found (a tab of the version before, a cut year) is repaired. Not opened in Excel on Windows.
