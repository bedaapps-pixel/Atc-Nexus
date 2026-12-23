# Review 2 of piece 1: use

Commit 430313a, 23 December 2026. Reader: use. I built none of it. Only the repairs of round 1 and what they touch.

**Verdict: must change.** Sixteen of the nineteen findings of use are repaired, or left for a reason that is true; so are 4 and 6 of the general reader. Three are repaired in part (2, 3 and 13). Two things that worked, or were not there, stop now: the Excel file is refused when the empty value is ticked, and a delivery stands in the panel with the wrong unit. All four are small in the code. The day of the files, the way back from a wrong one, the ticks of the list of materials and the way from old data to the upload hold.

How: the real pages in jsdom against my running copy (port 8023), every answer the server's own, a second person beside it by request; made-up files only. Before: 193 tests of the server and 67 of the pages passed. Then 18 repairs were taken out one at a time, and put back.

## Round 1, done again

| Finding | What I did | What came out | Repaired |
|---|---|---|---|
| 1, general 4. The day | Four files without a day; files of the 16th published as the 23rd; the same files with the 16th, also without the classification, also published by omar, also back and forth; other older files; three files | “Choose the day too”, the button waits, the server refuses too. The same files are taken with every other day, other older ones are not. Counts and day are right after it | Yes. See 9 |
| 2. “In use now” of another plan | Went back to an older plan while a preview waited; then while the files were still **worked out** | Waiting: compared again by itself, right. Worked out: compared with the plan that has gone, and it stays | **In part: 3** |
| 3. All that is wrong at once | A formula in the stock, faults in two others; a file missing, three of a kind, damaged, twice | All told, with rows. Not when the stock file stands in the place of the hold | **In part: 4** |
| 4. Whose upload | Omar's took the place of ann's; ann's own from another window; omar dropped it | Name and hour stand there, and the sentence fits all | Yes |
| 5. An old refusal | Refused, then the plan changed; then the day changed | It goes with the next plan, upload or press | Yes, and too early: 5 |
| 6. Refusal in sight | Refused at “Check the files” and at “Publish” | The focus is in it. Scrolling: not seen | Yes |
| 7. Signed out with files chosen | Ended the session, pressed | The door says that the files have to be chosen once more | Yes, by its words |
| 8. Ticks and the next plan | Ticked, then another plan | Materials: gone. Data: not | On Materials. See 7 |
| 9. The day of a refused upload | A new page | Empty | Yes. See 8 |
| 10. Findings after a drop | Dropped with one open, no plan yet | Closed by one's own press. Not when somebody else drops it | Yes for one person. See 10 |
| 11. The corrected file | Same name, another folder | Takes the place of the old one | Yes. See 11 |
| 12. No classification | First plan with four files | The page asks for it “this first time”; the preview says “Not sent” | Yes |
| 13. Excel names the ticks | Ticked months, a count, nothing left | “All, Short from: Jan or Feb”; nothing is written when no row is left. With the empty value: refused | **No for the empty value: 1** |
| 14. Kept views | Read | Piece 3. True, and it can wait | Left |
| 15. Two plans of a day | Went back to one | The question names the hour. The message after it does not | Yes |
| 16. Keyboard | Read; focus after “Publish” | Tab and Ctrl C are told to Hadi: true, and it can wait. The focus still falls to the start of the page, and that stands in no document | Left |
| 17. “Ann” | ANN, Ann, five wrong ones in mixed letters | One name, also for the lock | Yes |
| 18. A way out | rita, first password | “Sign out” leads to the sign-in | Yes |
| 19. The finding at its material | A difference that no order hangs on | The panel says so | Yes |
| General 6 | List, panel, Excel | “Waiting”, “2 orders wait for it”, “Orders waiting”: one count | Yes |
| General 8, 14 | The page in text | The mark and the way out are there. Margin and width: not seen | Not seen |

**“If it comes” and “Waiting”.** On 6,000 made-up plans, each over 3, 6 and 12 months: the words stand in no month of a material that is called enough, no material that waits for a delivery or runs short has nobody waiting, and none that is enough has. They are true wherever they stand. Where they are missing: 12.

**Old data.** On the fifth day “Upload new files” leads ann to the page Data, and to the preview when one waits. rita sees the age and no link.

**Would its test fail?** Yes for 13 of 18: the preview compared again, the same files (upload and publish), reader, name, delivery at its material, the plan before, ticks, focus, the refusal that goes, the words and the button of the day, the finding at its material. No for five: “Not sent”, the hour in the question, the panel closed after a drop, and both limits of “if it comes” (a balance of exactly zero; one that equals the late delivery).

## New findings

