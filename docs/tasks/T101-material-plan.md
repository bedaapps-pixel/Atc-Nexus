# T101 · Material Plan
State: done. After: T072. Feature: P038. Rules: R004, R006, R007, R010, R011, R014. Batch: 2.
Release: own (Materials). Book: C19, C24, C32, C33, C34, C45, A42; p11, p15, p16, p18 (Material Plan).

## What
A page to look into one material: month by month what is asked, what covers it, what is missing; each delivery with what is open apart from what is credited; and a list of the same for all materials (drawing 08 of `docs/shots/plan-2-book/`).

## Why now
Material Explorer shows the balance. Whoever asks why it is below zero needs the parts of it side by side.

## How
New file `frontend/src/pages/PlanView.tsx`, a switch of its own, an address of its own that holds the code and the unit. It reads the answers of T072 and works out nothing.
- One material: on hand, quality hold, usable, affected orders, first affected start. For each month demand, how much of it is older, allocated stock, incoming with a day, late without a day, monthly gap, closing balance.
- Deliveries: purchase order, supplier, transfer and row, scheduled, usable from, open, credited, left over.
- The orders in their turn, each with what it has from stock, late, dated, and what it misses.
- List: one row for each material and month, with the same columns.

## Calls
None of its own: `GET /api/materials` and `GET /api/materials/N` (T072).

## Done when
- Each month: closing = the one before + incoming with a day + late − demand; the first begins with the usable stock (R010).
- The monthly gap is what the orders of that month alone miss at its end (p11), and stands beside the closing balance, not in place of it.
- Allocated stock over all months is never more than the usable stock.
- For each delivery credited is never more than open. A delivery that serves orders after the period says so.
- A late delivery stays in sight, with the words of C24, also when nothing with a day comes in any month (p18).
- What came from an older month stands in amber with its month (C33, A42).
- The figures of pages 15 and 16 come out to the digit, and each is the one of Material Explorer.
- A material with a fault says so and shows dashes, not zeros.
- From Material Explorer, Shortage Analysis and Overview one press leads here, and back returns.
- No figure is cut at 1280, 1440 and 390, light and dark.

## Test
- `frontend/src/pages/plan.test.tsx`; `test_t101_…` in `backend/tests/test_material_book.py` for pages 11, 15 and 16.
- Row 16 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
24 December 2026, behind the switch `plan`, at `/plan`. `to.plan(material, months)` makes its address: `open=code|unit`, and without a material the list.

- One material: a field to find it by code or name, one button back and one on, and drawing 08 from the head down: the months, the older demand under its own month, the deliveries, the orders in their turn. The list has the same seven columns, one row for each material and month, in the figures of Material Explorer.
- Nothing is worked out on the page. `closing`, `gap`, `fromStock`, `used`, `later` and `spare` are what the server read from the shares and deliveries that the plan kept.
- “Allocated stock” is what the orders of the month have from stock. “Credited” of a delivery is what the orders of the period have of it; what orders after the period have, and what nobody has, stand beside it, and the three make what is open.
- On 200 made-up plans a program of its own counts from the kept rows alone: opening + credited − allocated = closing in each month where nothing is missing, and less by the gap where something is. There, allocated is all that the orders of the month have by its end, also from deliveries (`docs/system.md`), and not the column of that name.
- Where only late deliveries come the page says so over them (C24). A material with a fault, and one whose order lines cannot be read, shows dashes and the reason.
- On a phone the months, deliveries and orders are cards, and in the list the gap and the closing balance stand beside the month.
- From Material Explorer the panel leads here (T072). The links of Shortage Analysis and Overview are built with those pages (T102, T064). The Excel file of the page came with T058.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
