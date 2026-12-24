# What was decided, when and by whom

| Day | Decision | By |
|---|---|---|
| 19 December 2026 | The difference of deliveries and stock report counts in both directions, 0.001 | The owner |
| 19 December | Six months, up to twelve | The owner |
| 22 December | “Nexus” alone; no navy, no top bar; the whole width for the table; search by shortcut; on his server | The owner |
| 23 December | A new application, in the same repository and at the same address | The owner |
| 23 December, 16:12 in Riyadh | Yes to the plan of four pieces and to all eight recommendations | The owner |
| 23 December | Python, Django and PostgreSQL without Redis and Celery; React with `hadi-ui` 0.10.2 | In the plan |
| 23 December | No key into the server; the server takes what has passed | While building, to be told to the owner |
| 23 December | An account only reads unless given the right to publish | Found by the look at safety |
| 24 December | The gates of Hadi 0.16.0 (`hadi-gate`) stand before every merge: `release.md`. The owner has the standing rule to go on, and a merge is the release, so both are set in `.github/hadi-gate.json` | The owner: “ركّبه في الكل” |
| 24 December, 09:09 UTC | A finished piece is published without waiting for his yes, when it was opened and tried in a temporary copy, every test passed, someone who did not build it reviewed it, there is a version to go back to, and the site is looked at afterwards. He looks at the live site himself. Deleting, permissions, a cost and a changed rule or figure still wait for him | The owner: “نشر تلقائي في الخمسة” |
| 24 December | Hadi 0.17.1 of the gates in the place of 0.16.0, with our three checks named: `merge` refuses while one of them never ran. What is loosened by it: the check asks for no review and no yes when the code goes back to an earlier commit of `main`, also where that takes back a permission, a rule or a deletion, and records of the work with it. The owner is asked for those all the same: `release.md`. Such a going back may also be merged while checks did not run or did not end, when it is said why (`--unchecked`). In any merge a cancelled run no longer counts when a newer one of the same name passed. A rule that is not agreed may be changed with no yes, and a plan may pass over a feature that is only proposed. It waits for the owner's own yes on its pull request (`docs/line/L002.json`) | Proposed by the Hadi project |

## The gates of piece 1, as they really went

| Gate | |
|---|---|
| Plan read by someone who did not write it | Yes, 18 findings, all repaired |
| Pictures of the pages before the code | **No** |
| List of tasks before the code | **No.** Made after the owner asked, half-way (`tasks/README.md`) |
| Simplified, tests again | Yes: 42 findings, no figure moved, 8 defects found on the way |
| Read by someone who did not build it | Yes: 38 findings, all repaired |
| Looked at for safety | Yes: one of medium weight, repaired |
| Table of every promise against its test, by someone who did not build it | `check-1-figures.md`, `check-1-pages.md`: not ready at first; T035 to T041 |
| Backup restored once | Yes, on made-up data in the checks |

## The gates, and what the next piece needs for them

Seen on copies, 24 December 2026, with these records as they are, by who put the gates in and by a reader who did not. A short change can go through as it is. A repair needs `docs/asks.md` and its checklist. A piece with pages and tasks is refused until:

- **The features have three digits and their “Done when” in the fifth column:** `P1` in `product.md` and wherever it is named becomes `P001`, and the table takes the shape in `record.md` of Hadi's skill (No., A person can, For whom, Rules, Done when, State). With three columns the merge is refused for each feature when station 2 was passed.
- **`docs/asks.md` stands,** with what the owner asked for and is still open. Since 0.17.0 the proof of an ask is a picture, or its row in `tests.md` in quotes; a line of code is none.
- **The remarks S01 to S24** are answered where a page changes, with a picture or a measure. The first walk over all pages, on 24 December, found 14 of the 24 not met: `release/nexus-readiness.md` in the project's file library, not in this repository.
- **The plan of a batch, a page or a repair has the owner's own yes** (`yes 6 --by owner`). The standing rule to go on does not stand for it.
- **Each new task says its feature and its batch** in its second line, such as `Feature: P021. Rules: R008. Batch: 2.`, and has “Checked by” beginning with “ok”. The yes is then said with `--batch 2`, and with `--later` for the features that are not in the batch, those of piece 1 too.
- **`After:` does not name a task of piece 1:** T010 to T049 have no line `State: done`, so they count as not done. Or that line is added to the one that is named.
- **Piece 1 has no log.** The plan of the next one is opened with `--way existing`, and a station that was done before the gates is left out with `skip`, which says so.

**The rules in `system.md` got their column “State”** before the gates went in. Without it the check took the example for the state and read only its first word, so a changed figure in an example could pass unseen. A new rule has its state from the start.

**Something old that is built again, or switched off,** has two lines of its own in the checklist since 0.16.0 (C10, C11). They matter here: pieces 2 to 4 build again what the old Nexus had. Each of its functions, and each correction the owner made to it, is a row.

## Left over, on purpose

- **A fault of the library:** what opens out of a drawer or a dialog (menu, list, calendar) is drawn behind it, since `--hd-z-menu` is 40 and `--hd-z-dialog` 50. On a phone nobody could sign out. Put right here with the token in `app.css`; to be put right in Hadi, also in 0.12.0.
- The filter of “Short from” says “1 Feb 2030” where the cell says “Feb”: a column gives one value for sorting and for its filter. Proposed to Hadi.
- The sentences of the pages in one place, so that Arabic can be added: before the first Arabic page.
- A temporary password that ends by itself: with the accounts, piece 4.
- For Hadi from review 1: the count on a tab has no comma of the thousands; the foot of a small table says “6 rows”; a table head takes three stops of Tab; the heading of a group of columns leaves when the table is moved; Ctrl C on a cell copies its plain value and not what it shows.
- The table's own bar and the filters in one row: proposed to Hadi, not built here.
- A word to the owner when the backup of the night fails: with the notices, piece 4. Until then `journalctl -u nexus-backup`.
