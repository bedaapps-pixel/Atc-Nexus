# The reviews of piece 1

At most two rounds of repairs. What is still open after them goes to the owner with its name, and nothing of piece 1 is published before his yes. What holds since 24 December stands in `hadi.md`.

## Review 1, of commit `35da1c1`

Its checks: https://github.com/bedaapps-pixel/Atc-Nexus/commit/35da1c1/checks (147 server, 59 page and 10 browser tests; skipped: 0, and `live`, which waits for the first release).

Five readers at once, none of whom built it, each with an own copy of the program and its own data. None read what the others wrote.

| Reader | Verdict | Stops | List | Found by nobody else |
|---|---|---|---|---|
| [Code](1-code.md) | Must change | 2 | 7 | A delivery in another unit that is nowhere to be seen; an order that is covered and late at once; the plan before that is cleaned away after going back; most of the rules without a test that sees them |
| [Security](1-security.md) | Ok | 0 | 3 | Nothing alone. What it tried and found closed is what nobody else tried in full |
| [Use](1-use.md) | Must change | 3 | 16 | A wrong day that nobody could put right; “In use now” of another plan; not everything wrong told at once; most of its list |
| [Look](1-look.md) | Must change | 1 | 19 | The drawings that were never shown; most of the layout |
| [General, all four subjects](1-general.md) | Must change | 1 | 15 | A server that anybody can stop with a huge request; a restore that starts the version of the shell; a count in the list that means something else than in the panel |

Two of them worked the calculation out again on their own, on 20,000 and on 1,500 made-up plans: no difference. Turned down as untrue: none.

### Repairs, round 1

| Task | From |
|---|---|
| [T043](../tasks/T043-a-server-that-cannot-be-filled.md) | General 1, 13, 15; security 1, 3; the remarks of code for security |
| [T044](../tasks/T044-what-the-files-say.md) | Code 1, 2, 6, 9; use 3, 19; general 5 |
| [T045](../tasks/T045-the-day-and-the-way-back.md) | Use 1, 2, 4, 5, 6, 7, 9, 10, 11, 12, 15, 17; code 7, 8; general 4, 11; security 2 |
| [T046](../tasks/T046-pages-after-the-look.md) | Look 5, 6, 7, 9, 10, 14, 16, 17; use 8, 13, 18; general 2, 6, 7, 8, 10, 12, 14 |
| [T047](../tasks/T047-tests-that-see-their-rule.md) | Code 5; general 3 |
| [T048](../tasks/T048-against-all-he-asked.md) | The coordinator |

The plant's own files were worked out again after them: 9,231 orders and 1,669 materials over six months, no figure moved.

### Not repaired, and why

| What | Why |
|---|---|
| Code 3 and 4: the state of an order whose part has a fault of its own; covered and late at once | States of orders are first seen in piece 2. They stand in `product.md` as the first work of it |
| Look 7: the difference between the plans has no sign; look 16: the first entry of the phone's menu touches the mark; look 20: letters that run together in the pictures | The two figures stand beside each other; the menu is the library's; the letters are of the machine that takes the pictures |
| Look 1: the drawings | Not a thing of the program. He was shown three looks with his own figures, and chose the first |
| Look 2, 11, 12, 13, 18; use 16: the bar and the table of the library | For Hadi: `hadi.md` |
| Look 3, 8; general 9: long codes and descriptions | Six months stay in sight at 1440. The panel has the whole text |
| Look 4: the list on a phone starts at a third of the screen | Five materials are in sight. The bar is the library's |
| Look 15: no legend for the colours | Each stands beside its word. A legend with the rules to read, piece 3 |
| Look 19: Excel is not green; look questions 1 to 4 | The owner's to say |
| Use 14: a kept view holds the columns only | Piece 3, with the kept reports |
| General 16: counts in `compare.md` | The repository is private; the checklist says now what stands in it |

## Review 2, of commit `430313a`: only the repairs

Its checks: https://github.com/bedaapps-pixel/Atc-Nexus/commit/430313a/checks. Four readers on new copies.

| Reader | Verdict | Stops | List | What the repairs of round 1 are worth |
|---|---|---|---|---|
| [Code](2-code.md) | Must change | 3 | 5 | Eleven of twelve hold; all 22 faults put in by hand are noticed |
| [Security](2-security.md) | Ok | 0 | 3 | All hold. 400 MB from nobody: refused after 7 MB, memory at 134 of 768 |
| [Use](2-use.md) | Must change | 4 | 11 | Most hold; of 18 taken out one at a time, 13 are noticed |
| [Look](2-look.md) | Ok to show to the owner | 0 | 8 | Hold, or left on purpose |

The stops are five, since two were seen by both: a delivery with a unit that is not its own (code, use); a code asked for in two units (code); a preview beside the plan before when somebody goes back in the very seconds of the working out (code, use); Excel refused when “—” is ticked (use); the stock file twice hides what is wrong in the others (use; on the list of code). **The first and the fourth were made by the repairs of round 1.**

Repaired in [T049](../tasks/T049-what-the-second-look-found.md), which also names what is left. This was the last round.

## The last check, of commit `ac43216`: only T049

Its checks: the server and the pages green; the third job stopped at `try-worker.sh`, by a fault of that script and not of the program (it closed a pipe too early). Put right in `34a44dc`, where all are green: 201 server, 73 page and 11 browser tests, none skipped, and the four trials of release, worker, backup and limits.

[One reader](3-last.md), who had not seen it before: all of the server holds, with five people at once for 48 seconds, 173 clean-ups and a worker killed midway; one sentence in the wrong place still came (a stop “by the letter only”), and six small things. The sentence and four of the six are repaired; all but one with a test. The one without: the rows of the preview's table lose their tick with the files. Left: with the stock file missing a hold without rows is called empty; three files of the kind of the stock are counted as “Stock on hand: 3 files”. Both are refusals that end when the right files are sent.

## The last lines, of commit `2d3cb73`: what changed after the last check

Its checks: https://github.com/bedaapps-pixel/Atc-Nexus/commit/2d3cb73/checks, all green: 201 server, 73 page and 10 browser tests, none skipped, and the four trials.

[One reader](4-last-lines.md), new to it, looked at the last repairs and at the removal of the two looks that he did not choose: **yes, the owner may be asked to publish**. No stop, five things for the list. Three are put right in the commit after it, `7120652`: the test that did not always see its fault waits now, the browser test measures the whole “+1”, a comment and two sentences of the records say what is so. Left: a page opened in the seconds of a second comparison hears once more that the files are worked out; with no upload in sight, the findings stay open when the plan changes. Both are harmless.

**The commit he is asked about: `7120652`.** Its checks: https://github.com/bedaapps-pixel/Atc-Nexus/commit/7120652/checks. What comes after it are only documents.

What the rounds cost and gave: round 1, five readers, 7 stops; round 2, four readers, 5 stops, two of them made by the repairs; last check, one reader, 1; the last lines, one reader, 0.
