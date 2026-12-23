# Review of piece 1 by one reader: code, security, use and look

Commit 35da1c1, 23 December 2026, on a copy of my own (port 8025, a database that started empty), with made-up files only. I built none of it. The build log, the tasks and the two checks before this one were opened only after findings 1 to 14 were written; 15 and 16 were met while I opened the proofs of the checklist.

**Verdict: must change.** One finding stops (1). The other fifteen are for the list. The calculation is right in everything I tried.

| Subject | Verdict |
|---|---|
| Code | ok; three limits have no test that could fail (3) |
| Security | must change (1) |
| Use | ok, with a list. Seen through requests and page tests, not in a browser |
| Look | not seen in a browser. From the 41 pictures I was given: a list, nothing that stops |

## What I saw

| Step | Who, how | What came out |
|---|---|---|
| Tests | `python -m pytest -q`; `npm run check` | 147 passed; 59 passed, “Nothing new leaves Hadi's rules” |
| The copy | `GET /api/health` | ok, version 35da1c1, worker ok |
| First sign-in | ann, omar, rita | Data and materials 403 until the password is changed. The same password, a short one, a wrong old one: each refused with its reason |
| Pages 15, 16, 41 and scenarios | ann uploads and publishes, rita reads: pages 16 and 41, A1, A26, A28, A30, A37, A40, A41 with A42, A50, A52, the day of the files itself, both sides of 0.001 | Every figure as the specification says. Page 15 only through its test |
| A calculation of my own | Written from the specification alone; 1,500 made-up plans as real files through the reading and the calculation. Compared: shares and state of each line, months, balance, gap, actions, conditions, orders waiting, state and ready day of each order | 0 differences. Among them short, late, covered, waiting, to check, no stock, another unit and a turn that is not known, orders that make parts for others |
| 1,200 materials | ann uploads, omar and a reader look | Worked out in 1.1 s. List 0.19 s, Excel 0.22 s, a material at most 0.14 s. The order of the list is right. 3 months are the first 3 of 12. 300 panels add up |
| Excel | A reader, 3, 6 and 12 months | Every row the same as the list, every balance adds up. A code `=1+1`, `007` or `<b>x</b>` stays text |
| Refusals | ann: three files, six, no Excel file, damaged, empty, the same twice, hold missing, two sheets, formula, column missing or twice, an unknown file, word for a number, too large, below zero, bad day, day in 2101, order twice, hold without a code or not in the stock or in another unit, material twice, two categories, a component before an order, files that look alike, a day in the future, older files, the same files again | Each refused with its reason, up to all at once. The plan in use stayed |
| Lines that miss something | No quantity, start, unit, code, components | Marked, the rest goes on |
| Every action as nobody and as a reader | Straight to the server, 12 addresses | Nobody: 401. Reader: 403 for all that changes the plan and for what was found in an upload |
| Made-up identity | Bad form token, other origin, other host, the digest of a session as its key, `X-Forwarded-For` | All refused. After signing out, closing the account or a new password the old sessions are dead (401) |
| Wrong passwords | Five for one name, then the right one | 429 also for the right one. A name that is not there gets the same words, in about the same time |
| Two at once | Two uploads at one moment; four presses of publish at one moment | One upload taken, one “busy”. One publication, three told; the revision grew by one |
| Another plan between | omar goes back while ann looks at a preview | ann is told, the preview is compared again, then it can be published |
| Stopped half way | Worker killed, files uploaded, worker started | Waits, then ready. The plan in use never changed |
| Eleven plans | Published one after another | Ten kept after the clean-up |
| Backup, worker, release | `scripts/try-backup.sh` and `try-worker.sh` on my copy, `try-release.sh` with its stand-in | Everything back; a dead worker fails the start; 16 scenes ok, but see 15 |
| Keyboard, on the page tests | Enter on a material, Escape | The panel opens and closes, the focus is back on the material, the period stays in the address |
| Wrong things on the page | Two new passwords that differ, wrong old one, refused publication, an address with nonsense, a column filter and then another view | The reason is there and what was typed stays. “No row matches”, with a button that takes the filter out |
| Text as code | `<img src=x onerror=…>` as code, name and supplier | Shown as text, no picture made |
| Contrast, from the colours of the library | Light and dark, 13 pairs | Text 4.88 to 9.2, edges of fields 3.47 and 4.23. All above what is asked |

