# T054 · One order, from the server
State: planned. After: T052. Feature: P023. Rules: R012, R014, R023. Batch: 2.
Release: 1. Book: C1, C4, C7, C8, C30, C33, C44, A7, A8, A13, A38, A40, A46; p10 to p14, p18 (MO Readiness).

## What
Everything the panel of an order says: its state in a sentence, what to do, each component with its shares, its parts orders, what it is part of.

## Why now
Whoever sees “to buy” asks at once what, how much and by when.

## How
In `backend/planning/order.py`, a file of its own beside T053. What to do is grouped by who answers. The day to arrive by is R012.

## Calls
`GET /api/orders/N?revision=` → `{order, step, todo: [{kind, material, qty, uom, held, by, supplier, delivery, days, still}], lines: [{code, uom, via, need, stock, overdue, dated, late, missing, last, check: {cause, file, row, deliveries, stockReport, next}}], parts: [{n, ref, step}], partOf, note}`. 404 `gone` for an order that is not in the plan, else as T053.

## Done when
- For each component: need = from stock + overdue + dated + missing; where the material has a fault the shares are not known and are a dash.
- Each fault says its cause, the file and the row, and the next step in Odoo; a difference shows both quantities (A011, p14).
- Two equal lines of one order are two lines (A13).
- The day it can start is given only when every component has one; otherwise it says which one has none (p12).
- A shortage that is known stays in sight under a fault in the data (A46).
- When stock of the material is on quality hold, the answer says how much before it says buy.
- A component that belongs to a parts order names that order.
- A delivery more than 60 days late asks whether it is still coming.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t054_…` in the new file `backend/tests/test_order.py`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
