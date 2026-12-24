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
| 24 December | The gates of Hadi 0.15.1 (`hadi-gate`) stand before every merge: `release.md`. The owner has the standing rule to go on, and a merge is the release, so both are set in `.github/hadi-gate.json` | The owner: “ركّبه في الكل” |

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

Seen on a copy, 24 December 2026, with these records as they are. A short change or a repair can go through as it is. A piece with pages and tasks is refused at the yes to its plan until:

- **The features have three digits:** `P1` in `product.md` and wherever it is named becomes `P001`. The check reads only those in a task.
- **Each new task says its feature and its batch** in its second line, such as `Feature: P021. Rules: R008. Batch: 2.`, and has “Checked by” beginning with “ok”. The tasks of piece 1 have none and stay as they are.
- **`docs/asks.md` stands,** with what the owner asked for and is still open.
- **Piece 1 has no log.** The plan of the next one is opened with `--way existing`, and a station that was done before the gates is left out with `skip`, which says so.

Before the gates are merged, not after: a column “State” at the end of the rules in `system.md` (`agreed, 23 December`). Added later, the check takes it for a change to all nineteen rules and asks the owner for a yes to each. Without the column a rule cannot be marked as assumed, and the check takes the first word of the example for its state. Whoever built piece 1 knows which rules are agreed, so it was not filled in here.

## Left over, on purpose

- **A fault of the library:** what opens out of a drawer or a dialog (menu, list, calendar) is drawn behind it, since `--hd-z-menu` is 40 and `--hd-z-dialog` 50. On a phone nobody could sign out. Put right here with the token in `app.css`; to be put right in Hadi, also in 0.12.0.
- The filter of “Short from” says “1 Feb 2030” where the cell says “Feb”: a column gives one value for sorting and for its filter. Proposed to Hadi.
- The sentences of the pages in one place, so that Arabic can be added: before the first Arabic page.
- A temporary password that ends by itself: with the accounts, piece 4.
- For Hadi from review 1: the count on a tab has no comma of the thousands; the foot of a small table says “6 rows”; a table head takes three stops of Tab; the heading of a group of columns leaves when the table is moved; Ctrl C on a cell copies its plain value and not what it shows.
- The table's own bar and the filters in one row: proposed to Hadi, not built here.
- A word to the owner when the backup of the night fails: with the notices, piece 4. Until then `journalctl -u nexus-backup`.