## Findings

1. **Stops. Somebody without an account can stop Nexus, and it does not get well by itself.** Get a form cookie from `/api/me`, then send 1,000 MB as a file to `/api/uploads`. The body is taken in before anyone asks who is sending. `/tmp` lies in memory and counts towards the 768 MB of the container. Both processes of the application were killed (“sent SIGKILL! Perhaps out of memory?”), and 647 MB stayed in `/tmp`. After that ann's upload of four files of 31 MB, which is allowed, was cut off. It went through only after I started the container again. The health answer said ok all the time. Also: 40 half-sent requests from one computer, without an account, and nothing answered for 40 s. Breaks P1 and p21 (“rate controls”). A limit on the size of a request before it is read, in the proxy or the application, and a limit for `/tmp`. Should have been caught by: the look at safety.
2. **List. The sum behind a balance has its total in the wrong place.** Material, a month below zero, press the balance: the library makes the last line the bold total. Here the last line is “Still missing for the orders of this month alone”, not “Balance”. In my example −40 + 0 − 5 = −45 is followed by a bold 5. The same in the card of an order: the last line is “Missing on the day it starts”. In picture 27 that figure also stands out of the column of the others. The figures are right; the sum does not read as one. P8. Stage: the look at the pictures.
3. **List. Three limits can be changed and every test still passes:** the tolerance to 0.0011; “more deliveries than the stock report” no longer counting for who takes from an overdue one (R008); 20 wrong passwords from one address to 200. The program does all three right today. 15 other changes of this kind were caught. Stage: the tests.
4. **List. The day of the files is filled in with today.** Picture 2: nobody chose it, and the button is ready. Files of Thursday sent on Sunday are then “of today”: what is overdue is wrong, and so is the age that should warn after four days (P11). C38 wants it entered by a person, and `tests.md` says that the button waits for it. Stage: the plan of the page.
5. **List. A hold line without a unit is taken as if it had the unit of the stock, and nobody is told.** 10 KG in stock, 4 on hold without a unit: usable 6, nothing among the findings. P2 and R002 (“for each material and unit”). Stage: the cases of the rule.
6. **List. “Orders” in the list counts only the orders that wait.** A material that is enough shows 0 orders, while its panel says “Orders that need it” with a number. In Excel the same column is “Orders waiting”. One thing, two names. Stage: the words.
7. **List. Two of the pictures do not show what they are named for.** 1-sign-in is taken while the page still loads: grey bars. So nobody has seen the sign-in in light, and the check for readability there may have looked at the bars. 26-column-filter-dark shows the page twice, moved and in blue. Whether that is the camera or the page, nobody asked. Rows 112 and 118 of the checklist lean on them. Stage: the look at the pictures.
8. **List. Before there is a plan the page is not lined up.** 1c: “No plan yet” stands against the edge of the menu, without the margin of every other page. 1b: the first password stands in the corner of an empty page, without the name Nexus and without a way to sign out. Stage: the look at the pictures.
9. **List. Words are cut off.** At 1440 most descriptions of long names end in “…”, and the rest is only in a hint for a mouse. With the panel open the head reads “Balance at the en”. Codes break into two lines, on a phone already with 12 letters (“GASKET-NBR-” / “8”). hadi: a code keeps to one line; p18: full descriptions. Stage: the screen model.
10. **List. A shortage turns green while its sum is open** (picture 27: −16,664.8). Red means short everywhere else. Stage: the look at the pictures.
11. **List. A reader is sent the upload that is not published yet**, with names of files, problems and counts, in `/api/data`. The page hides it, and the findings of the same upload are refused with 403. Stage: the rights.
12. **List. The Excel file says “filtered by column” and not by which.** p20 wants the filters in the notes. Stage: the plan.
13. **List. A zero character in a name, in the filter text or in `kind` gives “Nexus could not do that” (500)** in place of a refusal. No harm seen. Stage: the tests.
14. **List. On a phone the refusal of files is squeezed** to half the width beside “Drop the upload” (12, 13). Stage: the look at the pictures.
15. **List. A restore starts the version that the shell names, not the one in `.env`.** With `NEXUS_VERSION` set in my shell, `try-release.sh` fails at “one that changed the tables and does not start”: the version before does not come back, “NEXUS IS DOWN”. Without it all 16 scenes pass. The clocks of the server do not set it; a person at the keyboard may. Stage: the cases of the release.
16. **List. The checklist says that no figure of the plant is in the repository. There are some:** `compare.md` and the tasks hold the number of its orders, lines and materials, and how many are to be bought, brought forward or checked. No code and no supplier. Whether counts are allowed is for the owner to say. Stage: the checklist.

