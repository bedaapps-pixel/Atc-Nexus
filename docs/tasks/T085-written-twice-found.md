# T085 · One need written in an order and in a reservation: found
State: planned. After: T083. Feature: P044. Rules: R045. Batch: 3.
Release: 3. Book: C2, C7, A11, A12, A13; p13 (Proven overlap).

## What
Pairs of an open MO and an open PCON with one sales line and one product are found and listed.

## Why now
The same need may stand in both, and then too much is bought.

## How
New file `backend/engine/pairs.py`. By the sales line (not blank) and the code of the product. The kind is read from the reference (“/MO/” and “/PCON/”) and is used for this alone: the calculation does not know it (C2). The materials of the two are set side by side by code and unit. Whoever decided “two real needs” for the same two numbers and quantities is remembered over the next upload.

## Done when
- A pair changes no figure at all: the plan with and without this task is the same, line by line.
- A blank sales line pairs nothing; two MOs of one sales line pair nothing (A13).
- One reservation and three orders: three pairs, each named.
- “Two real needs” is still there after the next upload, unless a quantity, a product or the sales line changed.

## Test
- `test_t085_…` in the new file `backend/tests/test_pairs.py`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built

## Review
