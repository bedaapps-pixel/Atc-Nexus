# The checklist of piece 1

From `checklist.md` of the factory, 23 December 2026. Three people sign, each in their own column and their own commit: who built, a reviewer who did not build, the coordinator. A tick is a proof that opens, never the word “done”. An empty box means: not handed over.

This piece began at 16:13 (Riyadh) on 23 December, before the list existed. Where something was done late, or not, it says so.

| No. | Line | Built by: proof | Reviewer: what I opened | Coordinator |
|---|---|---|---|---|
| | **Before the plan reached him** | | | |
| 1 | Every ask of his that touches this piece is a row below | **Late.** Rows 101 to 121, written after the code | no: rows 101 to 121 are there, and say themselves “late” | |
| 2 | What each page is for, with “Done when” | **Late.** `product.md`, `design.md`: written after his yes. The plan Doc he read had the pages and when each piece is finished | in part: product.md and design.md read, they show it; late as said. The Doc he read: his four pages of plan opened, pages and “finished when” are in them | |
| 3 | Rules numbered, each with a worked example; what is assumed is marked and asked | `system.md`, R001 to R019; numbered **late** (T042). The assumptions stood in the third tab of the plan he read; two of the eight questions concerned this piece's rules, and he took both recommendations | ok: system.md, R001 to R019, each with an example; held against the running copy | |
| 4 | Technical decisions with their reasons | Four in the plan he read; all ten in `system.md` **late** (T042) | ok: system.md, D001 to D010 with reasons; four stand in the plan. Late as said | |
| 5 | Drawing of the parts, and of the tables with their ties, in the page he reads | **Late.** `system.md`, four drawings, T042; two of them in the plan Doc in Arabic, tab “رسمة البرنامج”, 23 December | in part: four drawings opened in system.md. The Arabic page of the Doc: cannot see from here | |
| 6 | Pictures of the pages, before and after | **Not kept** before the code (`design.md`, last part). Pictures of the pages as they are: each run of the checks. Before he is asked he gets a preview with a choice of looks (row 134) | no, as it says. Opened all 41 pictures: 1 shows a page still loading, 26 is broken | |
| 7 | Tasks cut, each with Feature, Rules, Effect, “Done when”, Test; a reader says ok | **Late, and in part.** `tasks/README.md`: T001 to T009 written after the fact, the rest before their code. They have “Done when” and Test; they have no “Effect”, and no reader said ok on a task before its code | in part, as it says: tasks/README.md and the tasks: “Done when” and Test, no “Effect” | |
| 8 | Old data, way back, what happens to records already there | `release.md`, “Beside the old Nexus, and in its place”. No old data is taken over: he said that nobody uses it | ok: release.md, the part named; nothing of it tried on the server | |
| 9 | His yes, with its date and what it covers | 23 December, 16:12, “ابدأ واعمل المفتاح”: the plan of four pieces, all eight recommendations, building piece 1. **Not** publishing | cannot see from here: his words are not in the repository | |
| | **While building** | | | |
| 10 | The method's page for this stage opened whole, version written | **In part.** Hadi 0.10.2. At the start: `hadi`, `hadi-look`. Mid-way: `build-line`. Whole, before T038: `hadi-look`, `arrange-screens`. For T042: `plan-system`. `plan-app`: not opened. `build-log.md` | in part, as it says: build-log.md says which pages were opened. It still says that plan-system was not | |
| 11 | Each task: test, run, “Built” and “Review” filled before the next one | “Built” in each task from T010 on. “Review” of each task by someone else: **no**; the readers came after T018, after T034 and at the end | in part, as it says: all tasks opened, “Built” is there, “Review” only in T042 | |
| 12 | Every place the change touches looked at | Pages, data, worker, search and filters, Excel, rights, history of who did what, figures: `check-1-pages.md`, `check-1-figures.md`. Links to other systems: not needed, it has none. Alerts: only on the page; mail or others not needed in this piece | ok: both check-1 pages opened, each place is in them | |
| | **Before publishing** | | | |
| 13 | Tests, code check and build green on the very commit; skipped ones counted | The run of the checks on the commit of the last review, in `review/README.md`. Skipped: 0 | ok: the checks of 35da1c1 on GitHub are green, `live` skipped as meant; 147 and 59 run here, none skipped. review/README.md is not there | |
| 14 | Reviewed for code, security, use and look, on the running copy | `review/README.md`: five readers, then four on the repairs, then one on the last ones; each count, what was repaired and what is left | in part: no review/ in this commit. My page is 1-general.md: must change | |
| 15 | Light, dark, phone, computer, empty, very many rows | `frontend/e2e/nexus.spec.ts` and its pictures; 1,200 materials at 1280, 1440 and 1920 | in part: spec and 41 pictures opened. Light sign-in not seen, column filter broken; 1,200 rows not on a phone | |
| 16 | Figures worked out a second way and compared | `compare.md` (the plant's files, 41 kinds of figures against the old results); `check-1-figures.md` (a calculation of the reader's own, 400 plans) | in part: compare.md and check-1-figures.md read; the plant's files cannot be seen here. My own calculation, 1,500 plans: 0 different | |
| 17 | Wrong input, two people at once, a link that fails | `test_t037_files_that_are_refused_each_with_its_reason`, `test_t029_…`, `test_i02_…`, `test_t048_two_at_the_very_same_moment`; `try-limits.sh`, `try-release.sh`, `try-worker.sh`; “does not answer” in `pages.test.tsx` | ok: the tests named are there and pass; try-worker.sh and try-release.sh run here | |
| 18 | Backup made, way back tried or named as not tried | `try-backup.sh`, `try-release.sh`, in every run of the checks. On the plant's server: **not tried** | ok: both run here, everything back. In a shell with NEXUS_VERSION set the way back fails (finding 15). The server: not tried, as it says | |
| 19 | What was not tested and what is open: named to him in the question | The last part of `tests.md` | in part: the last part of tests.md lists it; whether he was told cannot be seen from here | |
| 20 | His yes to publish | | cannot see from here: empty | |
| | **After** | | | |
| 21 | Seen working in the live copy, version and date | | cannot see from here: empty, not live | |
| 22 | Each defect logged with the stage that should have caught it | `build-log.md` | ok: build-log.md, defects with their stage | |
| | **His own asks for this piece** | | | |
| 101 | Somebody reads the file of the idea, understands it exactly, and answers from it | `tests.md`: 54 scenarios and 10 more, each a test or named as a later piece. The plan was held against the file by someone else: 18 findings, repaired | in part: tests.md opened, 54 and 10 are there, tests or a later piece. The 18 findings: cannot see from here | |
| 102 | A new application from nothing, in the same repository and at the same address | This branch; `compose.traefik.yaml` has the address. Live: after his yes | in part: the branch and compose.traefik.yaml opened; the address itself comes from a setting. Not live | |
| 103 | The old one goes from the server | **Waits.** `release.md`: it runs until this piece is live, then stops, and is removed with his own yes | ok as “waits”: the part is in release.md. The server: cannot see from here | |
| 104 | It publishes itself after his yes; “اعمل المفتاح” | `release.md`, T021, T035. **Changed:** the server fetches, so no key opens it. Nothing is installed yet | in part: release.md, T021, T035 opened; the road is played with a stand-in and passes. Nothing installed | |
| 105 | Simple, by small tasks | `tasks/`; see row 7 | in part: tasks/ opened; the first nine were written after the fact | |
| 106 | A test of everything, big and small, after building | `tests.md` is the sheet. The full test is a conversation of its own, led by the coordinator: **not run yet** | no, as it says: not run yet. The sheet is there | |
| 107 | Simplify, security and the other skills used | T018 (42 findings), T020 (one of medium weight), then the four reviewers | ok: T018 and T020 opened. The look at safety missed finding 1 | |
| 108 | Four special reviewers | `review/README.md`; their pages `1-code`, `1-security`, `1-use`, `1-look`, beside one general reader; again as `2-…` | cannot see from here: review/ is not in this commit | |
| 109 | Architecture, ERD, PRD | `product.md`, `system.md`; drawings **late** (T042) | ok: product.md, system.md with its drawings; late as said | |
| 110 | One checklist that everybody walks | This page | ok: this page, every row walked | |
| 111 | The company's data never on GitHub or in public | The repository is private. No supplier and no quantity of the plant. **One material code stood in `tasks/T024`; it is out since review 1, and stays in the history of the branch: taking it out there needs his yes.** Counts (how many orders and materials) stand in `compare.md` | in part: searched files and history: no code, no supplier, no Excel file. But numbers of its orders and materials stand in compare.md and tasks/ (finding 16) | |
| 112 | The name “Nexus” alone | `App.tsx`; pictures 1 and 5 | in part: App.tsx and picture 33 show “Nexus” alone; picture 1 shows only grey bars | |
| 113 | No navy | `look.ts` | in part: look.ts holds only corners and margins; the colours come from the library. Pictures: green, no navy, but for the broken 26 | |
| 114 | No bar on top at a desk, no title of the page | Picture 5 | ok: picture 5 | |
| 115 | Search opens with a shortcut, in the middle | Picture 8 | ok: picture 8 | |
| 116 | The whole width for the table | Pictures 16, at 1280, 1440 and 1920 | ok: the three pictures 16 | |
| 117 | A tidy menu at the side | Picture 5 | ok: picture 5 | |
| 118 | All light or all dark | Pictures 6, 7 and 21 to 33 | in part: opened 6, 7, 21 to 33. 26 is broken; 21 is light | |
| 119 | One balance for each month; the first to run short on top, then the most orders waiting | `test_t037_the_list_starts_with_…`; picture 5 | ok: the test is there and passes; picture 5; the order held for 1,193 materials | |
| 120 | Six months, up to twelve; the difference in both directions, 0.001 | `test_a44_…`, `test_a50_…`, `test_edge_a_difference_as_small_as_the_tolerance_is_none` | ok: the three tests pass; both sides of 0.001 tried. No test holds the upper side (finding 3) | |
| 121 | On his own server | `release.md`. **Not installed** | no, as it says: release.md, not installed | |
| | **What the plan promised** | | | |
| 122 | His figures agree with the old, and every difference is written with its page | `compare.md` | in part: compare.md opened, each difference has its page or rule. The files behind it: cannot see from here | |
| 123 | A wrong file does not wipe out the right plan | `test_a10_a45_…` | ok: the test passes; 23 refusals of mine, the plan stayed | |
| 124 | He knows what is short without anyone explaining | Only he can say it: asked with the preview | cannot see from here: only he can say it | |
| 125 | The last good plan can be brought back | `test_i03_…`; picture 28 | ok: the test passes; picture 28; done on my copy | |
| 126 | Up to twelve months, and down to Excel | `test_t037_each_column_…` | ok: the test passes; 12 months and Excel compared on my copy | |
| 127 | Pages 15, 16 and 41 come out exactly | `test_page_15_…`, `test_page_16_…`, `test_page_41_…` | ok: the tests hold the figures of the pages; 16 and 41 done on my copy too | |
| 128 | The new code is written without looking at the old one | **In part.** The old calculation had been read on the same day for the plan. The reader's own calculation (row 16) is the second proof | cannot see from here, as it says: in part. A second calculation: check-1-figures.md, and mine | |
| 129 | Opens within five seconds | `compare.md`, last part: under a second on the computer it was built on. The plant's server: **not measured** | in part: compare.md; 0.2 s here with 1,200 made-up materials. The server: not measured | |
| 130 | English pages, all words in one place | **In part.** `words.ts` has states, actions, faults; the sentences stand in the pages | in part, as it says: words.ts opened, sentences stand in the pages | |
| 131 | A warning when the data is older than four days | `P11: files of … days ago`, in `pages.test.tsx` | ok: the test passes; tried 4 and 5 days | |
| 132 | A line without quantity, unit or start is marked, and the rest goes on | `test_i04_…`, `test_t036_what_is_not_known_is_not_zero` | ok: both tests pass; tried. A hold line without a unit is not marked (finding 5) | |
| 133 | He opens one file in Excel itself | **Not yet:** asked with the preview | no, as it says: not yet | |
| 134 | Two or three drawings of the Materials page to choose from | **Not kept** before building. A private preview with his own figures and three looks comes before the question; the looks stand in `frontend/e2e/looks` | no, as it says: not kept | |
| 135 | His pictures with his own figures, and one question | **Not yet** | no, as it says: not yet | |
| 136 | Versions of the tools fixed on the first day, from their makers | `requirements.txt`, `package.json`, both without a range | ok: both files opened, no range. The images are only fixed to 3.13, 22 and 16. The day and the source: cannot see from here | |

The table of every scenario and promise is not repeated here: `check-1-figures.md` and `check-1-pages.md`, 166 lines, and the state after the repairs in `review/`.
