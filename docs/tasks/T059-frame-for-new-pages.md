# T059 · The frame for the new pages
State: planned. After: none. Feature: P033. Rules: none of its own. Batch: 2.
Release: 1. Book: p18 (navigation, visual contract), I10.

## What
The place for three more pages, the parts they share, and a switch that keeps a page out of the menu until its release.

## Why now
With it the pages can be built side by side, each in its own files.

## How
Begins after the repairs to Materials and Data are on `main`, and takes over what they made.
- `App.tsx`: each page is loaded when it is opened. `PAGES` names a page with `on: false` until its release: no menu, and its address leads to Materials. The same switch holds the parts of release 4: Export, material that changes hands, the wider search. A link to something that is off is not shown.
- `frontend/src/api.ts` becomes `api/` with a file for each page; `words.ts` gets `words/orders.ts`, `words/buying.ts`, `words/today.ts`.
- `parts.tsx`: the filters in the bar of the table (`Bar`), the code with its copy button (`Code`), a day with “12 days ago” (`Day`), the button of a row that opens its panel (`Do`), a page kept in the address (`useView`), and the green Excel button at the right end of the top bar, the one place it has on every page (p18), also beside an open panel; on a phone it stands under the filters, over the whole width, as drawn. The table gives its rows only to a button of its own, so the page holds the state of the table (`state`, `onState`) and one function, `shown(rows, columns, state)`, gives the rows and columns that are to be seen, in their order, to every Export. Materials moves its own there with T072.
- Made-up answers for each page in `frontend/src/made/`, in the shape of “Calls”, so that a page does not wait for the server.

## Done when
- With the switch off nobody sees anything new, and Materials and Data are as before.
- The first load is no more than 10 KB larger, compressed.
- `shown` and the table agree: for text, numbers, days and empty cells, with a filter, two sorts, a hidden and a moved column, a test holds its rows against those the table draws.
- Each shared part: light, dark, 1280 and 390 wide, by keyboard, controls of 44 on touch.
- Late counts move nothing (S07); back returns to the same rows and the same place (S21).

## Test
- `frontend/src/parts.test.tsx`, and all tests of piece 1.
- Rows 2 and 3 of piece 2 in `docs/tests.md`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
To Hadi: the buttons of a table (Views, Columns) should become signs when a panel leaves no room. Until it answers they go to a second line. And: a table that tells the page which rows it shows; with that `shown` can go.

## Built

## Review
