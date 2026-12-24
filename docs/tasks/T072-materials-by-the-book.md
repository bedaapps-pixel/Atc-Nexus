# T072 · Materials: what the book asks and the page does not say yet
State: planned. After: none. Feature: P035. Rules: R004, R007. Batch: 2.
Release: 4. Book: C24, C33, C34, A41, A42; p11, p14, p17, p18, p20.

## What
Four gaps in the page of piece 1 that the comparison with the book found on 24 December.

## Why now
The orders and suppliers of this piece lead into this panel, and it has to say the same.

## How
Begins after the repairs to Materials and Data are on `main`. Only `store.material_detail`, `MaterialPanel.tsx`, `MaterialsView.tsx` and `excel.py`; no figure changes, they are only shown.

## Done when
- Under the need of the first month stands how much of it is older, and in the panel the month it comes from: “Overdue November 2026” (C33, C34). With October 30 and November 80 open, 60 coming in December and 50 in January: December covers 30 and 30, January the last 50, still named November (A42).
- “Goes to 3 orders” opens the three, each with its quantity; they add up to what the delivery gives (p17).
- Each delivery names its transfer and the row of the file (p18).
- The earliest start that is affected stands in the row of a material and in the Excel file (p18, p20).
- Every figure that stood there before is the same.

## Test
- `test_t072_…` in the new file `backend/tests/test_material_book.py`; `frontend/src/pages/materials-book.test.tsx`.

## Checked by
nobody yet

## Questions
None.

## Built

## Review
