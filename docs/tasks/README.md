# The tasks of piece 1

How a task is written and when it is done: Hadi's `build-line`. A task starts only when the evidence of the one before it is written here.

The list was made on 23 December 2026, **after** T001 to T009 were built: piece 1 was built in one go, without tasks, and the owner asked for them. Their evidence is what exists today, and what had no test became a task of its own.

| Task | What it is | State | Evidence |
|---|---|---|---|
| T001 | Read the five Odoo files and refuse what cannot be trusted | Done, after the fact | `test_acceptance.py`: the files, 11 tests. The company's own files read whole |
| T002 | Give stock and deliveries to the orders, in their turn | Done, after the fact | `test_acceptance.py`: A1 to A54 without those in [tests.md](../tests.md); 111,153 lines equal to the old results |
| T003 | Month by month, and what to do | Done, after the fact | Pages 15, 16 and 41 of the specification; 10,014 months of 1,669 materials equal. The steps under an action had none: T010, T011 |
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
| [T018](T018-simplify.md) | Simpler code, the same behaviour and figures | Done | The same 45 tests of the calculation, 32 of the server and 16 of the pages, and the comparison with the old results: 9,231 orders, 1,669 materials over six months and 111,153 lines, no difference. |
| [T019](T019-review.md) | Someone who did not build it looks for what is wrong | Done | Two reviewers who had not built it, one for the calculation and the server, one for the pages and the release: 12 and 26 findings, some of them the same. The arithmetic held: 4,000 made-up plans against a calculation of their own, no difference. |
| [T023](T023-queue-that-recovers.md) | An upload cannot get stuck, and only a fresh preview is published | Done | Before: all five were as the reviewers said. After: the worker starts each round from what the database holds, and a publish is checked against the plan that is in use at that moment. |
| [T024](T024-nothing-disappears.md) | What is asked for never disappears | Done | Before: all four as the reviewers said. After: a line without a category counts as unread on its material and marks its order; a material whose lines all miss something has its row; a quantity in another unit is “unknown”; a fault does not hide the deliveries. |
| [T025](T025-enough-is-enough.md) | “Enough” means that no order waits | Done | Before: a material with 5 to bring forward was “Enough”. After: “Waits for a delivery”, with a tab that also holds what hangs on a late one. |
| [T026](T026-no-day-in-the-past.md) | Nobody is asked for a day that has passed | Done | Before: the day asked for could be long past. After: a day only when it is still to come, and otherwise “as soon as possible, for an order of …”. |
| [T027](T027-same-material.md) | An address means the same material tomorrow | Done | Before: after a plan with one code more, another material stood in the open panel. After: the address holds the code and the unit, a material that is gone says so, and nothing old stands under a period that could not be read. |
| [T028](T028-words.md) | Every sentence is true, and one thing has one name | Done | Before: the sentences the reviewers named were untrue. After: each says what the calculation knows; deliveries are called deliveries everywhere, and a transfer that is over is not called unready. |
| [T029](T029-files-that-say-what-is-wrong.md) | Files that are refused say what to put right, all at once | Done | Before: a hold file with nothing in it stopped every upload, and the other faults were as the reviewers said. After: everything that is wrong is said in one answer, with the file and the row; numbers above 1,000,000,000,000, days outside 2000 to 2099 and cells with an error are refused by their row or file. |
| [T030](T030-table-that-fits.md) | The table shows what the person came for | Ready | |
| [T031](T031-pages-that-keep-up.md) | The pages keep up with the person | Done | Before: nine page tests failed, one for each point the reviewers raised. After: all pass. The menu shows a count at Data, a message says when an upload is ready, refused or gone, and the page names the hour until which it waits. |
| [T032](T032-release-that-tells-the-truth.md) | The release tells the truth, and the way back is real | Done | Before: with the old script the first release ended in “no image”, and none of the others could be played. After: eleven releases that go well or badly are played with a stand-in for docker, and each ends with the version that the script names: does not start, changed the tables, old containers go on, cannot be built, no backup, no database, both versions broken. |
| [T033](T033-tests-that-test.md) | The tests test what their names say | Done | After: the scenarios A2, A9, A15, A22, A23, A35, A39, I01 and I04 are tested as the specification has them. One of them found a fault: a delivery line without a code was kept without its quantity (A35), and is now kept with it. |
| [T020](T020-security.md) | Sign-in, upload and export are looked at for safety | Ready | |
| [T021](T021-release-road.md) | The road to the server, with a key that can only release Nexus | Waits for T020 | |
| [T022](T022-documents.md) | The documents, the test sheet and the log of what went wrong | Waits for T021 | |
