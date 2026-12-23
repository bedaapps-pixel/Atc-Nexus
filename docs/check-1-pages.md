# Check of piece 1: the pages, the words, the plan, the release

**Verdict: not ready to publish. The pages are good and nearly ready; the release is not safe yet.**
76 rows looked at: 49 passed, 18 failed, 5 not tested or not done yet, 4 said differently or missing against the plan.
P7, P11, P13 and P14 passed. P15 and I10 failed.
15 defects: 2 heavy (D1 and D2, both in the release), 10 medium (D3 to D10, D14, D15), 3 light (D11 to D13).
To put right before the first real release: D1, D2, D3, D4 and the missing steps of D14. The others can follow, D5 to D9 first.

By someone who did not build it, on 23 December 2026, on commit 95d5bbb.

**How it was looked at.** The pages: 57 plays in the page tests' way (Vitest, jsdom), in a copy outside the repository, with awkward data; and the twelve pictures that the checks of this very commit made (1440 light and dark, phone 390 light; `whole` was green). The release: `scripts/try-release.sh` as it is (all ok); the same stage with scenes of my own; and the real `release.sh`, `follow.sh`, `backup.sh` with a real Docker and PostgreSQL, a folder of its own and a small Dockerfile on top of the finished image. All of it was taken away again. “Read” in the last column means that I read the code and did not play it.

## 1. The plan against `product.md`

Every sentence of the plan (t1 to t4) that belongs to piece 1.

| # | What the plan says | In `product.md` | State | Test |
|---|---|---|---|---|
| L1 | Upload, check and publish the files; back to an earlier plan; the whole calculation; Materials up to 12 months; Excel; sign-in | P1 to P10 | passed, as far as the pages go | plays, pictures |
| L2 | A wrong file does not wipe the old plan | P4 | passed | play |
| L3 | You know what is short **without anyone explaining**, in five seconds | Not there | not tested: nobody who did not build it has read the page with real figures | none exists |
| L4 | First short month on top, one balance a month, every figure explains itself | P7, P8 | passed for the panel; the figures of the list have no explanation of their own | picture 5, 6 |
| L5 | First opening in 5 seconds | P12 | not tested here (the other half) | |
| L6 | Missing quantity, unit or start: mark and go on; missing column or bad date: refuse | P2 | passed on the page, but the mark cannot be seen before publishing (D4) | play |
| L7 | A warning when the data is older than 4 days | P11 | passed | play |
| L8 | A day of the files in the future is not taken | In `tests.md` only | passed | read, server test |
| L9 | A new receiving store is counted and you are told to check | In the words only | passed (“Delivery to another store … See that this store is right”) | read |
| L10 | Buying advice waits while deliveries and stock report differ | `system.md` | passed | play |
| L11 | English pages, and **all the words in one place, so that Arabic is easily added** | Says only “English” | **failed**: the sentences still stand in the pages, only states, actions and faults are in one place. `design.md` and `hadi.md` say so, `product.md` does not | read |
| L12 | The look: **two or three drawings of the Materials page are shown to you**; work goes on with the recommendation until you choose | Not there | **failed**: none was made. `design.md` says “saw no drawing” | read |
| L13 | When the piece is done you get **its pictures with your own figures** and one question: publish? | Not there, nor in `release.md` | not done yet; only pictures with made-up data exist, and no step says who makes the others and where | read |
| L14 | After the yes it publishes itself, with a key locked to the command that releases Nexus | P15 | said differently: no key into the server, the server takes the branch `live`. Better, and `hadi.md` says it is still to be told to the owner | read |
| L15 | Same address, same server; the old one goes away; its backup key is kept outside the server first | `release.md` says only “not touched” | **missing**: no step for switching the old one off (D14) | read |
| L16 | Old accounts and tasks are not carried over | Not there | said differently: the owner's password is carried over. An improvement, but nobody wrote that it changed | read |
| L17 | You are asked once to open one file in real Excel | `tests.md`, I10 | not done yet | |
| L18 | Pages in the order of the day: Data stands first in the plan's table | Not there | different: the menu has Materials, then Data. Ask or note it | picture 5 |

Added by `product.md`, not in the plan: ten plans kept, one hour for a preview, the temporary password, reading accounts, the phone (P14). All are in the specification or do no harm.

## 2. The promises

