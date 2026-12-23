# Review 1: code

Commit 35da1c1. I built none of it. I read the plan, the specification and the documents of the repository, and not the build log, the tasks or the checks of others. Every name and figure below is made up.

**Verdict: must change.** The calculation itself is right wherever I could try it. Two things stop: the panel of a material denies a delivery that is in the files (1), and a held quantity without a unit is taken off without a word (2).

## What I saw

The tests first: server 147 passed, `npm run check` 59 passed. The copy at `localhost:8021` was empty (revision 0). Accounts ann and omar (may publish), rita (only looks); each had to choose a new password first.

| Step | Who, what | What came out |
|---|---|---|
| 1 | ann: one upload with 31 materials, each a rule at its limit, day of the files 1 December. `GET /api/materials`, `/api/materials/N` | As worked out by hand before, but for findings 1 and 2. See the table |
| 2 | ann: pages 41, 16 and 15 as files, days 1, 8 and 16 December | To the digit: closing 1, advance 5. 36 to bring forward and 4 to buy. The six months of the cable, 19,854.94 to bring forward, 71,000 to confirm, nothing to buy |
| 3 | ann: `inputs/samples` and `inputs/many`, over 3, 6 and 12 months. I worked the same files out with a calculator of my own, written from pages 9 to 14 | Every material the same, in the list and in the Excel file; 195 panels line by line. One code is asked for in two units there: my calculator does not know that case, I looked at it by hand and it is right |
| 4 | The same calculator against the engine, in memory: 20,000 random plans of one material, with rows shuffled, holds, negative stock, zero lines, differences on both sides of 0.001 | 0 differences: shares, states, months, gaps, who waits, actions |
| 5 | ann and omar at the same moment: two uploads; publish twice; publish and go back; go back twice; publish and drop; publish and upload | One wins each time, the other gets a 409 and its reason (one reason is not true: finding 8). The revision grew by one. Nothing doubled, nothing half |
| 6 | ann: `docker compose kill worker` in the middle of 1,200 materials, then started again | Taken up again and ready in 3.5 s. Killed twice: `failed`, “The calculation stopped twice.” The plan in use the same throughout |
| 7 | ann: a bad cell in one of the files, a file cut in half, one missing, three, six, two of a kind, one twice, an older day, tomorrow, the files in use with and without the classification | Each refused with its reason. After each the same balance and the same revision |
| 8 | More than ten plans published, one of them omar's upload published by ann | Ten stand in the list after the clean-up |
| 9 | Some 45 odd cells and files, given to `read_batch` in memory | None makes it fall over. See findings 2 and 9 |
| 10 | Preview of `inputs/many`: its counts, “newly short”, the findings | The same as counting the list and opening each finding. The list stands in the order of P7 |
| 11 | `scripts/try-release.sh` | All ok, also cut off at each of its places |
| 12 | 55 faults put into a copy of the program, one at a time, and the server tests run on each | 35 noticed, 20 not. Finding 5 |

## The table

“Seen”: on the copy, by the address. “Engine”: in memory only. “Tests see it”: I broke the rule and a test failed.

| Plan line | Rule | Cases, both sides | Promise kept | Tests see it |
|---|---|---|---|---|
| P1 | Files known by content; refused all at once | Columns turned round, blanks in heads, two sheets, no bytes, damaged, 60 bad cells (40 told) | passed, seen and engine | yes |
| P1 | 10¹², years 2000 to 2099, 32 MB | Read only | not tested by me at the limit | 32 MB yes; the exact limits of the two others no |
| P2 | Blank marked, badly written refused | Order line without quantity, unit, start, category, code: seen. Stock without unit or quantity, delivery without day, unit, status: marked. **Hold without unit: not marked** | **failed (2)** | no |
| P3 | What changes; an hour | newly 267, no longer 2, counted from the two lists | passed, seen. The hour: not seen | the hour yes; the two counts no: always 0 for “no longer” passes |
| P4 | Refusal leaves the plan | Step 7 | passed, seen | yes |
| P5 | Ten kept, go back | 10th and 11th; from a plan that was compared with another | passed, seen; see 7 | yes |
| P6 | R001 | Six states, an unknown one, a blank one | passed, seen | yes |
| P6 | R002, R003 | 100 less 40; −2; 5 with 20 held; Free To Use | passed, seen | yes |
| P6 | R004 | 60/30/60 of 100; 9, 10, 10-001, 10-007, 10-010; MO and PCON; rows shuffled | passed, seen | partly: overdue ones, oldest first: no |
| P6 | R005 | Draft, no code, no unit, another unit, not a vendor | counted rightly; **what the page says of them failed (1)** | another unit: no |
| P6 | R006 | 1st, 21st, 24th, 25th, 31st, 28 and 29 February | passed, seen (February: engine) | yes |
| P6 | R007 | Due the day before the files, and on their day | passed, seen | yes |
| P6 | R008 | 9.999 and 9.998, 10.001 and 10.002 against 10 | passed, seen | the limit yes; whoever waits for an overdue one: no, in both directions |
| P6 | R009, R011, R013, R014, R015 | Oracle of step 4; 2.047 for twice 1.024: short of 0.001 | passed, seen and engine | yes |
| P6 | R010 | 30 November, 1 December, 31 May, 1 June, 30 November, 1 December of the next year, over 1, 6, 12 months | passed, seen | yes |
| P6 | R012 | Usable on the Start itself; on the 25th | passed, seen | yes |
| P6 | R016 | Raw Material, Consumables, Semi-FG, “Raw Materials” | passed, seen | Consumables: **no**, the whole category can be taken out |
| P6 | R017 | Same number and day, no number, no stock, another unit | passed, seen | yes |
| P6 | R018 | Part order short, late, without start, without components, two levels down | **failed without components (3)**, engine | no |
| P6 | R019 | Runs short, waits, to check, enough; hold of 5 and of 20 | passed, seen | mostly |
| P7 | Order of the list; six and up to twelve | 0, 1, 12, 13 months | passed, seen | yes |
| P8 | The panel adds up | 195 panels: opening + coming − need = balance, steps = action | passed, seen; deliveries that do not count: **(1)** | sums yes |
| P9 | Excel is the screen | Rows, order, figures, 2.5 and 3 in their formats, text as text, old revision refused | passed, seen | the format with decimals: no |
| P10 | Password, right, five and twenty tries | 5th and 6th for a name, 20th and 21st for an address; rita 403 | passed, seen | the twenty: no |
| P11 | Four days | Not tried on the copy | not seen | yes |

