**Not yet.** The calculation is right: I wrote my own from the specification before opening the code, and it gives the same for the plant's files and for 400 random plans. What is around the figures is not finished.
Of 90 lines (54 A, 9 I, 16 rules, 11 promises): 62 passed, 18 passed in part, 0 failed outright, 2 not tested, 8 not in this piece.
9 defects: 0 heavy, 7 medium, 2 light. None gives a wrong balance. Repair D1 to D4 before the release, or have the owner accept them by name.
The Excel file has the figures of the server, cell by cell, no difference. The exceptions are in what it leaves out (D6).
The tests are weaker than their sheet says: of 29 small faults I put into a copy, 22 were noticed by no test of the server (D7).

# Check 1: the figures, the files, the server

Commit 95d5bbb, 23 December 2026, by a reader who did not build it. States: **passed**; **part**, the main result is right and a named part is missing; **not tested**, neither a test nor I could settle it; **not here**, a later piece. No material, supplier or figure of the plant stands in this file.

## The worked examples, worked out by hand first

| Example | Expected | Seen on the trial copy |
|---|---|---|
| Page 15, cable | -5,880.41; -13,974.53; 28,757.07; 22,487.87; 19,543.37; 16,469.47. Bring forward 19,854.94. Buy 0 | The same, to the digit |
| Page 16, bushing | 40/16/0/0 from stock; 36 late; 4 on time; 4 uncovered; closing -4; ask for 9 Dec | The same |
| Page 41 | Opening 10; 8 and 2; 4 + 1 on 7 Dec; closing +1; bring forward 5 by 4 Dec; buy 0 | The same |
| Gap at Start on pages 16 and 41 | 40 and 5 | **Given nowhere** (D1) |
| Monthly shortage on pages 15, 16 and 41 | 5,880.41 and 13,974.53; 4; 0 | Worked out inside, then dropped before it is stored (D1) |

## The scenarios

