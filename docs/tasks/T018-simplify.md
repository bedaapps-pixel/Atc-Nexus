# T018 · Simpler code, the same behaviour and figures
After: T010 to T017. Piece: 1.

## Why
The clean-up found one thing kept in two places, answers that no page reads, and work done twice.

## How
As listed in [the log](../build-log.md).

## Done when
- All tests as before.
- The comparison with the old results shows no difference.

## Test
All tests, `tools/compare.py`

## Built
The same 45 tests of the calculation, 32 of the server and 16 of the pages, and the comparison with the old results: 9,231 orders, 1,669 materials over six months and 111,153 lines, no difference.

What went: one month was modelled twice; a rule stood in two files; the list and the details worked the same thing out apart; about 25 answers no page reads; a write to the database every second; four copies of the same waiting-and-error code in the pages; the materials fetched again for every word typed in the search; pages sent uncompressed (620 KB, now under 190).

Left as it is, with the reason: the columns of an order that no page reads yet (the next piece reads them, and an old plan would lack them); what a finding means stands in the page's words, because only the page says it.
