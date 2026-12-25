# T112 · Projection: a material, a month, a row
State: done. After: T110. Feature: P051. Rules: R051. Batch: 4.
Release: own, the eight reports (T115). Book: C5, C19, C20, C24; p11, p19, p20.

## What
One row for a material, a unit and a month: stock on the day of the files, what the month opens with, the demand from before, demand, what comes from stock, dated and late, the gap of the month and what it closes with.

## Why now
Whoever draws the months or compares them needs them under each other, not side by side.

## How
- `planning/reports/projection.py`, from the months that Material Explorer reads.
- Stock of the day stands in each row of a material, since p19 asks for it there; the head says “On hand, day of the files”, and nothing ever adds it up over months (p20).
- What is late is added once, in the first month (R051).

## Done when
- Closing = opening + incoming − demand, and the opening of a month is the closing of the one before.
- The same figures as Material Explorer for 1, 3, 6 and 12 months, and from a later first month (R041).
- No total under stock, opening or closing, whatever is grouped.
- Unknown stays unknown in every month of that material.

## Test
- `test_t112_…` in `backend/tests/test_report_projection.py`, on the examples of p15, p16 and p41.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built
`backend/planning/reports/projection.py`, from the lines of Material Explorer (`Source.lines`): nothing is added up there but by the engine. It opens under no heading, a material's months under each other.

Chosen:
- “Demand from before” is a part of “Demand”, as in Material Explorer, so Closing = Opening + both kinds of incoming − Demand.
- “From stock” is what the orders of the month have from the stock. “Gap of the month” is what those orders alone miss at its end. Both come from the engine.
- In months that begin later the first opening holds what is late, with the balance before it, and “Incoming, late” is 0 in each of them: it was added once, in the month of the files.
- Hidden until chosen: On quality hold, Category, The month ends (below zero, or only not so if a late delivery still comes), Exceptions. One month, or only those that end below zero, can be filtered.
- A row opens its material in Material Explorer.

Run: `backend/tests/test_report_projection.py`: every figure against Material Explorer on made-up plans for 1, 3, 6 and 12 months and for later ones, and once at the size of the plant; the examples of p15, p16 and p41. At that size the answer for twelve months is about 6 MB before it is packed and comes in under a second. Not run: desktop Excel.

## Review
ok: read and tried by a separate agent who built none of it, 25 December 2026: every figure worked out again on 110 random plans and one of the plant's size, no difference. What it found (a tab of the version before, a cut year) is repaired. Not opened in Excel on Windows.
