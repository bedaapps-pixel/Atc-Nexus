# T083 · Excluded materials in the judgement
State: planned. After: T082. Feature: P042, P043. Rules: R042, R043, R044. Batch: 3.
Release: 2. Book: C40, C41, C42, A47, A48, A49, I06; p12, p13.

## What
An excluded material raises no alert, holds no order and asks for no purchase. Its need, stock, deliveries and balances stay the same.

## Why now
Bolts that the workshop buys itself hold orders on the page that could start.

## How
`engine/readiness.py` and `engine/steps.py` take a set of codes and judge the rest. `engine/advice.py` gives no action for them. `engine/allocate.py` does not know them. After a change the worker judges the plans again by the road of T052, the one in use first; the revision does not change, `Site.exclusions` does, and exports ask for both (p23).

## Done when
- Only one excluded code is short: the order is Ready Now, and says “1 material left out”. Taken back in without supply: Uncovered Shortage. Every quantity is the same before, between and after (A49, I06).
- Copper and a core are short as well: both alerts stay (A47).
- All materials of an order are excluded: “No material lines”, with the number that is left out (p12).
- The order still has a line that cannot be read: Data Issue as before; nobody can leave out what has no code.
- A parts order: its excluded materials do not hold its parent either.
- While the plan is being judged again the pages say so, and no page mixes the old and the new state.

## Test
- `test_t083_…` in the new file `backend/tests/test_left_out.py`.

## Checked by
nobody yet

## Questions
None.

## Built

## Review
