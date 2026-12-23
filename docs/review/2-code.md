# Review 2: code

Commit 430313a, looked at from 35da1c1. I built none of it. My own copy (port 8021), with made-up files only. Every name and figure below is made up.

**Verdict: must change.** Most repairs hold, and the new tests see their rules. Three things stop. Two are in the repair of the deliveries that do not count (T044), one is in the comparison of a preview (T045).

First: server tests 193 passed; the copy answers with version 430313a.

## The findings of round 1

| Finding | What I did | What came out now | Repaired |
|---|---|---|---|
| Code 1: “No delivery is open” when one is | A Ready delivery of 7 in M, and one without a unit, for a need of 7 KG. Then the cases beside it: stock and delivery in M; one code asked for in KG and in M. The panel drawn by jsdom from the answers of the copy | The two plain cases: “7 M is on PO-01, which is in another unit than the stock. See that first.” The cases beside it are wrong: new findings 1 and 2 | **In part** |
| Code 2, general 5: a hold without a unit | Stock 10, hold 4, unit blank | Usable not known, “to check”, found as row 2 of the hold file | Yes |
| Code 3 and 4: states of orders | Looked for a place that shows the state of an order: the pages, the answers, the Excel file | None does. The reason is true and it can wait. It stands in `product.md` for piece 2. One thing to add there: plans that are kept until then hold the old states, so they must be worked out again | Not repaired, rightly |
| Code 5, general 3: tests that do not see their rule | 24 faults put in, one at a time, in a copy of the server: the list of T047 and two of my own | All noticed. Of the 22 of T047, 21 by one test alone, the one that T047 names. Twenty tries for an address: noticed by `test_t043_…` | Yes |
| Code 6: an untrue sentence | A line without a category | “… no quantity, unit, category or start date” | Yes |
| Code 7: the way back can be gone | Ten plans, back to the oldest, publish, clean up; then the step back | Eleven stay, the one before is there and can be used. See new finding 4 | Yes |
| Code 8: a reason that is not true | Publish and upload at the same moment, 5 times. Also publish twice, publish and drop, drop twice, drop and upload, upload twice, go back and publish, go back and drop, 5 times each | Publish and upload: both go through, nobody is told of an upload that is not there. Everywhere else one wins or both are right. The revision grew by one or not at all. No 500 | Yes |
| Code 9: “1_000” | 14 spellings of a number, 8 of a day | “1_000” and “1_” refused, blanks are empty. Nothing is read as another figure | Yes |
| General 12: the Excel file says which column is filtered | Read the change; asked for a file with a long filter | Column and values stand in the notes. See new finding 5 | Yes |

## The tasks

| Task | What I did | What came out |
|---|---|---|
| T044, all that is wrong at once | A damaged file, a missing one, one twice, a formula, each beside a bad order row | The bad row is told each time, but not when the stock file is sent twice in place of the hold: new finding 6 |
| T045, the day | The files in use again: same day; three days earlier without the classification; with another hold, without the hold, with another classification; tomorrow; no day | Only the same files with another day are taken, and the classification is kept. The others are refused with their reason |
| T045, who sees an upload | rita reads `/api/data` and the findings of an upload | Nothing of it, and 403. ann sees who uploaded |
| T045, compared again by itself | ann's preview waits, omar goes back | Compared again by itself. While it is still being worked out: **new finding 3** |
| T047 | See code 5 | Holds |
| T048, two at the same moment | The lock taken out of `_locked`, the test run 8 times; then 5 times with it | 8 of 8 failed, 5 of 5 passed. The test sees it |
| T048, “if it comes” | Five plans on both sides of the limit | Shown exactly where the balance would fall below zero without the late delivery, and in the same materials as the condition |

## New findings

1. **stops. A delivery is shown in a unit that it does not have.** Stock and delivery are in M, the orders ask in KG. The panel says “Deliveries (1)”, “PO-01, 7 KG … No order of these months needs it”. In the file stand 7 M. Before the repair nothing stood there. The same with stock without a unit and a delivery in M, and with a late delivery. How to see it: order 7 KG, stock 3 M, a Ready delivery of 7 M; open the material. `compare.md` says that one material of the plant has its stock in another unit than its orders, so this can happen with his own files. Cause: `store.save` now ties such a delivery to the material by its code, but it stays `counted` (its unit is that of the stock), and `Delivery` in `MaterialPanel.tsx` writes the unit of the material behind it and not its own. Breaks P8, and R005 as it is written now (“with the reason”). No test has a delivery that is counted and tied by its code alone.
2. **stops. “Buy”, and “No delivery is open”, although one is: finding 1 of round 1, for a code that is asked for in two units.** Stock in KG, one order of 7 KG, one of 7 M, a Ready delivery of 7 M. The material in KG: “Buy 7 KG. No delivery that counts covers this.”, “No delivery is open”. The delivery stands only at the same code in M. Cause: a delivery has one tie, and the one with the same unit comes first. The one in the unit of the stock is the one that says buy.
3. **stops. A preview can still stand beside a plan that is no longer in use.** ann sends 1,200 materials. While they are worked out, omar (or ann) goes back to another plan. 6 times of 6 the preview came out `ready` with the figures of the plan before under “In use now” (short: 1, and it was 0), and it stayed so. “Publish” notices it, refuses and has it compared again, so no wrong plan gets into use. T045 says “never”, and `system.md` says “by itself”. Cause: `_use` sends back only what is `ready`; `_work_out` takes the revision at its start and does not look again before it writes `ready`. It takes two steps within a few seconds, so it is rare. No test has it.
4. **list. For up to five minutes the plan before is not offered.** The oldest of eleven is in use, somebody publishes: the page lists the eleven newest and leaves out the one in use until then. It offers one that the next clean-up deletes. After the clean-up it is right.
5. **list. A long filter is cut in the Excel file without a mark.** 60 codes ticked: the line “Shown” ends after 300 characters in the middle of a code.
6. **list. The stock file sent twice in place of the hold hides everything else.** That they are there twice and look alike is told, but not the bad row in the orders. T044 names “doubled”. Cause: `_roles` gives nothing back then. And when the stock file is the one that is missing, it says that the hold is missing; that was so before.
7. **list. Repairs that no test sees.** Taken out one at a time, all tests stay green: a file with a formula is still read for its other faults; only the classification may be left out when the files in use come again; the lock in `upload` (code 8); the lock in `clean_up`; the plan in use is never cleaned away. The program did all of these rightly here, but the lock in `clean_up` I only read.
8. **list.** In `tests.md`, “Every page, by hand”, the new line of Materials stands in the middle of those of Data, so six checks of Data now read as checks of Materials.

## Not seen

- The pages in a browser. The panels were drawn by jsdom from the answers of the copy.
- The plant's own files: whether that one material has a delivery that counts, and that “no figure moved” after the repairs.
- The hour of a preview and the five minutes of the clean-up as they pass: I called the clean-up myself.
- Read, not seen: the causes named above.
- Backup, restore, release, and the large requests of T043: for security and the general reader.
