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

## Left over, on purpose

- **A fault of the library:** what opens out of a drawer or a dialog (menu, list, calendar) is drawn behind it, since `--hd-z-menu` is 40 and `--hd-z-dialog` 50. On a phone nobody could sign out. Put right here with the token in `app.css`; to be put right in Hadi, also in 0.12.0.
- The filter of “Short from” says “1 Feb 2030” where the cell says “Feb”: a column gives one value for sorting and for its filter. Proposed to Hadi.
- The sentences of the pages in one place, so that Arabic can be added: before the first Arabic page.
- A temporary password that ends by itself: with the accounts, piece 4.
- For Hadi from review 1: the count on a tab has no comma of the thousands; the foot of a small table says “6 rows”; a table head takes three stops of Tab; the heading of a group of columns leaves when the table is moved; Ctrl C on a cell copies its plain value and not what it shows.
- The table's own bar and the filters in one row: proposed to Hadi, not built here.
- A word to the owner when the backup of the night fails: with the notices, piece 4. Until then `journalctl -u nexus-backup`.