The scenarios A1 to A54 and I01 to I10: each test that `docs/tests.md` names is there and passes. A14, A43, A47 to A49, I06, I07 and I09 belong to later pieces.

## Findings

1. **stops. The panel says “No delivery is open” when one is.** An order asks for 7 KG, stock 0. A Ready delivery of 7 stands in the files in M, or without a unit. The panel: “Buy 7 KG. No delivery that counts covers this.” and as heading “No delivery is open”. For a delivery that is not Ready it does say “See that first”. The material whose stock and delivery are both in M while the orders ask in KG says “No delivery is open” too. Only the page Data knows of it. Somebody buys what is ordered already. Breaks P8 and page 8 (“flag”); the words for it stand in `words.ts` (`NOT_COUNTED.unit`, “No quantity or unit”) and can never be shown for these. Cause: `store.save` ties a delivery to a material by code and unit, so one in another unit is tied to none, and `material_detail` looks by that tie. Should have been caught: when the tests were written, by showing each reason of `NOT_COUNTED` once on the page from a real file.
2. **stops. A hold line without a unit is taken off, and nobody is told.** Stock 10 KG, hold 4 with the unit blank: usable 6, no finding, no mark. Breaks P2 as it stands (“a line without a quantity, unit … is marked”), and the same gap in the stock file gives “not known”. Cause: `_stock` in `workbooks.py` compares the units only when both are there. The plan says that the files of 16 December have no blank ones, so no figure of today is wrong. Should have been caught: when P2 was turned into cases, one for each file.
3. **list, and before piece 2. An order is “ready” although the order that makes its part is a data issue.** The part order has no components (C11), or has no start and none of its lines is a material. The order above it: ready, with a day. R018 and C11 say data issue. No page shows the state of an order yet, but it is stored, and published plans are never changed (D004). Cause: `_order` in `readiness.py` looks at the lines of the family and not at the state of its members. Caught by: a case for each reason of a data issue in the rule table.
4. **list, and before piece 2. An order can be “covered” and 7 days late at once.** The part order starts on the 20th, its delivery is usable on the 16th, the order above it started on the 9th: state covered, ready on the 16th, late 7 days. Page 12: late when the last day is after the Start. Needs a decision, since R018 says that each keeps its own Start.
5. **list. Tests that cannot see their rule.** Broken one at a time, all 147 stayed green: the category Consumables (R016); overdue deliveries served oldest first (R004); equal usable days by row (page 10); a delivery in another unit (R005); a difference for whoever waits for an overdue one, both directions (R008); two orders without a sales line taken as linked (page 13); a line of zero counted as waiting; the hold offered below zero stock; a hold equal to the stock; the limits 10¹² and 2000 to 2099; “MO/10” and “MO/10-000”; twenty tries for an address; a delivery usable on the Start itself called late (`_receipt`); “newly short” and “no longer short” (P3); the Excel format with decimals. The program is right in all of these that I tried. The first, the two of R008 and the two of P3 matter most. Two more of the 20 change nothing that can happen.
6. **list. An untrue sentence.** A line that misses only its category: “1 of its order lines has no quantity, unit or start date.” It has all three.
7. **list. The way back can be gone.** Go back to the oldest of ten, then publish: five minutes later the plan that was in use until then is deleted. Page 5 counts it so, but the person who wants to undo that step cannot. A decision, or a sentence where it is asked.
8. **list. A reason that is not true.** An upload at the same moment as a publish is refused with “Another upload is being worked out”, and none is. It is the tie to the plan in use in the database that refused, and it saved the plan: `delete()` has read the preview before it was published and deletes it by its number. A second look at the state, under a lock, belongs there and in `clean_up`.
9. **list. “1_000” as text in a quantity is read as 1,000.** Everything else that is badly written is refused.

## Not seen

- The pages in a browser. The panels of finding 1 and 6 are the answers of the copy shown by jsdom; there also: “Publish” pressed twice sends one.
- The hour of a preview, a day of eight hours, files five days old: they need the clock moved. The tests for them can fail.
- Backup and restore (`try-backup.sh`): not run, the checks of the commit did.
- The plant's own files and the comparison with the old Nexus (`compare.md`): not here. Excel itself: another program read the file.
- Read, not seen: the deletion by number in finding 8 and in `clean_up`; the causes named above.

## For the others

- USE (read, not seen): the day of the files is proposed as today; nothing says so when it was not changed.
- USE: a cell with one blank in it is refused with “ ” in the sentence; a person sees nothing there.
- SECURITY: twenty wrong tries from one address lock out everyone behind that address for a quarter of an hour, also with the right password.
- SECURITY: 21 files in one upload are answered with an HTML page and not in the shape of the API.
