# T059 · The frame for the new pages
State: done. After: none. Feature: P033. Rules: none of its own. Batch: 2.
Release: 1. Book: p18 (navigation, visual contract), I10.

## What
The place for the new pages, the parts they share, and a switch that keeps a page out of the menu until its release.

## Why now
With it the pages can be built side by side, each in its own files.

## How
Begins after the repairs to Materials and Data are on `main`, and takes over what they made.
- `App.tsx`: each page is loaded when it is opened. `PAGES` names a page with `on: false` until its release: no menu, and its address leads to Materials. The same switch holds the parts of release 4: Export, material that changes hands, the wider search. The names, the order of the menu and the page the app opens on are T103. A link to something that is off is not shown.
- `frontend/src/api.ts` becomes `api/` with a file for each page; `words.ts` gets `words/orders.ts`, `words/buying.ts`, `words/overview.ts`.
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
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
To Hadi: the buttons of a table (Views, Columns) should become signs when a panel leaves no room. Until it answers they go to a second line. And: a table that tells the page which rows it shows; with that `shown` can go.

## Built
**Seeing a page before its release.** `cd frontend && npm run made` opens Nexus with every page on and made-up answers, without a server. `?made=` chooses what it meets, several at once, until `?made=` takes it away: `one`, `calm`, `empty`, `noplan`, `old`, `reads`, `pending`, `never`, `stale`, `changed`, `failed`, `slow`, `nocopy` (`src/made/server.ts` says what each is). `/parts` shows the shared parts alone. For a trial against a server: `VITE_ON=orders,procurement` (or `all`) with `npm run dev` or `npm run build`. In a test: `vi.stubEnv("VITE_ON", "all")` and `vi.stubGlobal("fetch", pretend("reads"))`. A release turns a `false` into `true` in `src/switches.ts`: `overview`, `plan`, `orders`, `shortages`, `procurement`, `excel`, `hands`, `find`.

**What a page stands on.**
- `parts.tsx`: `PageProps`, `Top` (views, `PlanLine` with the day of the files and the plan, Export), `Bar` (filters in the table's bar; on a small screen `Top` has them), `Views` (`count: null` is “late”, its room is kept), `Period`, `useExcel`, `List` (the table in every state), `Waits`, `Day`, `Do`, `Code`, `CopyText`, `To` (a link, or what stands there while the page is off).
- `hooks.ts`: `useView` (`get`, `set`, `open`, `part`, `show`, `follow`, `close`), `useAnswer` (asks again by itself while the steps are worked out), `useList` (sort, filters and place, found again by Back), `copy`.
- `table.ts`: `shown` and `ticked`. `addresses.ts`: `to` makes every link. `api/orders.ts`, `buying.ts`, `overview.ts`: the calls and their types. `words/`: the names of states, kinds, actions, reasons and choices.
- The pages stand as working placeholders on all of it: `OverviewView`, `PlanView`, `OrdersView` with `OrderPanel`, `ShortageView`, and `BuyingView` (both views of Procurement) with `SupplierPanel` and `BuyPanel`. Each is built in its own file.

**What differs.** The switch is `src/switches.ts`, not `on: false` in `PAGES`, because parts of pages hang on it too. The menu has the order of T103 since the evening of that day. The panel calls of material that changes hands come with T065; only their switch is here. The build stops when a page imports something of `src/made`.

**What was run**, 24 December 2026. `npm run check`: 141 tests, 88 of them those of piece 1, changed only in two import paths. The whole app with every switch off: 32 browser tests, 12 of piece 1 and 20 new. 27 breakages were put in on purpose, one at a time; the tests met 26, three of them only after a test was sharpened, and the last was a line that was not needed and is gone. Materials and Data before and after, 24 pictures (1440, 1280, 390; light, dark; list, filter, panel, Data): the same, but for up to 11 values of colour that differ by 1 of 255 at a shadow, as they do between two pictures of the old one. First load, gzip −9: 191,276 bytes before; 194,108 for Materials (+2,832) and 192,529 for Data (+1,253). In `dist` no made-up name is found.

**Joined with the server** (T053 to T057), 24 December 2026. The types in `src/api` and the plant in `src/made` follow what the server gives, not what “Calls” said when the frame was drawn. `src/made/answers.ts` holds real answers, written by `backend/tests/test_answers.py`; `satisfies` in it and `answers.test.ts` hold types and plant against them, so whoever changes an answer sees at once what the pages have to follow. The refusals of the made-up server are the real ones, word for word. 14 breakages put in on purpose, one at a time, each noticed.
- The server never says `hold` in `todo`: the page puts “Ask quality” before a `buy` whose `held` is more than 0.
- `notesThere(e)` gives the notes after `changed`, one for each order that changed; `at` is null and `version` 0 where nothing stands.
- A note with `back` is shown as none; its `version` is still the one to send.

**Left.** The table counts its rows as 34 px high before they are drawn, and rows with two lines are 47: the scroll bar grows on the way down. Every row is reached and Back finds its place (tested). To Hadi.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
