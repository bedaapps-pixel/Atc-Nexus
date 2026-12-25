# T112 · Projection: a material, a month, a row
State: planned. After: T110. Feature: P051. Rules: R051. Batch: 4.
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

## Review