1. **The Excel file is refused when the empty value of a column is ticked. Stops.** All, filter “Short from”, tick “—” (what is not short), Export: “The request could not be read.” (400), as often as one presses. The library's empty value is a zero character. T046 sends the ticks along, T043 refuses that character: each right, together not. In 35da1c1 only “filtered by column” was sent, so it worked there (read). `MaterialsView.tsx`, `ticks`. The columns “Short from” and “Waiting” have such a value. Breaks P9.
2. **A delivery stands in the panel with a unit that is not its own. Stops.** Orders ask for a material in M, the stock counts it in KG, a delivery of 500 KG is Ready: the panel says “Deliveries (1), 500 **M**”. A material that is not in the stock file, orders in KG, delivery of 300 PC: “300 **KG**”. Since T044 such a delivery is tied to the material by its code, but only the list “Not counted” writes its own unit; `Delivery` writes the unit of the material. The fault of the unit is just the case where a person looks at this. Beside it “No order of these months needs it”, though one does and nobody knows its cover, and “Coming” of that month is 0 or “—”. Breaks P8.
3. **A preview can still stand beside a plan that is not in use. Stops: finding 2 of round 1, by another road.** Upload, and while “Nexus works the files out. You can go on working.” press “Use this plan” at an older one. The preview says “Runs short: in use now 5. No longer short: 5”; the plan in use has 3. It stays so until Publish is pressed; then it is refused, compared again and right. The time for it is the seconds of the working out, one person alone can do it, and nothing wrong is published. `_use` sends back only what is `ready`, and the worker does not look at the revision again before it writes `ready`.
4. **The stock file twice hides what is wrong in the others. Stops, by the letter of P1 only.** The stock in the place of the hold, faults in the orders and the transfers: only “is there twice” and “look alike” are told, the other faults come with the next upload. `_roles` gives back nothing at all in that case. T044 names the doubled file. It costs a round, nothing is lost.
5. **A refusal at Publish goes before it can be read. List.** Omar changed the plan, ann presses Publish: “The plan in use changed … Look at the new one first” stood for 1.6 seconds, then the comparison was done and only the green button was there again. The same with “Another plan came into use …”. The state of the upload counts as “what it speaks of has changed”.
6. **“Somebody changed the plan in use” is pushed away. List.** On Materials, with a preview waiting: it stands 1.5 seconds, then “The new files are worked out. See them on the page Data, then publish.” takes its place, because the preview is compared again by itself. One message shows at a time. Before the repair nothing came after it, and it stood eight seconds (read).
7. **A tick in “Matters” lives on in the new files. List.** Data, tick “No”, upload: the preview shows one of three lines, and the two that matter are hidden just before publishing. “1 of 3 rows” and “Clear filters” are there. It also lives through the publishing. Finding 8 of round 1, on the other page.
8. **The day stays when all the files are exchanged. List.** Files of the 16th and that day; then four files of the 18th with the same names: the 16th still stands there and the button is open. The day belonged to the files before.
9. **“These files are older” does not say the way out. List.** Whoever published a wrong day and comes with the next files reads only that they are older. That the first files can be sent again with the right day stands on no page. And after going back to a later plan, a preview of an older day keeps its Publish button, which can only refuse.
10. **“The findings could not be read” is still there when another person drops the first upload. List.** With a finding open and no plan yet.
11. **Two different files with one name cannot both be chosen. List.** Stock and hold saved under one name in two folders: the second takes the place of the first without a word, and “One more file is needed” stays. In 35da1c1 both stood there (round 1, finding 11). The way round is another name.
12. **A shortage that counts a late delivery does not say so. List, for the owner.** Need 20, a late delivery of 15: “−5”, “The lowest balance is −5”, “Buy 5”. Without the delivery it is −20. P20 promises the words only from zero up, and “Confirm delivery 15” stands above it. T048 says more than that: “a balance that hangs on a delivery nobody confirmed”.
13. **A hold that is right is blamed when the stock file is damaged. List.** “hold.xlsx is empty” or “hold.xlsx: the column Incoming is missing”: the hold is then taken for the stock. Neither is a fault of a hold.
14. **“Nexus does not answer” stays in red after “Nexus answers again”. List.**
15. **Documents. List.** `tests.md`: the new line “Materials” stands in the middle of “Data”, so six steps of Data now read as steps of Materials. `system.md` says “with all reasons at once”: see 4.

## Not seen

- Anything of a browser: whether the focus brings a refusal into sight, colours, margins, the width on a phone. The pictures I had are of the commit before.
- Excel itself; another program read the notes.
- The hour of a preview and the eight hours of a session: moved by hand.
- A choice in a filter with so many values that the notes are cut at 300 letters (read, not seen).
- The plant's own files, so not how often 2 happens there.
