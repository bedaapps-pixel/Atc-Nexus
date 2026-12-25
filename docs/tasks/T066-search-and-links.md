# T066 · Search finds orders and suppliers, and the pages know each other
State: done. After: T060, T061, T062. Feature: P031. Rules: none of its own. Batch: 2.
Release: 4. Book: p13 (SEC item), p17, p18 (search, one panel with a way back).

## What
Ctrl K finds an order, a sales line, a purchase order, a supplier, a SEC item, and a material in stock that no order asks for. Material Explorer, Material Plan, MO Readiness and Procurement open each other, and back again.

## Why now
A number from a mail or a call leads to its place in one step.

## How
`frontend/src/search.ts`, `backend/planning/finder.py`; `MaterialPanel.tsx`: order and supplier become links. The list of what is not requested is part of Material Explorer (T072); here it is only found.

## Calls
`GET /api/find?q=&revision=` → up to 8 for each kind. From 2 letters.

## Done when
- Part of a number is enough, and the exact one stands first.
- A material that nobody asks for shows what is in stock and on hold, and says that no open order asks for it (p17).
- Nothing found says what can be searched for.
- Material, the orders that wait, one order, its supplier, and back three times: each page stands as it was left, with its filter, its place and its row (p18).
- Copying a code does not open the row.

## Test
- `test_t066_…` in the new file `backend/tests/test_finder.py`; `frontend/src/search.test.ts`.

## Checked by
ok: an independent reader held it against the pages of the book, line by line, 24 and 25 December 2026.

## Questions
None.

## Built
On 24 December 2026, behind the switch `find`. The links between the pages follow the switches of the pages.
- `GET /api/find`: orders, sales lines, SEC items, purchase orders, suppliers, and what is in stock and nobody asks for; of each kind how many fit and the first eight. What begins with the text stands first, so what was typed whole is the first one. The materials that orders ask for are found by the page, which has them.
- A kind that holds just what was typed stands before the others. Over a kind of which more fit it says “8 of 30”.
- Every hit leads to where the thing is seen, in the period of the page the person is on or, if that is too short, the shortest that holds it. A supplier and a purchase order lead to the supplier in Procurement; when nothing is asked of them there, to the material they bring. What no list shows, such as orders after twelve months, says so and leads nowhere.
- A text is compared in one place: `planning/search.py` on the server, `wordsOf` in `search.ts` on the pages, and a test asks both the same. Every word, anywhere, in any order, small or large letters, accents and Arabic marks aside. `finder(text)` is where a search by category (T097) comes in: the list, Material Plan and Ctrl K all ask it.
- MO Readiness finds a component by a part of its code from two letters on (p18); one letter is a whole code. Under the list it says how many rows are there for a component and not for what they say themselves.
- New links: from a material “Orders that wait”, `to.waiting`; to what nobody asks for, `to.idle`. The others were there from T060 to T063, T072 and T101. From an order to Material Plan the way goes through the material.
- The panel is moved without moving the page (`bring` in `hooks.ts`).

Run: `test_finder.py` (11), `search.test.ts` (12), `links.test.tsx` (4), `find.spec.ts` (9). By hand in Chromium on the plant-sized plan, through the running server: Material Explorer searched and moved 2,600 down, one material, its 11 orders that wait, one of them, its supplier, and back three times: address, place and marked row the same. Time of `find` there: 0.07 to 0.11 s, once 0.27 s; the orders by a part of a component 0.45 s for 2,780 rows.

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
