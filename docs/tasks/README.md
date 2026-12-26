# The tasks of piece 1

How a task is written and when it is done: Hadi's `build-line`. A task starts only when the evidence of the one before it is written here.

The list was made on 23 December 2026, **after** T001 to T009 were built: piece 1 was built in one go, without tasks, and the owner asked for them. Their evidence is what exists today, and what had no test became a task of its own.

| Task | What it is | State | Evidence |
|---|---|---|---|
| T001 | Read the five Odoo files and refuse what cannot be trusted | Done, after the fact | `test_acceptance.py`: the files, 11 tests. The company's own files read whole |
| T002 | Give stock and deliveries to the orders, in their turn | Done, after the fact | `test_acceptance.py`: A1 to A54 without those in [tests.md](../tests.md); every line equal to the old results |
| T003 | Month by month, and what to do | Done, after the fact | Pages 15, 16 and 41 of the specification; every month of every material equal. The steps under an action had none: T010, T011 |
| T004 | Keep a plan, publish it, go back to an earlier one | Done, after the fact | `test_server.py`: I02, I03, 9 tests. What is shown after a refused upload had none: T012 |
| T005 | Sign-in, a password of one's own, who may publish | Done, after the fact | `test_server.py`: I08, 7 tests |
| T006 | The Excel file of the materials | Done, after the fact | `test_server.py`: cells and notes. That it holds the rows on the screen had none: T016. Real Excel: not run |
| T007 | The Materials page and a material's details | Done, after the fact | `pages.test.tsx`, `nexus.spec.ts` in light, dark and on a phone |
| T008 | The Data page | Done, after the fact | `pages.test.tsx`, `nexus.spec.ts` |
| T009 | The image, a backup that comes back, the checks | Done, after the fact | The job `whole` of the checks: start, use, back up, spoil, restore. That a dead worker stops a release had none: T014 |
| [T010](T010-steps-of-the-period.md) | The steps under an action belong to the months on the page | Done | Before: at one month the action said nothing, and the delivery under it said 30 late. After: equal for 1, 2, 3, 5 and 12 months. |
| [T011](T011-true-words.md) | What the page says about buying and checking is true | Done | Before: “No delivery is open” stood above an open delivery, and a difference of the two reports was named where it held nothing back. After: neither. |
| [T012](T012-one-upload.md) | A refused upload does not come back | Done | Before: the refused files stood on the page again after better ones were published. After: one place for an upload, held by the database too. |
| [T013](T013-finding-in-its-file.md) | A finding names the file and the order it stands in | Done | Before: both faults named the stock file and no order. After: the orders file, the row and the number. |
| [T014](T014-dead-worker.md) | A release with a dead worker is a failed release | Done | Before: a worker that ends at once passed, because the one before it was seen a moment ago. After: it stops the start. |
| [T015](T015-plan-changed.md) | When the plan changed, every page reads it again | Done | Before: the Data page said that the plan had been read again, and had not read it. After: every page reads it. |
| [T016](T016-excel-is-the-screen.md) | The Excel file holds the rows on the screen | Done | Before: a table sorted by its orders was written to Excel in the order from before the sorting, and filtered rows stayed in. After: the rows and the order of the screen, and the notes say when a column was filtered. |
| [T017](T017-one-search.md) | One search, also on a phone | Done | Before: the same words found a material on the page and nothing with Ctrl and K, and a phone had no way to the search. After: one rule, and a button on the small bar. |
| [T018](T018-simplify.md) | Simpler code, the same behaviour and figures | Done | The same 45 tests of the calculation, 32 of the server and 16 of the pages, and the comparison with the old results: no difference. |
| [T019](T019-review.md) | Someone who did not build it looks for what is wrong | Done | Two reviewers who had not built it, one for the calculation and the server, one for the pages and the release: 12 and 26 findings, some of them the same. The arithmetic held: 4,000 made-up plans against a calculation of their own, no difference. |
| [T023](T023-queue-that-recovers.md) | An upload cannot get stuck, and only a fresh preview is published | Done | Before: all five were as the reviewers said. After: the worker starts each round from what the database holds, and a publish is checked against the plan that is in use at that moment. |
| [T024](T024-nothing-disappears.md) | What is asked for never disappears | Done | Before: all four as the reviewers said. After: a line without a category counts as unread on its material and marks its order; a material whose lines all miss something has its row; a quantity in another unit is “unknown”; a fault does not hide the deliveries. |
| [T025](T025-enough-is-enough.md) | “Enough” means that no order waits | Done | Before: a material with 5 to bring forward was “Enough”. After: “Waits for a delivery”, with a tab that also holds what hangs on a late one. |
| [T026](T026-no-day-in-the-past.md) | Nobody is asked for a day that has passed | Done | Before: the day asked for could be long past. After: a day only when it is still to come, and otherwise “as soon as possible, for an order of …”. |
| [T027](T027-same-material.md) | An address means the same material tomorrow | Done | Before: after a plan with one code more, another material stood in the open panel. After: the address holds the code and the unit, a material that is gone says so, and nothing old stands under a period that could not be read. |
| [T028](T028-words.md) | Every sentence is true, and one thing has one name | Done | Before: the sentences the reviewers named were untrue. After: each says what the calculation knows; deliveries are called deliveries everywhere, and a transfer that is over is not called unready. |
| [T029](T029-files-that-say-what-is-wrong.md) | Files that are refused say what to put right, all at once | Done | Before: a hold file with nothing in it stopped every upload, and the other faults were as the reviewers said. After: everything that is wrong is said in one answer, with the file and the row; numbers above 1,000,000,000,000, days outside 2000 to 2099 and cells with an error are refused by their row or file. |
| [T030](T030-table-that-fits.md) | The table shows what the person came for | Done | Before: 1,585 pixels of columns for 1,352 of room; a second action cut off without a mark; on a phone neither the month nor what to do. After: six months in sight at 1440 with no heading cut, “+1” for what does not fit (the one that was filtered for comes first), the month and what to do right after the code on a phone, and a filter or a sorting that ends with the page while widths stay. |
| [T031](T031-pages-that-keep-up.md) | The pages keep up with the person | Done | Before: nine page tests failed, one for each point the reviewers raised. After: all pass. The menu shows a count at Data, a message says when an upload is ready, refused or gone, and the page names the hour until which it waits. |
| [T032](T032-release-that-tells-the-truth.md) | The release tells the truth, and the way back is real | Done | Before: with the old script the first release ended in “no image”, and none of the others could be played. After: eleven releases that go well or badly are played with a stand-in for docker, and each ends with the version that the script names: does not start, changed the tables, old containers go on, cannot be built, no backup, no database, both versions broken. |
| [T033](T033-tests-that-test.md) | The tests test what their names say | Done | After: the scenarios A2, A9, A15, A22, A23, A35, A39, I01 and I04 are tested as the specification has them. One of them found a fault: a delivery line without a code was kept without its quantity (A35), and is now kept with it. |
| [T020](T020-security.md) | Sign-in, upload and export are looked at for safety | Done | One reader who did not build this read the whole branch for safety (Claude Code's own security review, 23 December 2026). No finding of high weight; one of medium weight, repaired: every account made on the server could publish. Now an account only reads unless it is given the right. |
| [T021](T021-release-road.md) | The road to the server, with a key that can only release Nexus | Waiting | Changed on the way: no key that opens the server is made. GitHub moves the branch `live` when every check of main has passed, and the server looks for it every minute with a key that can only read this repository (`scripts/follow.sh`). A key that starts one command would still have been a door into a server on which the factory's own application runs. |
| [T022](T022-documents.md) | The documents, the test sheet and the log of what went wrong | Done | `product.md`, `design.md`, `system.md`, `tests.md`, `release.md`, `hadi.md` and `build-log.md`. Every scenario A1 to A54 and I01 to I10 stands in `tests.md` with its test or the piece it belongs to. |
| [T034](T034-hold-and-nobody-asks.md) | What a hold would cover, and a material nobody asks for | Done | Before: 20 of 30 holds had another figure than the old results, and one material that nobody asks for stood under “To check”. After: 29 of 30 are the same, the last one with its rule in `docs/compare.md`, and all five actions are compared. Three server tests and two page tests failed before and pass now. |
| [T035](T035-release-that-is-cut-off.md) | A release may be cut off anywhere | Done | Before: the two readers saw all three on real Docker. After: a release is cut off at each of its calls of docker, ten with a good version and eleven with one that is broken and changes the tables; each time the clock alone ends it with the version that `.env` names. |
| [T036](T036-figures-that-are-known.md) | What is not known is not zero, and no day in the past | Done | Before: 3 of the new tests failed on wrong figures and the fourth on a wrong edge that an old test held in place. After: all pass, and `compare.py` was widened to everything the old results hold: 41 kinds of figures. |
| [T037](T037-excel-of-page-20.md) | The Excel file of page 20, and tests that hold it | Done | Before: 22 of the 29 faults of the other reader were noticed by nobody. After: those that were named in the report, and some more, were put in one at a time, 29 in all, and each one makes the tests fail. The Excel file has two more columns at its end, “Overdue, no new date” and “Hold that would cover it”; the first four and the months stand as page 20 wants them, with overdue deliveries counted in the first month. |
| [T038](T038-pages-in-every-state.md) | Every page in every state | Done | Before: of the 18 new tests of the pages, 14 fail on the version before. After: all pass. The browser test now measures every head of every table on every picture, also in the panels and on the phone, and works on 1,200 made-up materials with long codes at 1280, 1440 and 1920. |
| [T039](T039-what-the-documents-leave-out.md) | What the documents leave out | Done | `compare.md` names every difference and what is not compared, with the times of P12. `release.md` has the steps that were missing, and says what is not done yet: a copy of the key and of the backups outside the server. `product.md` names the three promises of the plan that stood nowhere. Whether someone else can follow it is for the second look (T041). |
| [T042](T042-drawings-and-checklist.md) | The drawings, the decisions, the checklist | Done | A reader against the code: 26 points, all changed. |
| [T043](T043-a-server-that-cannot-be-filled.md) | A server that nobody can fill or stop from outside | Done | 1,000 MB from nobody: refused after a few MB, where a process was killed before. Forty requests that send nothing: no wait, where it was 40 seconds. |
| [T044](T044-what-the-files-say.md) | What stands in the files is said | Done | Seven tests failed before and pass now. |
| [T045](T045-the-day-and-the-way-back.md) | The day of the files, and the way back | Done | Six tests failed before and pass now. |
| [T046](T046-pages-after-the-look.md) | The pages, after the look at the pictures | Done | Three page tests failed before and pass now. |
| [T047](T047-tests-that-see-their-rule.md) | Tests that see their rule | Done | 27 faults that nobody noticed, put in one at a time: each is noticed now, by 18 new tests. |
| [T048](T048-against-all-he-asked.md) | Against everything he asked for | Done | “if it comes” in the cell; two tests failed before. |
| [T049](T049-what-the-second-look-found.md) | What the second look found | Done | Eleven tests failed before and pass now. Two of the four stops were made by the repairs of round 1. |
| [T040](T040-walk-by-the-method.md) | Every page against the method for pages, whole | Done | Review 1, look: 20 findings, repaired or named in T046. |
| [T041](T041-second-look.md) | A second look at the repairs | Done | `docs/review/README.md`: twice, by five others. |
| [T097](T097-search-by-category.md) | The search finds a material by its category | Done | Before: a category in the search found nothing. After: its materials, in the list, the Excel file and with Ctrl and K. |

# The tasks of piece 2

Planned on 24 December 2026, before any code. The owner's yes: the same day, 17:19 in Riyadh. At 19:56 he said to follow the book in everything. So T053 to T066 and T068 to T072 were written again; their files keep their names and numbers, also where the page has another name now. T101 to T103 are new. T059 waits for the repairs to Materials and Data. “Release” is the merge the task goes out with; “Book” names the rules (C), scenarios (A, I) and pages (p) of the specification of 17 December 2026 that the task has to prove.

| Task | What it is | After | Release | Book | State |
|---|---|---|---|---|---|
| [T050](T050-step-of-an-order.md) | The step of an order, and what holds it | none | 1 | C1, C2, C11, C23, C24, C30, C39, C43, C45, A7, A11, A12, A18, A30, A32, A38, A46, A50, A52; p12, p13, p14 | done |
| [T051](T051-material-changes-hands.md) | If material changed hands: the calculation | T050 | 4 | C3, C16, C17, C18, C35, A43; p3 (nothing is moved by itself), p9, p10 | done |
| [T052](T052-tables-of-piece-2.md) | Where the steps are kept, also for the plans that are there | T050, T073 | 1 | C3, C5, A10, I01, I02, I03; p5, p13, p23 | done |
| [T053](T053-orders-answers.md) | MO Readiness: the list of orders, from the server | T052 | 1 | C2, C5, C10, C11, C30, C39, A9, A17, A18, A39, A40; p12, p13, p18 (MO Readiness) | done |
| [T054](T054-order-answers.md) | MO Readiness: one order, from the server | T052 | 1 | C1, C4, C7, C8, C30, C33, C44, A7, A8, A13, A38, A40, A46; p10 to p14, p18 (MO Readiness) | done |
| [T055](T055-buying-answers.md) | Procurement, from the server | T052 | 2 | C19, C21 to C27, C36, C43, C45, C47, A19, A28, A30 to A32, A34, A35, A50, A52, A54; p14, p15, p16, p18 (Procurement Follow-up), p41 | done |
| [T056](T056-today-answers.md) | Overview, from the server | T052, T055 | 3 | C5, C39, A9, A46; p14, p17 (Overview) | done |
| [T057](T057-reasons-and-marks.md) | Why an order did not start, and which message was copied | T052 | 1 | p21 (the server decides who may, the record of changes), p22 (two people at once); the reason itself is not in the book | done |
| [T058](T058-lists-in-excel.md) | The new lists in Excel | T053, T055, T056, T060, T062, T063, T064, T072 | 4 | C5, C15, C46, A9, A22, A40, A53, I02, I05, I10; p20 | done |
| [T059](T059-frame-for-new-pages.md) | The frame for the new pages | none | 1 | p18 (navigation, visual contract), I10 | done |
| [T060](T060-orders-page.md) | The page MO Readiness | T053, T057, T059 | 1 | C2, C10, C39, C45; p12, p18 (MO Readiness), I05 | done |
| [T061](T061-order-panel.md) | The panel of an order | T054, T059 | 1 | C30, C33, C45, A7, A38, A46; p12, p13, p18 (one panel) | done |
| [T062](T062-call-suppliers.md) | Procurement: By Supplier, and the message | T055, T057, T059 | 2 | C23, C24, C47, A30, A32; p14, p18 (Procurement Follow-up) | done |
| [T063](T063-buy-and-quality.md) | Procurement: By Material | T055, T062 | 2 | C13, C14, C36, A19, A52; p14, p18 | done |
| [T064](T064-today-page.md) | The page Overview | T056, T059 | 3 | C39, C45; p17 (Overview) | done |
| [T065](T065-hands-in-the-panel.md) | If material changed hands: in the panel of an order | T051, T054, T061 | 4 | C35, A43; p3 | done |
| [T066](T066-search-and-links.md) | Search finds orders and suppliers, and the pages know each other | T060, T061, T062 | 4 | p13 (SEC item), p17, p18 (search, one panel with a way back) | done |
| [T067](T067-sample-of-the-plant.md) | Made-up files of the plant's size, and the time it takes | T050; the repairs' sample | 1 | p24 (made-up data), p41 | done |
| [T068](T068-release-orders.md) | Release 1: MO Readiness | T050, T052, T053, T054, T057, T060, T061, T067 | 1 | The lines of the tasks it holds | done |
| [T069](T069-release-buying.md) | Release 2: Procurement | T055, T062, T063, T068 | 2 | The lines of the tasks it holds | done |
| [T070](T070-release-today.md) | Release 3: Overview | T056, T064, T069, T103 | 3 | The lines of the tasks it holds | done |
| [T072](T072-materials-by-the-book.md) | Material Explorer, as page 17 has it | T052, T059 | own (Materials) | C24, C32, C33, C34, A41, A42; p11, p14, p17, p18, p20 | done |
| [T101](T101-material-plan.md) | Material Plan | T072 | own (Materials) | C19, C24, C32 to C34, C45, A42; p11, p18 (Material Plan) | done |
| [T102](T102-shortage-analysis.md) | Shortage Analysis | T055, T072 | own (Materials) | C5, C13, C14, C46, A9; p14, p18 (Shortage Analysis), p20 | done |
| [T103](T103-day-plan-and-menu.md) | The day of the files and the plan on every page, the menu, and what the app opens on | T059 | 1; opening on Overview with 3 | p17, p18 (navigation) | done |
| [T073](T073-older-day-is-refused.md) | An older day is always refused | none | own | p5; A45 | done |
| [T100](T100-missing-quantity-is-refused.md) | A file with a missing quantity or unit is refused | none | own | p8; C1, C27, C28, C46, A40, I04 | done |
| [T071](T071-piece-2-whole.md) | Piece 2 as a whole, and its papers | T058, T065, T066, T070, T072, T073, T101, T102, T103 | 4 | Every line named in T050 to T066; p24, p40 | done |
| [T107](T107-checks-know-what-a-push-needs.md) | The checks know what a push needs | T100 | with the pieces | none | done |
| [T108](T108-a-list-is-printed-whole.md) | A list is printed whole | T059 | with the pieces | p20 | done |

## What can be built side by side

No two tasks of one row write the same file. Each answer of the server has its “Calls” in its task, so a page is built on made-up answers and does not wait for them. The two files that several tasks touch, `nexus/urls.py` and `App.tsx`, get one line from each.

| Step | Side by side | Then |
|---|---|---|
| 1 | T050 (calculation), T059 (frame), T073 (older day; before T052, both write `planning/views.py`) | T073 is a small release of its own, with its own trial |
| 2 | T051, T052, T067; the pages T060, T061, T062, T064 are begun on made-up answers; T103 (it writes the frame, `App.tsx`) | |
| 3 | T053, T054, T055, T057, T072 (Material Explorer) | **Release 1: MO Readiness** (T068), as soon as T053, T054, T057, T060, T061, T067 and T103 are there |
| 4 | T056 (after T055: both read the actions from `engine/advice.py` and `planning/steps.py`), T063, T065; T101 after T072 | **Release 2: Procurement** (T069), **Release 3: Overview** (T070) |
| 5 | T102 (after T055 and T072) | **Release of the materials**: T072, T101 and T102 together |
| 6 | T058, T066 | **Release 4** (T071): Excel, material that changes hands, search |

“After” says what a task needs to be finished; a page may be begun as soon as T059 is there. A task that is merged before its release changes nothing that anyone sees: what is not released is off (T059). T073 is seen at once and is tried as a release. T072, T101 and T102 go out together, tried as one release; they wait for no other page, but T102 needs T055. The three reports of piece 3 read the same answers (T052) and hold up none of these.

# The tasks of piece 3

Planned on 24 December 2026; built after piece 2, as the specification has it (the owner, the same day). Written so that it can be built beside piece 2 where the files differ.

| Task | What it is | After | Release | Specification | State |
|---|---|---|---|---|---|
| [T080](T080-periods-in-the-ledger.md) | Half months, weeks and a later first month in the ledger | none | 1 | C5, C20, C24, C37, A26, A27, A44, I09; p11, p17, p20 | done |
| [T081](T081-periods-on-materials.md) | Materials by half month and week, and a range of one's own | T080, T059, T072 | 1 | C20, C46, A44, I05, I09; p11, p17, p20 | done |
| [T082](T082-tables-of-piece-3.md) | The tables of piece 3 | T052 | none | C41, C42, A48, I06; p13, p23 | done |
| [T083](T083-left-out-in-the-judgement.md) | Excluded materials in the judgement | T082, T051, T055, T056, T081 | 2 | C40, C41, C42, A47, A48, A49, I06; p12, p13 | done |
| [T084](T084-left-out-page.md) | Settings: materials left out | T083, T060, T062, T064, T081 | 2 | C41, A48, I08; p13 (Global exclusions), p21 | done |
| [T085](T085-written-twice-found.md) | One need written in an order and in a reservation: found | T083 | 3 | C2, C7, A11, A12, A13; p13 (Proven overlap) | done |
| [T086](T086-written-twice-taken-off.md) | One need written twice: taken off with proof | T084, T085 | 3 | C6, C7, A13, A14; p13, p23, p42 | done |
| [T087](T087-written-twice-page.md) | Data: written twice? | T086, T059 | 3 | p13, p18; I08 | done |
| [T088](T088-kept-views.md) | Kept views | T084, T063 | 4 | p3, p19, p23 | done |
| [T089](T089-three-reports.md) | The three reports, from the server | T053, T055, T058, T083, T080 | 4 | C5, C32, C42, C46, A9, A40, I05; p14, p19 (mo, overdue, purchase), p20 | done |
| [T090](T090-reports-page.md) | The Reports page | T088, T089 | 4 | p18 (visual contract), p19; I10 | done |
| [T091](T091-rules-page.md) | How Nexus counts | T084 | 4 | C1 to C47 in words; p22 (Settings boundaries) | done |
| [T092](T092-release-periods.md) | Release 1 of piece 3: periods | T081 | 1 | The lines of the tasks it holds | done |
| [T093](T093-release-left-out.md) | Release 2 of piece 3: materials left out | T084, T068, T069 | 2 | The lines of the tasks it holds | done |
| [T094](T094-release-written-twice.md) | Release 3 of piece 3: written twice | T087 | 3 | The lines of the tasks it holds | done |
| [T095](T095-release-reports.md) | Release 4 of piece 3: reports, kept views, rules | T090, T091 | 4 | The lines of the tasks it holds | done |
| [T096](T096-piece-3-whole.md) | Piece 3 as a whole, and its papers | T092, T093, T094, T095 | 4 | Every line named in T080 to T091; p24, p40 | done |

## What can be built side by side

| Step | Side by side | Then |
|---|---|---|
| 1 | T080 (ledger), beside T050 of piece 2 | |
| 2 | T081, as soon as T059 and T072 are there; T082 after T052 | **Release 1: periods** (T092), without waiting for piece 2 |
| 3 | T083, when T051, T055 and T056 of piece 2 and T081 are there (it changes what they judge); then T085 (both write `store.py` and `jobs.py`) | |
| 4 | T084, after the pages MO Readiness, Procurement and Overview; then T088 (both write the pages MO Readiness and Procurement) and T091 | **Release 2: left out** (T093) |
| 5 | T086 (after T084: both change the panel of a material), then T087; T089 beside them | **Release 3: written twice** (T094) |
| 6 | T090 | **Release 4: reports, kept views, rules** (T095), then T096 |

# The tasks after piece 3

On 24 December 2026, 18:52 in Riyadh, the owner said to bring back both: the eight reports, and the team (`product.md`, “Piece 4 and the eight reports”). No code before he has seen a plan and a drawing.

| Task | What it is | After | Release | Specification | State |
|---|---|---|---|---|---|
| [T104](T104-eight-reports.md) | The eight reports of page 19: split into T110 to T115 | T089, T090, T096 | own | C4, C5, C36, C43; p14, p19, p20 | planned |
| [T105](T105-the-team.md) | The team: split into T116 to T127 | T096 | none | I07; p19 (rights of a report), p21, p22 | planned |
| [T106](T106-own-range-on-overview.md) | A range of one's own on Overview, and on the lists it opens | T056, T080, T081 | own | C20, A44; p11, p17, p20 | done |

Planned on 24 December 2026; the owner said yes to the plan and its four points on 25 December 2026. Every line of pages 19, 21 and 22 stands in [piece-4-book.md](../piece-4-book.md), with its task or with why not.

| Task | What it is | After | Release | Specification | State |
|---|---|---|---|---|---|
| [T110](T110-one-frame-for-eight-reports.md) | One frame for eight reports, from the server | T089 | own, the eight reports (T115) | C5, C46; p19, p20 | done |
| [T111](T111-report-requirements.md) | Requirements: every need, and where it comes from | T110 | own, the eight reports (T115) | C1, C4, C5; p13, p19, p23 (source row) | done |
| [T112](T112-report-projection.md) | Projection: a material, a month, a row | T110 | own, the eight reports (T115) | C5, C19, C20, C24; p11, p19, p20 | done |
| [T113](T113-reports-for-purchasing.md) | Procurement meeting, Expedite delivery, QC hold impact, Verify supply | T110, T055 | own, the eight reports (T115) | C21 to C27, C36, C43, A28 to A32, A46, A50, A52; p14, p19 | done |
| [T114](T114-reports-page.md) | The Reports page: eight, one opened, views kept | T110, T088, T090 | own, the eight reports (T115) | p3, p18 (visual contract), p19; I10 | done |
| [T115](T115-release-eight-reports.md) | The eight reports held against their pages, and released | T111, T112, T113, T114, T096 | own, the eight reports (T115) | C5, C46; p19, p20; the lines of the tasks it holds | done |
| [T116](T116-tables-of-the-team.md) | The tables of the team | T082 | none | p5, p21, p22, p23 (identity and tasks); I07 | done |
| [T117](T117-rights-in-one-place.md) | Rights in one place, and every address looks | T116 | own, the team (T127) | p21 (matrix, server-side authorization); I08 | done |
| [T118](T118-accounts-from-the-server.md) | Accounts: made, changed, closed, from the server | T117 | own, the team (T127) | p21 (accounts, profile, last administrator, sessions, rate controls); I08 | done |
| [T119](T119-accounts-page.md) | Settings: Accounts, who may do what, and my account | T118, T084 | own, the team (T127) | p18 (visual contract), p21, p22 (Settings boundaries) | done |
| [T120](T120-activity.md) | Activity: who did what, with its result | T117 | own, the team (T127) | p21 (record, view activity history), p22 (audit changes); I07 | done |
| [T121](T121-tasks-from-the-server.md) | Tasks: given, handed over, completed, from the server | T116, T117 | own, the team (T127) | p5, p22 (every row of its table, clock test); I07 | done |
| [T122](T122-tasks-page.md) | The Tasks page | T121 | own, the team (T127) | p18 (visual contract), p22 (My Tasks, Team Tasks, Completed, detail) | done |
| [T123](T123-task-from-a-panel.md) | A task from an order, a material, a supplier, a delivery, a report | T122, T114 | own, the team (T127) | p13, p18 (one panel), p22 | done |
| [T124](T124-notices.md) | Notices: the bell and the list | T121, T118 | own, the team (T127) | p22 (visible refresh notice); the longer document (notices inside the application only) | done |
| [T125](T125-errors-that-happened.md) | Errors that happened | T116 | own, the team (T127) | p21 (no credentials in logs); the longer document (page of errors) | done |
| [T126](T126-guides.md) | Guides, for whoever uses it and whoever runs it | T119, T122, T124 | own, the team (T127) | p24 (setup, backup, restore, rollback); the longer document (guides) | done |
| [T127](T127-release-the-team.md) | The team as a whole, held against pages 21 and 22, and released | T118, T119, T120, T122, T123, T124, T125, T126, T096 | own, the team (T127) | I07, I08; p21, p22, p24 | done |
| [T128](T128-a-page-is-filled.md) | What a page holds fills its width | T126 | own, the next one | A031 | done |
| [T129](T129-first-page-in-two-views.md) | The first page in two views: who frees the orders, and week by week | T064, T106, T128 | own, alone | A060; P060; p17 (six figures, critical materials, overdue suppliers) | done |
| [T130](T130-cards-over-figures.md) | A card over whatever the pointer rests on | T129 | own | A076; P073 | done |
| [T131](T131-order-map-and-side-by-side.md) | The map of an order, and two of a kind side by side | T061, T063, T129 | joint, 25 December | A130, A131; P080, P081 | done |
| [T140](T140-orders-over-dates.md) | MO Readiness as strips over dates | T061, T063, T131 | joint, third batch of 25 December | A140; P082 | done |
| [T141](T141-materials-as-a-map.md) | Material Explorer as a map of colours | T106, T129, T140 | joint, third batch of 25 December | A141; P083 | done |
| [T142](T142-earlier-plans.md) | The shortages of the plans that are kept, beside each other | T064, T106, T129 | joint, third batch of 25 December | A142; P085 | done |
| [T143](T143-large-screen.md) | The first page on a television | T129, T142 | joint, third batch of 25 December | A143; P086 | done |
| [T132](T132-my-dashboard.md) | My dashboard: cards that each person puts and arranges, slicers over all of them, shown to colleagues | T129 | joint, fourth batch of 25 December | A061; P061 | done |
| [T150](T150-marks-stars-notes.md) | What changed since the plan before, stars with a page of their own, and notes of the team | T127 | joint, fifth batch | A095, A096, A097 | done |
| [T151](T151-whats-new.md) | A window that says what each release brought, and a check that none goes out without it | T126 | joint, with the first release of reports changed by the assistant | A171; P065 | done |
| [T152](T152-reports-changed-by-words.md) | The reports changed by the assistant before the eyes of the person: columns, order, rows, figures, charts, colours, bars; one off the list and back; Undo, Original, and Excel as it is seen | T114, T132, T151 | joint, with T151 | A172; P066 | done |
| [T153](T153-reports-built-by-words.md) | Reports built by the assistant from nothing, also in the place of another one; a report for everyone by a press of a Super Admin; figures and charts over Requirements | T152 | alone, after T152 | A172; P067 | done |

## What can be built side by side

Reports and team do not touch each other until T123 and can be built at the same time. No two tasks of one row write the same file, but for one line each in `nexus/urls.py` and `App.tsx`.

| Step | Reports | Team |
|---|---|---|
| 1 | T110 | T116, then T117: both write what every address asks |
| 2 | T111, T112, T113 (one file each in `planning/reports/`), and T114 on made-up answers | T118, T120, T121 (one file each in `backend/team/`), T125; T122 on made-up answers |
| 3 | **T115: the release**, or together with T127 | T119, T123, T124. T123 waits for T114 too |
| 4 | | T126, then **T127: the release** |

**What does not wait for the owner's answers:** T110 to T115 read answers that are there and change no right. T116 to T125 can be built with the rights of today (R066). What waits for his yes: opening the table of rights (one constant in T117), and each account and each right for a named person, after the release.