| Promise | Expected | Seen | State | Test |
|---|---|---|---|---|
| P7 Materials | Opens on what runs short, first month first, then most orders; one balance a month; 6 to 12 months | COP-WIRE Jan 15 orders, OIL Jan 5, GASKET Feb 12, GAUGE May 4, BUSH May 1. One column a month. 3, 6, 9, 12 in the list | **passed** | picture 5, plays |
| P11 Old data | Said after more than four days | 4 days: plain. 5 days: “5 days old” in the colour of a warning, on both pages | **passed** | play |
| P13 The look | See section 3 | All eight wishes are met | **passed** | pictures, plays |
| P14 Phone | Month and what to do beside the code | Both in sight at 390. Heading “Sh…” is cut (D8), the third tab is cut and “All” is out of sight, and the table begins at a third of the screen | **passed** | picture 9 |
| P15 Release and way back | Releases itself, goes back by itself, tells the truth | Good release: yes, 14 seconds. Way back after a bad start: yes. After a restart in the middle: down for good and silent. With a full disk: `.env` can be emptied. “Nothing was changed” while the database is down | **failed** | D1, D2, D3 |
| I10 Real Excel and a narrow browser | No repair prompt, no control cut off, no row missing; keyboard, return from the panel, copy | Real Excel: not tested. Keyboard, return of the focus to the row, copy of the exact figure: good. Headings are cut in the panel and on the phone (D8) | **failed** | pictures 6, 9, 10, plays |

## 3. The owner's wishes

| Wish | Seen | State | Test |
|---|---|---|---|
| No navy | Green, white, dark green. No blue but the tint of “Bring forward” | passed | 12 pictures, stylesheet |
| No top bar at a desk | None. The page still starts with two rows of controls, 125 px before the first heading (known, in `hadi.md`) | passed | picture 5 |
| No title over the page | None in sight; a screen reader hears it | passed | picture 5, 7b |
| Search by shortcut | Ctrl K on every page, in any order of words, also ازرق for أزرق | passed | plays, picture 8 |
| Full width for the table | From the menu to the edge; six months in sight at 1440 | passed | picture 5 |
| Tidy side menu | Mark, two pages, account, a way to widen it | passed | picture 5 |
| All light or all dark | Sign-in, pages, panel and search follow, and it stays after a reload | passed | pictures 7, 7b, 8, play |
| The name “Nexus” only | Only that. One slip: the window of an unknown address is called “Nexus · Nexus” | passed | play |

## 4. “Every page, by hand”, row by row

| Row | Expected | Seen | State | Test |
|---|---|---|---|---|
| S1 Sign-in, wrong name or password | One sentence for both | “The name or the password is wrong.” | passed | read, server test |
| S2 Ten wrong passwords | “Too many tries”, a quarter of an hour | It comes after five, not ten: the sheet is out of date | passed | read |
| S3 First password: same, different, short | Each with its reason | “Choose a password you have not used here.”, “The two new passwords are not the same.”, at least 10 | passed | play |
| S4 Light, Dark, As the computer | All follows, stays | As expected | passed | play, pictures |
| S5 Sign out, then Back | Nothing of the plan | Only the sign-in | passed | play |
| S6 Ctrl K | Code, words, a page; Enter opens | Opens. One code in two units gives two equal lines (D13); from 12 months it lands in 6 (D13) | passed | plays |
| S7 The four views | Counts are the rows; what each means stands at the foot | Counts right. “Runs short” and “All” do not say what they mean. Empty views offer a way that leads nowhere (D11) | **failed** | play |
| S8 Search box | Rows at once, a way back when nothing fits | As expected, no letter lost | passed | play |
| S9 The five actions | Only rows with it, first in the row | As expected; “Review hold 3 +4” | passed | play |
| S10 Categories, period | Address changes, reload keeps it | Yes. A category that the new plan does not have filters all away while the box says “All categories” (D12) | **failed** | play |
| S11 A column: sort, filter, wider, hide; Views | Widths stay, sort and filter go, unless a view | As expected | passed | play |
| S12 Export | Rows, order and count of the screen | Right rows. Nothing moves on the page while it is made, and a double click makes two files (D13) | passed | play, browser test of the checks |
| S13 Row, arrows, Enter, Ctrl C | The panel; the cell copied | Only the code opens the panel. A press or Enter on another cell of the row does nothing. Copy is exact (1234.567 for 1,235) | passed | play |
| S14 − 100 % +, full screen | The table alone changes | It does, and stays. There is no full screen: the button fits the width | passed | play |
| S15 Panel, top to bottom | Opening + deliveries − needs = balance; an action is the sum of its steps | Balance adds up. “Confirm delivery 12 KG”, and its one step says 20 KG (D9) | **failed** | play |
| S16 Sums, orders, deliveries, cross, Back | Open and close; Back once | As expected, Escape and Forward too. After typing in the search with the panel open, one Back does nothing one sees | passed | play |
| S17 Files of 5 days ago | A warning on both pages | As expected | passed | play |
| S18 Files in, one out, a day | The button waits for four and a day | It waits. With three files it does not say why, though the sheet says it does (D13) | passed | play |
| S19 Check, then go to Materials | A message, and a 1 at Data | As expected | passed | play |
| S20 Preview: drop, publish | Old plan stays; new one at once | Yes, also on a double click (one request). What was found in the new files is not shown (D4) | **failed** | plays |
| S21 What was found | The rows with their numbers | Yes, 50 a page. Beyond 500 there is no way to the rest (D13). The column that says what is wrong is cut (D8) | passed | play, picture 4 |
| S22 Earlier plans | Use, cancel, confirm | Works. The words are wrong when a newer plan is in that list (D10) | passed | play |
| S23 Two windows | The other one says that the plan changed | On Materials, on its own: yes. When a preview waited there, or when the change is met by a press: not a word (D7) | **failed** | plays |
| S24 Phone | Nothing sideways but the table | The page does not move. The tabs do | passed | pictures 9, 10 |
| S25 An upload on a phone | The same | No picture and no test of the Data page at 390 | not tested | |

