# T100 · A file with a missing quantity or unit is refused
State: done. After: none. Feature: P002. Rules: R014, R017, R034. Batch: 2.
Release: own, with T073 and T052. Book: p8; C1, C27, C28, C46, A40, I04.

## What
A quantity or a unit that is missing in one of the files stops the upload, all of them told at once with the file, the row, the material and the order. A missing Start holds its own order, as before. A row without a code is left out whole, as before.

## Why now
The owner, 24 December, 19:56 in Riyadh: in everything as the book has it, and whatever he had changed goes back to it. Until now such a line was marked and the rest went on; an order behind it could show as ready on stock that the line may need.

## How
`backend/engine/workbooks.py`, `_given`: the component's Real Quantity and UoM; On Hand, unit and Incoming of the stock file; On Hand and unit of the hold; Quantity and unit of a transfer line. The calculation keeps what it does with an unknown quantity (A40): plans published before may hold one.

## Done when
- Each of the nine cells, when it is empty, refuses the files, and the message names the file, the row, the material and its order or transfer.
- Everything that is missing is told at once; a zero is not missing.
- A stock or transfer row without a code is left out, whatever else it lacks (C27, C28). A component without a code marks its order, and the known lines go on (I04).
- An order without a Start is a data issue; the file is taken.
- A plan published before with such a line stays as it is, and gets what it waits for like every other.
- On the plant's files of 16 December nothing is refused that was taken, or it is said how many lines and which kind.

## Test
- `test_t100_…` in `backend/tests/test_acceptance.py`.

## Checked by
ok: the thread that holds Nexus against the book gave the words of the page; the three open readings are in Built, 24 December 2026.

## Questions
Whether an order without a Start should also hold back the other orders of its materials: the book is silent, asked of the owner on 24 December. Not built. The plant's files have no such order (0 of 9,322).

## Built
As planned. Read so, where the book says two things: A40 speaks of an unknown quantity that is flagged, page 8 of an upload that is refused; page 8 is followed for the upload. “Incoming” of the stock file counts among the quantities, since page 7 requires it. The rows of closed orders and transfers too: the file is what is refused, not the order. “Quantity To Produce” is not among them: it is shown and never counted.

Page 8 also asks for the owner's word on a new receiving store. Its deliveries are counted as before and stand in the list “Delivery to another store”, which now says to ask him; the book does not say to stop them, and the plant's files have none.

On the plant's files of 16 December (trial copy, wiped afterwards): taken, nothing missing in any of the five. 9,231 orders, none with another state; no order without a Start among 9,322, so none of the others would change with it either. The figures are those of `release.md`, mark by mark.
Run: 345 tests of the server, 88 of the pages and the 12 of the browser on files made anew; ten of the new ones are one for each empty cell. On GitHub the browser test had failed before: the made-up files had lost their line that cannot be read.

Up to 40 problems are said at once, in all files together; what is over that comes with the next upload.

## Review
ok: two readers who did not build it, 24 December 2026. The first found two things, both repaired: a plan published before the release with an empty cell would have lost its steps, and a component line without a code was refused, which page 8 does not ask for. The second published 13 such plans with the version before and let this one fill them: figures, findings and states the same, also after going back to each. The same files as a new upload: 12 refused with the right file, row, column, material and order, and the one that only lacks codes taken. Seven faults put in, each noticed. One thing stays: a preview that the version before made of such a file can still be published until it runs out.