| What | Expected | Seen | State | Is it tested? |
|---|---|---|---|---|
| A1 | 8 then 2; short 5 on day 2; covered one day late | 8, 2, bring forward 5, late; balance 0 | part | yes, but “short 5” is worked out inside the test file, the application never gives it (D1) |
| A2 | 8 to A, 2 to B, B short 2 | 8, 2, buy 2 | passed | yes |
| A3 | Family: 4 done, 6 open, so 6 open | Closed orders ask nothing (six states of 5: 15). There is no “family” | passed | part: the six states, not the case of 4 and 6 |
| A4 | At most 12 to come; the same files again add nothing | The same files published for a second day: same figures | passed | part: the second half has no test |
| A5 | Lower number gets 6, the other 1; row order no matter | 6 and 1, rows reversed | passed | yes |
| A6 | 100 short on 20 Dec, covered 21 Dec, one day late | Usable 21 Dec, bring forward 100 | part | yes, the shortage by the test's own sum (D1) |
| A7 | Ready day 5, two days late; without a code: data issue | Same as my own calculation; no page shows an order's day yet | passed | yes |
| A8 | No made-up zero, day or readiness | Balance unknown, state “to check”; but its order lines say from stock 0, not covered 0 | part | part: the test does not look at the lines (D4) |
| A9 | Later order keeps 2; list, details and export agree | Export of one row equals the row in the export of all | passed | yes |
| A10 | Failed upload changes nothing; a receipt that is in stock is not counted twice | 30 refusals, plan the same after each; a Done receipt of 4 not counted | passed | part: only the failed upload |
| A11 | 8 then 2, short 5, also with the names exchanged | 8, 2, buy 5 | passed | yes |
| A12 | No preference by prefix | Same in 400 random plans with mixed prefixes | passed | yes |
| A13 | Two lines of 10: 20 | 20 | passed | yes |
| A14 | Shared 4 of 10 and 6: 12 | - | not here | none, rightly |
| A15 | To Close, 10: demand 10 | 10 | passed | yes |
| A16 | After Done, stock 20 is used once | A Done order asks nothing, stock untouched | passed | part: one snapshot, not the step from 30 to 20 |
| A17 | 15 of six states | 15 | passed | yes |
| A18 | Confirmed order flagged once, Draft not | One finding “no components”, none for the Draft | passed | yes |
| A19 | Opening 0, taken off once for eight orders | 0; -8 | passed | yes |
| A20 | 60 | 60 | passed | yes |
| A21 | The component's own category decides | As expected | passed | yes |
| A22 | Ignored field changes nothing | Not in any export; no effect | passed | yes, good |
| A23 | 50 then 10, 20 short | 50, 10, buy 20 | passed | yes, good |
| A24 | The hour decides nothing | 23:59 and 00:01 of one day go by number | passed | yes, in `test_codes_stay_text_and_hours_do_not_count`, not in the test the sheet names |
| A25 | 60, 30, 10; short 50 | 60, 30, 10, buy 50 | passed | yes |
| A26 | Usable 4 Mar; 200 short on 1 Mar stays visible though 100 is left | Usable 4 Mar, bring forward 200, balance 100 | part | yes, the 200 by the test's own sum (D1). Weeks: piece 3 |
| A27 | 22 Dec | 22 Dec | passed | yes |
| A28 | 23, 25 Dec, 1 Jan, 1 Jan | Same | passed | yes |
| A29 | 1 March in both years | Same | passed | yes |
| A30 | Covered 100 with a warning; 60 short at need; no day | Confirm 60, “hangs on a late delivery”, no day | part | yes, the 60 by the test's own sum (D1) |
| A31 | The 60 moves to its new day, once | Moves (random plans, my own calculation agrees) | passed | yes |
| A32 | Counted once in December, with its November day | Once, 20 Nov kept, 11 days late | passed | yes |
| A33 | 600, then 500 | Each snapshot uses its own | passed | yes |
| A34 | Only the Ready 10 | 10; the other three listed as not counted | passed | yes |
| A35 | 10 counts, 20 kept as evidence | 10; finding “Test wire, 20 KG” | passed | yes, good |
| A36 | 5 usable, 12 kept; alone: unknown | 5, buy 4; the other unknown | passed | part: the unknown half is not in it |
| A37 | Opening 0, 236 short at need, 226 later; -2 kept | 0, bring forward 10, buy 226; finding “-2 KG”. The 236 stands nowhere | part | yes, the 236 by the test's own sum (D1) |
| A38 | Copper once, shown under its parent | Counted once and in the parent's state; shown under no parent, there is no orders page | part | part: the choice of a category is not in it |
| A39 | Scope has the materials of Semi-FG parents; source may show others; filters give nothing out again | First part right. Other categories cannot be looked at | part | part: see below |
| A40 | Zero shown; 5 shown; unknown flagged; export the same | 0 and 5 right. The unknown one says “to check”, and beside it needs 0, balance 5, 0 orders waiting, in the file too | part | part: the test looks at the flag, not at the figures (D4) |
| A41 | 700 overdue once, gap 300 | 1,300 of which 700 from before; 300, 400, 300; buy 300 | passed | yes |
| A42 | 30 and 30 in December, 50 in January, 110 in all; gaps stay visible | Same quantities; balance -50, then 0. The gap of each order at its Start is not shown | part | yes for the quantities |
| A43 | Comparison of two orders | - | not here | none, rightly |
| A44 | Longer view changes nothing before it | 1, 6 and 12 months: same figures | passed | yes |
| A45 | Month of the typed day; without HM01 nothing is taken | Files of an earlier day use that day; missing hold refused, also when the fifth file makes four | passed | yes |
| A46 | Data issue first, shortage kept | Both reasons kept | passed | yes |
| A47 | Exclusion of one code | - | not here | none, rightly |
| A48 | Shared exclusions | - | not here | none, rightly |
| A49 | Exclusion and its undoing | - | not here | none, rightly |
| A50 | +2.7, data issue, never 525 | 2.7, to check, advice withheld | passed | yes |
| A51 | Own code and quantity; both marked | Both findings | passed | yes |
| A52 | 12 short now, 0 to buy, data issue, no day | Confirm 12, no buy, no day | part | yes, the 12 by the test's own sum (D1) |
| A53 | 2.05 shown, 2.048 used | 2.048 used; 0.001 short is “runs short” | passed | part: no test shows 1.02 and 2.05 |
| A54 | 18 Dec and 1 Jan | Same | passed | yes |
| I01 | Row order changes nothing | 400 random plans, receipts shuffled | passed | yes |
| I02 | Stale publish and export refused | 409 for publish, list, details, export; two at once: one wins | passed | yes |
| I03 | Ten kept, going back moves the pointer, a failure rolls back | Ten kept (an eleventh for some minutes, until the worker tidies); going back right | part | part: no failure is put into publishing or going back, only into the calculation |
| I04 | Good lines go on, warning, clears after correction | Warning and the rest seen; the clearing in the suite | passed | yes |
| I05 | Filters give nothing out again | Export of chosen rows equals the whole. Product, country, supplier: piece 3 | part | part |
| I06 | Global exclusion | - | not here | none |
| I07 | Tasks survive going back | - | not here | none |
| I08 | Refused by the server; a closed account is out | Every change 403 for rita, 401 without sign-in; closing in the suite only | passed | yes |
| I09 | Month, half-month, week | - | not here | none |