More awkward states:

| State | Expected | Seen | State | Test |
|---|---|---|---|---|
| X1 1,200 rows, 12 months, long names | Opens, counts | Opens at once, “1,200 materials”, right tabs, twelve months. The rows themselves are drawn only in a browser | passed | play |
| X2 Unknown quantities | A dash, never 0 | A dash in list, panel and deliveries | passed | play |
| X3 Every kind of uncounted delivery (7), every fault | A reason each | All seven have one | passed | play |
| X4 Slow answers out of order | The last choice wins | Material and period: yes | passed | play |
| X5 Signed out in the middle | Back where one was | Yes, view and search kept | passed | play |
| X6 No answer from the server while files are worked out | It is said | “It takes less than a minute. You can go on working.” stays, nothing is said (D10) | **failed** | play |
| X7 An account that only reads, no plan yet | Words that fit | “Upload the Odoo files”, which it cannot; the Data page can be empty (D10) | **failed** | play |
| X8 A page left open over midnight | Today is offered | Yesterday stays in the box, and it decides what is late (D13) | **failed** | play |

## 5. The release, scene by scene

| Scene | Expected | Seen | State | Test |
|---|---|---|---|---|
| R1 `scripts/try-release.sh` | All ok | 13 scenes ok as root; the 14th (files that cannot be taken out) is skipped as root without a word, and ran in the checks | passed | run |
| R2 First release, real Docker | Runs and says so | 14 seconds, healthy | passed | real |
| R3 Second release | Backup, then the new version | As expected, also as a service without HOME | passed | real |
| R4 The backup key is missing | Nothing changes, and why | As expected. The first release goes through without a key. After the key was made the clock does not try again: by hand only | passed | real |
| R5 The server restarts during the build | The version is taken afterwards | Never: the clock thinks it was tried (D1) | **failed** | stage |
| R6 The server restarts while containers are changed | Comes back, old or new | Nexus is down, `.env` names the new version, the clock says nothing, for ever. `release.sh` by hand failed too; only a newer commit brought it back (D1) | **failed** | real |
| R7 The disk is full | Nothing is lost | Build and backup stop safely, no half file stays. If it fills up between backup and start, `.env` becomes 0 bytes and the script goes on (D2) | **failed** | real, stage |
| R8 A new version whose database part does not start | “Nothing was changed” is true | Not true: the database had been replaced, Nexus was down and stayed so (D3) | **failed** | real |
| R9 Two versions within a minute | One after the other | The checks of `main` run one at a time, so the server sees them apart. If one arrives between the clock and the release it is tried twice, no harm | passed | read |
| R10 The first release fails | Told; the old Nexus answers | Told. If only the worker is dead, the new, empty Nexus stands in front of the old one, and how to take it away is not written (D14) | **failed** | read |
| R11 `docs/release.md` followed on a server with another application | No clash | Names, volumes, routes and ports of the old Nexus and the new one differ; no clash found. Steps are missing (D14) | **failed** | read |

