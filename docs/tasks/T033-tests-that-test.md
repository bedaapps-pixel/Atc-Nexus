# T033 · The tests test what their names say
After: T032. Piece: 1. Found by: the review (T019).

## Why
The reviewers named the scenarios without a test, and the tests that would pass with the fault in place.

## Done when
- A15, A39, I01, I04 have a test; A2, A9, A22, A23, A35 use the case of the specification.
- The tests named by the second reviewer fail when the fault is put in.

## Test
All tests

## Built
After: the scenarios A2, A9, A15, A22, A23, A35, A39, I01 and I04 are tested as the specification has them. One of them found a fault: a delivery line without a code was kept without its quantity (A35), and is now kept with it.

Then 132 small faults were put into the calculation, one at a time. Before, 43 of them were noticed by no test; twelve more tests of the edges were written, and the calculation was right at every one of these edges. Of the rest, 13 change nothing that can be seen (a text, a sum with zero, a second guard for the same thing), and three got their test at the end.

The tests in the browser compare the rows of the Excel file with the rows on the screen, look at the dark pages and the phone for readability, and the test of the dead worker checks that it died for the reason that was played. CI shows the result of these.