One by one:

- **A14** Not in this piece: the files carry no proof of an overlap and there is no place to write one, so 10 and 6 count as 16, which is right until piece 3.
- **A15** Passed: the test reads a real file with 10 produced, 10 to consume and 10 consumed, and the need stays 10, as the specification has it.
- **A39** In part: the test shows that the materials of a Semi-FG order count and the Semi-FG line does not; it does not compare with the raw source, and does not test that a filter gives nothing out again (A9 does).
- **A43** Not in this piece: there is no comparison between two orders, and the sheet says so.
- **A47** Not in this piece: there is no exclusion, so every short material is shown.
- **A48** Not in this piece: no shared list and no choice by prefix exists.
- **A49** Not in this piece: no scope with exclusions, and no undoing of it, exists.

## The rules of system.md

| What | Expected | Seen | State | Is it tested? |
|---|---|---|---|---|
| Only open orders ask | 15 of six states | 15 | passed | yes |
| Usable = on hand less hold, never below zero | 60; 0 | 60; 0; hold above stock gives 0 and a finding | passed | yes |
| Odoo's reservations count for nothing | No effect | No effect | passed | yes |
| Queue by day, then number | 60, 30, 10 | Same; 9, 10, 10-001, 10-010 too | passed | yes |
| Which deliveries count | Ready, vendor, code, quantity, unit | Same; the others listed with why | passed | yes |
| Usable the day after; from 25 on the first | As page 10 | Same | passed | yes |
| Overdue covers, promises no day | 12, 12: buy 0, to check | Same | passed | yes |
| Difference above 0.001, both ways | To check, advice withheld | Same; but a stock row with no Incoming value is not compared, and nobody is told (D5) | part | part |
| One state for a line, the worst for the order | Page 12 | Same for 112,841 lines and 9,231 orders by my own calculation | passed | yes |
| Balance of a month | Pages 15, 16 | To the digit | passed | yes |
| Nothing is rounded | 2.048 | 2.048 | passed | yes |
| Decided: 6 months, up to 12; missing values marked | 0 and 13 refused | Refused | passed | yes |
| Limits: 10¹², 2000 to 2099, five files, 32 MB | Refused | Refused | passed | part: 32 MB and 300 MB have no test |
| A batch never changes; every answer has its revision | 409 for another one | 409 | passed | yes |
| Session as a digest, eight hours, wait after wrong passwords | 8 h; wait | 8.0 h; wait after five | passed | part: no test of the eight hours |
| Formulas and errors refused, text written as text | Refused | Refused; all codes are text cells | passed | part: a real error cell has no test |

The container, the backups and the release were left to the other reader.

## The promises

