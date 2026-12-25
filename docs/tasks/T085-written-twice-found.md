# T085 · One need written in an order and in a reservation: found
State: done. After: T083. Feature: P044. Rules: R045. Batch: 3.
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
On 24 and 25 December 2026: `engine/pairs.py` finds the pairs and sets the two side by side by code and unit; `planning/deductions.py` reads them of a kept plan; `GET /api/pairs` lists them, `GET /api/pairs/<order>/<reservation>` gives one, `POST /api/pairs.xlsx` writes the list that is shown.
- Pairs are worked out when they are asked for and stored only when somebody decides: a pair without a decision is no row in the database.
- When a material stands on several lines of an order, the lines are put beside each other in their order until neither has anything left. What is offered always fits, and is all there is.
- “Two real needs” goes over to the next plan at its publication, when both orders have the same lines and quantities, the same product and the same sales line (`deductions.carry_on`). Otherwise the pair is to be looked at again.
- After the first check, 25 December: what was taken off before is given to whoever opens the pair, with the material, the orders, the proof and the name, also when so much of it cannot be taken off any more (`before`, `pairs.once_more`). It stays until somebody decides, and through further uploads.

Run: the `test_t085_…` of `backend/tests/test_pairs.py`: 3,000 random pairs of rows for what is offered; 2,200 random plans in which the calculation without a deduction is the one before. Every answer, panel and Excel file of 60 random plans and of a made-up plant gave the same sum in 7fe8ed6 and here, with pairs in all of them. At that size, with 1,025 pairs, the list answers in 0.5 s.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. It may be released; what was found (what was taken off before was not shown to everybody) is repaired in 5c87e1d and a4aadff, and read again at afee7eb.