## 6. The defects

Weight: **heavy** stops the work or loses something, **medium** misleads or slows, **light** looks or sounds wrong.

**D1. A release that is cut off leaves Nexus down for good, and nobody is told.** Heavy.
See it: start `scripts/follow.sh`, kill it when Docker says “app-1 Recreate” (a restart of the server, or the 30 minutes in the unit, do the same). Then: `.env` has the new version, the old containers are stopped, the new ones only “created”, the address does not answer. `follow.sh` ends with 0 and no word, because `.env` names the newest version. By hand, in my try, `release.sh` ended with “There is no version before it to put back”, and only the next commit brought Nexus back. Cut during the build it is milder: the old one runs, and the new one is never taken. Reason: what was tried and what runs are written down before it is true. The clock has to ask what really runs.
Should have caught it: the task list (T032 plays failures, not interruptions), then tests.

**D2. A full disk can empty `.env`.** Heavy, rare.
See it: `remember` from `release.sh` in a folder on a full disk: `sed` and `echo` fail, `mv` still puts the empty file in place, and the function says that it went well (it is called inside an `if`, where `set -e` does nothing). The secret key and the database's password are gone; `.env` is in no backup. Before and after: 49 bytes, 0 bytes.
Should have caught it: review.

**D3. “There is no backup of now, so nothing was changed”, while Nexus is down.** Medium. It needs a new version that changes the database part of `compose.yaml`.
See it: a version whose `db` cannot start. `release.sh` starts `db` with the **new** files before the backup; the running database is replaced; the old files come back, the old database does not. A minute later: still down.
Should have caught it: build; the stand-in in `try-release.sh` only pretends to start a database.

**D4. Before publishing nobody sees what was found in the new files, and the page shows the old list under them.** Medium, and the first of them: it is the one moment when the look is needed.
See it: a preview with 12 orders without components: the page says “The files of 10 Jan 2030 are good”, and nothing of the 12. Under it stands “What was found in the files”, which is of the plan in use. The specification (page 5, Review and commit) asks for “role, file, count, **warnings** and changes”. The figures are in the answer already (`summary.findings`).
Should have caught it: understand (a line of the specification without a promise), then the drawing.

**D5. “Waits for a delivery” means two things.** Medium.
See it in the pictures of the checks: the preview says 0, the tab on Materials says 2 for the same files, because the tab adds “Hangs on a late delivery”. Whoever compares thinks one is wrong. Also: “Drop it”, “Drop the upload” and “Close” are one action; “Usable”, “Usable now”, “Usable at the start” one figure.
Should have caught it: the drawing.

**D6. Correcting a refused file in place ends in “Nexus does not answer. Check the connection”.** Medium. Partly a guess.
See it: files are refused, “Put this right in them, then upload them again”. The person saves the corrected file under the same name; the list still holds the old choice. As far as I know Chrome refuses to send a file that changed after it was chosen, and the page turns any such failure into that sentence (that half I played). Choosing it again adds a second `a.xlsx`, and the first has to be taken out by hand. To be looked at in a browser.
Should have caught it: tests (nobody walked the way from a refusal to the good files).

**D7. A preview disappears without a word when someone else publishes.** Medium.
See it: a preview waits on the Data page, another person publishes. Within 30 seconds the preview is gone, and no message comes, not after a minute either: that page reads the data by itself, so the look of each minute finds nothing new. The same on Materials when the change is met by pressing a row: the rows change silently. The sheet promises “The other says that the plan changed”.
Should have caught it: tests; T015 tried only the quiet page.

**D8. Headings and one value are cut.** Medium: it is the same fault that `build-log.md` tells of the large table.
See it: picture 6: “Balan…”, “St…”, “Ne…” in the panel of every material. Picture 9: “Sh…” for “Short from” on the phone. Picture 4: “deliveries 268, stock”, where the figure of the stock report, the point of the line, is out of sight. The browser test measures only the headings of the large table at 1440.
Should have caught it: tests, and whoever looked at the pictures.

**D9. “Confirm delivery 12 KG”, and the step under it says 20 KG.** Medium. Against P8 and row S15.
See it: a late delivery of 20 of which 12 are needed. The action counts what is needed, the step the whole delivery, and nothing says how the two belong together. “Bring forward” does it right.
Should have caught it: review of T010.