## The promises, one by one

| Line | Case I tried | Its test | Result |
|---|---|---|---|
| P1 | Files known by content, changed names; every refusal above | `test_a45_…`, `test_t037_files_that_are_refused_…` | passed; see 1 |
| P2 | Lines without quantity, unit, start, code | `test_i04_…`, `test_t036_…` | passed but for 5 |
| P3 | Preview against the plan in use, findings of the new files | `test_t029_…`, page tests | passed. The hour: only its test |
| P4 | Plan after 23 refusals | `test_a10_a45_…` | passed |
| P5 | Back to an older plan, ten kept | `test_i03_…` | passed |
| P6 | Pages 16 and 41, 1,500 plans of my own | `test_page_15_…`, `16`, `41` | passed. The old results: not seen |
| P7 | Order, periods, views | `test_t037_the_list_starts_with_…`, `test_a44_…` | passed |
| P8 | 300 panels add up | `test_page_41_…` | figures passed; see 2 |
| P9 | 1,193 rows against the list | `test_t037_each_column_…` | passed; see 12 |
| P10 | Above | `test_i08_…` | passed |
| P11 | 4 days quiet, 5 days warning | `P11: files of … days ago` | passed; see 4 |
| P12 | Under half a second here | none | not seen on the server or with the plant's files |
| P13 | Pictures 5, 16, 22 | the browser test | seen in pictures |
| P14 | Pictures 9 to 13, 30, 31 | the browser test | seen in pictures; see 9, 14 |
| P15 | `try-release.sh`, `try-worker.sh`, `try-backup.sh` run here | the same | passed with a stand-in for docker; see 15. On the server: not seen |
| P16, P19 | Only the owner can say it | none | not seen |
| P17, P18 | `product.md` says itself: in part, not kept | none | as it says |

## Not seen

- Anything in a real browser: how it moves, print, zoom, dragging a column, a screen reader, a finger on a phone. Light sign-in: no picture shows it.
- The table of columns of 390 with 1,200 materials, and Data with a long list of problems: no picture.
- The plant's own files, and the comparison with the old results.
- Excel itself. Another program read the files.
- The server: clocks, certificate, proxy, the way of a release. Read, not seen. Whether the proxy there limits the size of a request is not written anywhere.
- A preview that waits an hour, a session after eight hours: only their tests.
- A file built to unpack into more than it says (read, not seen): the size is taken from what the file says of itself. Only who may publish can send one, and it is opened in the worker.
- A double press on “Publish” whose second press comes after the first answer (read, and seen with made-up answers): the server does nothing twice, but the person may read a refusal after a success.
- The words of headings seem to stand too close (“Theplan in use”, pictures 3 and 14). It may be the letters of the test browser.