| What | Expected | Seen | State | Is it tested? |
|---|---|---|---|---|
| P1 upload | Known by content, all that is wrong at once | Right in 32 uploads; 45 faults are cut at 40 with a sentence | passed | part (D7) |
| P2 lines that miss something | Marked, the rest goes on | Right for orders. A stock row without Incoming is not marked (D5) | part | part |
| P3 look first | What changes; one hour | Right; compared again when the plan changed. The hour: suite only | passed | yes |
| P4 a bad file replaces nothing | Same plan after every refusal | Same after all 30 refusals | passed | yes |
| P5 go back | Ten kept, any can be used | Right; reader and stale page refused | passed | yes |
| P6 the whole calculation | Pages 15, 16, 41 to the digit; every difference named | Balances to the digit; “gap at Start” is not produced (D1); not every difference is named (D2) | part | part |
| P8 every figure explains itself | The panel adds up | Months, actions and lines add up (1, 2, 3, 6, 12 months), except lines of a material with a fault (D4) | part | part |
| P9 Excel | Same rows and figures, page 20 | All cells equal the API (43 materials at 1, 6 and 12 months; 15 at 6 and 9). Page 20 not wholly met (D6) | part | part (D7) |
| P10 accounts | As written | Right. Rita, who only reads, may also export: page 21 says “by grant”, to be named | passed | yes |
| P11 old data | After four days | The server gives the day, today and 4. The page is the other reader's | not tested | no test anywhere |
| P12 under five seconds | With the plant's files | Not measured on them. Made-up plan of the same size (1,700 materials, 111,600 lines): worked out in 7 s, list 0.2 s, one material 0.01 s, Excel 0.6 s, all on this machine | not tested | no test and no figure in the documents |

## What must be refused

32 uploads tried on the trial copy, each with the plan compared before and after: the plan was the same every time. 30 were refused, with the file, the row or the sentence of `tests.md`; two were taken as a preview: the same files for a later day, which is allowed, and D8. Also seen: 401 without a sign-in on 11 addresses, 403 for the account that only reads on every change, 409 for a stale page, for a second upload at the same moment and for a second publish at the same moment, 403 without the token of the page, a wait after five wrong passwords also with a made-up address in the header.

One line is not kept: “The files that are in use already” (D8). “After the hour” I did not wait for; the suite has it.

## The comparison with the old Nexus

`compare.py` gives exactly the figures of `compare.md`: 0 different, except 6 + 6 months of one material and one hold. Both reasons hold: the unit is another one, and page 14 asks for the hold review.

What it does **not** compare. I compared it here:

| File | Columns not compared, and not named in compare.md | What I found |
|---|---|---|
| orders | start, state, sec_source, blocking, awaiting_confirmation, reasons | start, state, sec_source: 0 different. blocking: equal when it is read as “materials not wholly in stock”. awaiting_confirmation: 33 orders lose it (D9). reasons: words, compared by kind only |
| balances | status, on_hand, hold, opening, incoming_control, receipts, overdue, the opening of each month, deferred_out | 0 different, but for: hold 0 is now “unknown” for 2 materials (both have a fault), and deferred_out for the one material of the other unit |
| demand_lines | code, uom, start | 0 different |
| actions_six_months | open, po, supplier, country, need, usable, target, days, orders; and each delivery by itself, as the tool adds them up by material | expedite: 72 rows, all the same **except target: 48 of 72 different** (D2, D3). late: 369 rows the same; need is empty there in the old file. purchase: 330 the same |
| any | Lines that only the new calculation has | 1,688, all of quantity zero. The tool cannot see them: it walks through the old list only |

## The defects

**D1. Two of the four shortages of page 11 are not given. Medium.**
“Gap at Start” is not in the code. The tests of A1, A6, A26, A30, A37, A41, A52 and pages 16 and 41 work it out with a function of their own (`gap_at_start` in `test_acceptance.py`), so they pass whatever the application does. “Monthly shortage” is worked out in `months.py` and dropped in `store._month_out`. C3 and A42 want the original shortage to stay visible; A37's 236 stands nowhere. `product.md` says “the whole calculation” and names neither as left out.
See it: `grep -rn gap_at_start backend`; publish A37, look for 236.
Should have been caught by: the task list (which of the four measures belong to piece 1), then the tests.

**D2. compare.md says less than it knows. Medium.**
Not named: 48 of 72 deliveries to bring forward have another day to ask for than before, or rather none (46 in the past, 2 on the day of the files); 92 overdue deliveries that no order uses are left out, and 67 materials that had the old action “late delivery” have none now, though page 14 wants every overdue delivery shown and a new date asked for (the tool has it in a comment, the document does not); the columns above. T034 wrote “a comparison has to say what it does not compare”, and this one still does not.
See it: the `target` column of the old actions against `askFor`; the line with `Decimal(r["qty"])` in `compare.py`.
Should have been caught by: review.