**D10. Sentences that are not true in the state in which they stand.** Medium together, light one by one.

| State | Says | True |
|---|---|---|
| The first upload ever is dropped | “The plan in use did not change.” | There is none |
| Compared again and ready | “Nexus compares it again.” stays above it; so does “It has been read again.” | It is done |
| An older plan is in use, a newer one below | “Earlier plans”, “The earlier plan is in use again.” | It is the later one |
| The account was closed, or its password changed elsewhere | “a sign-in lasts eight hours” | Not the reason |
| Reads only, no plan | “Upload the Odoo files”, “When you publish the first one” | It cannot. While someone else's first upload is worked out, its Data page is empty |
| Worker dead, or the server gone | “It takes less than a minute. You can go on working.” | It does not; with the server gone nothing is said |

Should have caught it: review of T028 (each sentence was read in one state only).

**D11. Empty views and feet.** Light.
See it: no material waits: “No material fits, Show all materials”, though nothing is filtered. A plan without materials: that button leads to the same words. Under “Runs short” stands how it is sorted, not what it means; the sentence for it is written in `words.ts` and never shown.
Should have caught it: the drawing (each view empty).

**D12. A filter that is on and looks off.** Light.
See it: `/materials?view=all&category=OLD` after a plan without that category: “No material fits”, and the box says “All categories”. A page that was sent to someone, or kept over a new plan, does this.
Should have caught it: tests of T027 (an address that means the same tomorrow).

**D13. Small ones.** Light.
- One code in two units: two equal lines in the search, no unit. The search also puts 12 months back to 6.
- Export: no sign that it works; a double click gives two files.
- Findings: 500 at most, no way to the others.
- The day of the files stays yesterday's on a page left open over midnight; the files chosen are gone after a look at Materials.
- Three files: the button does not say why it waits.
- An answer that is not JSON at the sign-in shows “Unexpected token '<' … is not valid JSON”.
- “1 of its order lines have”; “Nexus · Nexus”; the filter of “Short from” says “1 Feb 2030” where the cell says “Feb”.
- `tests.md`: ten wrong passwords (it is five), “full screen” (it is the width), “row” (it is the code).

Should have caught it: tests.

**D14. `release.md`: what is missing or wrong.** Medium.
- The way to switch the old Nexus off and remove it (its backup and key off the server first, the owner's own yes). The old guide's daily copy of the backups to another machine is gone. The sentence that a copy of the **key** outside saves the backups from a lost server is not true: the backups stand on that server only.
- `.env` is in no backup, and no line says to keep its values with the key.
- `live` does not exist before the first merge has passed: step 5 cannot work before that. Say it.
- Anyone who may write to the repository can move `live` without a check, and `main` is not protected; GitHub does not offer it for this private repository on its present plan. “Moves only when every check has passed” is a habit, not a lock. Where the owner's yes stands in the road is not written: a merge is the release.
- After a failed build the check says to look into `.git/nexus-release.log`; that file is written only when the start fails. The words are in `journalctl -u nexus-follow`.
- After a cause outside the version is put right (disk, key), the clock does not try again. Say: by hand.
- The command to take the new one away, for a first release that fails; and that a failed first release leaves its version in `.env`.
- Step 6 needs the exact command with `psql -At`; with a heading in the output it is refused (safely).
- No look at the disk: Docker keeps what every build leaves behind, on a disk that the factory's own application shares.

Should have caught it: the task list (T021 and T022 have no “someone else follows it on an empty server”).

**D15. Three promises of the plan were dropped, and the owner's list does not say so.** Medium.
L11 (words in one place), L12 (two or three drawings first) and L13 (pictures with his own figures, then one question). `design.md` and `hadi.md` admit the first two; `product.md`, which calls itself the promises of the plan, is silent. L3 has no test at all.
Should have caught it: understand: every sentence of the plan becomes a line with a test.

## 7. What I could not check

- A browser: scrolling 1,200 rows, dragging widths, the width of a screen of 1280 or 1920, dark on a phone, the Data page on a phone, a file that changed after it was chosen (D6).
- Real Excel, and whether the owner finds what is short in five seconds.
- The plant's server: Traefik, the certificate, the timers, a real restart (I killed the release; Docker's own rules say which containers come back, I did not restart it), the way of a key into GitHub.
- The checks `live` on GitHub: `live` does not exist yet, so it has never run.
- The figures, the files and the server's answers: the other half (`check-1-figures.md`).
