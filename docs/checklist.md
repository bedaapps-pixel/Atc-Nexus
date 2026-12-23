# The checklist of piece 1

From `checklist.md` of the factory, 23 December 2026. Three people sign, each in their own column and their own commit: who built, a reviewer who did not build, the coordinator. A tick is a proof that opens, never the word “done”. An empty box means: not handed over.

This piece began at 16:13 (Riyadh) on 23 December, before the list existed. Where something was done late, or not, it says so.

| No. | Line | Built by: proof | Reviewer: what I opened | Coordinator |
|---|---|---|---|---|
| | **Before the plan reached him** | | | |
| 1 | Every ask of his that touches this piece is a row below | **Late.** Rows 101 to 121, written after the code | | |
| 2 | What each page is for, with “Done when” | **Late.** `product.md`, `design.md`: written after his yes. The plan Doc he read had the pages and when each piece is finished | | |
| 3 | Rules numbered, each with a worked example; what is assumed is marked and asked | `system.md`, R001 to R019; numbered **late** (T042). The assumptions stood in the third tab of the plan he read; two of the eight questions concerned this piece's rules, and he took both recommendations | | |
| 4 | Technical decisions with their reasons | Four in the plan he read; all ten in `system.md` **late** (T042) | | |
| 5 | Drawing of the parts, and of the tables with their ties, in the page he reads | **Late.** `system.md`, four drawings, T042; two of them in the plan Doc in Arabic, tab “رسمة البرنامج”, 23 December | | |
| 6 | Pictures of the pages, before and after | **Not kept** before the code (`design.md`, last part). Pictures of the pages as they are: each run of the checks. Before he is asked he gets a preview with a choice of looks (row 134) | | |
| 7 | Tasks cut, each with Feature, Rules, Effect, “Done when”, Test; a reader says ok | **Late, and in part.** `tasks/README.md`: T001 to T009 written after the fact, the rest before their code. They have “Done when” and Test; they have no “Effect”, and no reader said ok on a task before its code | | |
| 8 | Old data, way back, what happens to records already there | `release.md`, “Beside the old Nexus, and in its place”. No old data is taken over: he said that nobody uses it | | |
| 9 | His yes, with its date and what it covers | 23 December, 16:12, “ابدأ واعمل المفتاح”: the plan of four pieces, all eight recommendations, building piece 1. **Not** publishing | | |
| | **While building** | | | |
| 10 | The method's page for this stage opened whole, version written | **In part.** Hadi 0.10.2. At the start: `hadi`, `hadi-look`. Mid-way: `build-line`. Whole, before T038: `hadi-look`, `arrange-screens`. For T042: `plan-system`. `plan-app`: not opened. `build-log.md` | | |
| 11 | Each task: test, run, “Built” and “Review” filled before the next one | “Built” in each task from T010 on. “Review” of each task by someone else: **no**; the readers came after T018, after T034 and at the end | | |
| 12 | Every place the change touches looked at | Pages, data, worker, search and filters, Excel, rights, history of who did what, figures: `check-1-pages.md`, `check-1-figures.md`. Links to other systems: not needed, it has none. Alerts: only on the page; mail or others not needed in this piece | | |
| | **Before publishing** | | | |
| 13 | Tests, code check and build green on the very commit; skipped ones counted | The run of the checks on the commit in `review/README.md`. Skipped: 0 | | |
| 14 | Reviewed for code, security, use and look, on the running copy | `review/` | | |
| 15 | Light, dark, phone, computer, empty, very many rows | `frontend/e2e/nexus.spec.ts` and its pictures; 1,200 materials at 1280, 1440 and 1920 | | |
| 16 | Figures worked out a second way and compared | `compare.md` (the plant's files, 41 kinds of figures against the old results); `check-1-figures.md` (a calculation of the reader's own, 400 plans) | | |
| 17 | Wrong input, two people at once, a link that fails | `test_t037_files_that_are_refused_each_with_its_reason`, `test_t029_…`, `test_i02_…`; `try-release.sh`, `try-worker.sh`; “does not answer” in `pages.test.tsx` | | |
| 18 | Backup made, way back tried or named as not tried | `try-backup.sh`, `try-release.sh`, in every run of the checks. On the plant's server: **not tried** | | |
| 19 | What was not tested and what is open: named to him in the question | The last part of `tests.md` | | |
| 20 | His yes to publish | | | |
| | **After** | | | |
| 21 | Seen working in the live copy, version and date | | | |
| 22 | Each defect logged with the stage that should have caught it | `build-log.md` | | |
| | **His own asks for this piece** | | | |
| 101 | Somebody reads the file of the idea, understands it exactly, and answers from it | `tests.md`: 54 scenarios and 10 more, each a test or named as a later piece. The plan was held against the file by someone else: 18 findings, repaired | | |
| 102 | A new application from nothing, in the same repository and at the same address | This branch; `compose.traefik.yaml` has the address. Live: after his yes | | |
| 103 | The old one goes from the server | **Waits.** `release.md`: it runs until this piece is live, then stops, and is removed with his own yes | | |
| 104 | It publishes itself after his yes; “اعمل المفتاح” | `release.md`, T021, T035. **Changed:** the server fetches, so no key opens it. Nothing is installed yet | | |
| 105 | Simple, by small tasks | `tasks/`; see row 7 | | |
| 106 | A test of everything, big and small, after building | `tests.md` is the sheet. The full test is a conversation of its own, led by the coordinator: **not run yet** | | |
| 107 | Simplify, security and the other skills used | T018 (42 findings), T020 (one of medium weight), then the four reviewers | | |
| 108 | Four special reviewers | `review/` | | |
| 109 | Architecture, ERD, PRD | `product.md`, `system.md`; drawings **late** (T042) | | |
| 110 | One checklist that everybody walks | This page | | |
| 111 | The company's data never on GitHub or in public | No code, supplier or figure of the plant in the repository; the comparison is described without them | | |
| 112 | The name “Nexus” alone | `App.tsx`; pictures 1 and 5 | | |
| 113 | No navy | `look.ts` | | |
| 114 | No bar on top at a desk, no title of the page | Picture 5 | | |
| 115 | Search opens with a shortcut, in the middle | Picture 8 | | |
| 116 | The whole width for the table | Pictures 16, at 1280, 1440 and 1920 | | |
| 117 | A tidy menu at the side | Picture 5 | | |
| 118 | All light or all dark | Pictures 6, 7 and 21 to 33 | | |
| 119 | One balance for each month; the first to run short on top, then the most orders waiting | `test_t037_the_list_starts_with_…`; picture 5 | | |
| 120 | Six months, up to twelve; the difference in both directions, 0.001 | `test_a44_…`, `test_a50_…`, `test_edge_a_difference_as_small_as_the_tolerance_is_none` | | |
| 121 | On his own server | `release.md`. **Not installed** | | |
| | **What the plan promised** | | | |
| 122 | His figures agree with the old, and every difference is written with its page | `compare.md` | | |
| 123 | A wrong file does not wipe out the right plan | `test_a10_a45_…` | | |
| 124 | He knows what is short without anyone explaining | Only he can say it: asked with the preview | | |
| 125 | The last good plan can be brought back | `test_i03_…`; picture 28 | | |
| 126 | Up to twelve months, and down to Excel | `test_t037_each_column_…` | | |
| 127 | Pages 15, 16 and 41 come out exactly | `test_page_15_…`, `test_page_16_…`, `test_page_41_…` | | |
| 128 | The new code is written without looking at the old one | **In part.** The old calculation had been read on the same day for the plan. The reader's own calculation (row 16) is the second proof | | |
| 129 | Opens within five seconds | `compare.md`, last part: under a second on the computer it was built on. The plant's server: **not measured** | | |
| 130 | English pages, all words in one place | **In part.** `words.ts` has states, actions, faults; the sentences stand in the pages | | |
| 131 | A warning when the data is older than four days | `P11: files of … days ago`, in `pages.test.tsx` | | |
| 132 | A line without quantity, unit or start is marked, and the rest goes on | `test_i04_…`, `test_t036_what_is_not_known_is_not_zero` | | |
| 133 | He opens one file in Excel itself | **Not yet:** asked with the preview | | |
| 134 | Two or three drawings of the Materials page to choose from | **Not kept** before building. A private preview comes before the question | | |
| 135 | His pictures with his own figures, and one question | **Not yet** | | |
| 136 | Versions of the tools fixed on the first day, from their makers | `requirements.txt`, `package.json`, both without a range | | |

The table of every scenario and promise is not repeated here: `check-1-figures.md` and `check-1-pages.md`, 166 lines, and the state after the repairs in `review/`.