**D3. The day to ask a supplier for is measured from the wrong day. Medium.**
(a) It is compared with the day of the files, not with today. Files of 16 December, looked at on 23 December: “ask by 19 December”. With files twice a week this happens in every plan. Page 14: never a past day as a promise. (b) The day of the files itself is called past: files of 1 December, order of 2 December: no day is given, though a delivery of 1 December would be usable on the 2nd (page 10). `test_t026_…` holds this wrong edge in place.
See it: the cable example with cutoff 2026-12-16; `ask_for` in `rules.py`.
Should have been caught by: understand (what “passed” means), then the tests.

**D4. What is not known is written as zero. Medium.**
(a) A material with a fault: its order line asks 9 and says from stock 0, from deliveries 0, not covered 0. That does not add up, and “not covered 0” is untrue. The panel shows these figures. (b) A material whose only line has no quantity: needs 0, balance 5, 0 orders waiting, on the list and in the Excel file, beside “to check”. A8, A40, C4, and page 17: zero and unknown must look different.
See it: an order for a code that is not in the stock file, then `/api/materials/N`; an order line without a quantity, then the export.
Should have been caught by: the tests (T024 did this for deliveries and stopped there).

**D5. A stock row without its Incoming value switches the check off, silently. Medium.**
The material is then “enough” or gets advice to bring forward, with no finding. Page 7 calls the column required for this control; page 8 counts it as a value that may not be missing; P2 says that what misses something is marked. The plant's files of 16 December have no such row.
See it: empty `Incoming` for RM-01 in the fixture: state “late”, advice given, no finding.
Should have been caught by: the task list (T029), then the tests.

**D6. The Excel file leaves out two things of page 20. Medium.**
Overdue deliveries and dated ones stand in one “incoming” column; only a general note says so, and a row does not show how much of it has no date (“To confirm” is only what orders use). The action “Review hold” and its quantity, which the screen shows, have no column.
See it: a material with 50 overdue that nobody uses: incoming 50, nothing else in the row.
Should have been caught by: the task list (T016 looked at rows and order, not at page 20).

**D7. The sheet promises tests that are not there. Medium.**
22 of 29 faults went unseen by the 127 tests of the server. Excel: incoming without the overdue part, “to confirm” and “to bring forward” exchanged, usable stock replaced by on hand, 0 in place of “unknown”, short-from and orders-waiting empty. Refusals: two sheets, an error cell, 32 MB, 300 MB, a code twice in stock or hold, a transfer twice, transfer rows without a header. Others: the order of the list, days overdue, the notes of who signed in, published or went back, the eight hours, an ambiguous group. All of these work today; the next change can break them unseen. The browser test covers the rows of the file and their order, not its figures.
See it: exchange `Action.CONFIRM` and `Action.ADVANCE` in `excel.py` and run the suite.
Should have been caught by: tests.

**D8. The files in use are taken a second time. Light.**
Publish five files, then send the four without the unchanged classification for the same day: accepted as a new upload, though the sentence “These files are the plan in use already” is promised.
Should have been caught by: tests (the case tested is four files after four).

**D9. Three small ones. Light.**
(a) An order that is short **and** waits for an overdue delivery keeps only the reason “not covered” or “differs”: 33 orders of the plant. Page 12 wants the separate warning. No page shows it yet; put it right before piece 2. Caught by: review. (b) The refusal “two categories” also looks at Done and Draft orders and at semi-finished parts, so a closed order can stop an upload; page 8 speaks of one pool. Caught by: review. (c) Any account that may publish can publish the preview of another one, and page 5 binds it to its user. Read in the code, not tried. Caught by: plan (one user now, so name it).

## What I could not check

- Real Excel on Windows: not run. I read the file back with another program.
- The hour of a preview, a closed account and the lost database: only through the suite.
- The plant's own files on the trial copy: it is for made-up data, so P12 stays open.
- A plan of 31 December (A45), as the server refuses a day after today: only through the calculation.
- The pages themselves, the phone, the release and the backup belong to the other reader. I read the panel's code for D4, I did not see it on a screen.

The trial copy now holds my made-up plans, and the passwords of ann and rita are changed.
