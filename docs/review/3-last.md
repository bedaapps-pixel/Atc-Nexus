# Review 3: the last repairs

Commit ac43216, 23 December 2026. I built none of it. I looked only at what changed since 430313a, against the eight lines of T049. My own copy (port 8025), made-up files only.

**Verdict: not yet, for one line in `App.tsx`.** One repair does not hold once the page was opened again (finding 1). No figure, no data and no right hangs on it. Everything on the server holds. When finding 1 is repaired, or taken to the owner by its name, nothing I found stands against showing him this.

First: 201 server tests and 71 page tests passed; the copy answers with version ac43216.

How: requests to the copy by ann, omar and rita; the real pages in jsdom, both against the copy and with made-up answers; the reading of the files called directly. The same trials on 430313a where I say “before”.

## The lines of T049

| Line | What I did | What came out | Holds |
|---|---|---|---|
| A delivery with its own unit | 9 materials: stock in M and orders in KG; one code asked for in KG and M; stock without a unit; not in the stock file; “kg” beside “KG”; deliveries of one code in KG, in M, without a unit, done, and not Ready. Read the answers and the panel | Each delivery has its own unit and its own reason, and stands at every material of its code. Counted only in the same unit, and what counts adds up. “Buy 7 KG … 7 M is on PO-01, which is in another unit. See that first.” | Yes |
| The empty value in Excel; the mark | The page against the copy: ticked “—” in “Short from”, in “Waiting”, in both, and “—” with 1. Opened the four files. Filters of 299, 300, 301 and 5,000 letters | Written each time, with the rows of the screen; the notes say “Short from: —”. The mark comes from 301 letters on | Yes |
| The plan changes while an upload is worked out | 14 times back to another plan, 0 to 2 seconds after an upload of 1,200 materials: 6 while it waited, 6 in the middle, 2 when it was ready | Never ready with the figures of the other plan, in no reading | Yes |
| | 48 seconds with five people at once (upload, publish, go back, drop, read: 810 requests) and the clean-up 173 times beside them | No 500, no deadlock, no answer over 5 seconds, nothing left hanging. A preview compared with another plan than the one in use: 0 times. 14 published | Yes |
| | The worker killed after the plan changed, in the middle of the work | Taken up again and right | Yes |
| Files twice or missing | All 4,096 ways in which orders, stock, hold and transfers can be right, missing, twice, two different ones, damaged, empty, without rows, or with a bad row | No crash. A stock or a hold file twice hides nothing in the others any more. Not every sentence is true: findings 4 and 5 | In part |
| The plan before in the list | 11 plans more, back to the oldest, publish, clean up, take the step back, clean up | It is there at once, and the list is the same before and after the clean-up. Eleven at most here | Yes |
| The refusal stays; nobody is told twice | Refused, then waiting, working, ready, published. Refused as busy | The refusal to publish stays until the next press and goes with it; “busy” goes when the other upload is done. The message: finding 1 | In part |
| The findings | A tick in “Matters”, then a new preview. Dropped by another person, without and with a plan in use | The tick is gone. Without a plan the panel closes. With one: finding 2 | In part |
| The day, the names, the way back | All four files again; one again; two of one name at once; all taken out. A wrong day put right to an earlier one, without the classification | The day is asked again only when no file is left. The name is said. “These files are older” says the way, and the way works; without the hold it is refused, rightly | Yes |

## Findings

1. **Stops, by the letter only: a repair that does not repair for whoever opened the page after the preview was ready.** ann opens or reloads Materials while a preview waits. omar changes the plan. She reads “Somebody changed the plan in use”, and as soon as the files are compared once more, “The new files are worked out. See them on the page Data, then publish.” takes its place. That is finding 6 of use in round 2, and the line “nobody is told of a comparison as if it were a new upload”. Whoever stayed on the page since the upload is told rightly. Cause: in `App.tsx` the effect ends at `if (!old …) return` before it has written down that this upload was ready already. With the two lines about `worked` above that return, tried in a copy outside the repository, it is right in all three cases. The test cannot see it: it stands on the page Data, where this message is never shown, and it stays green when the repair is taken out.
2. **List. With a plan in use, the findings do not close when another person drops the upload.** The panel stays under the same title and shows the rows of the plan in use, without a word. The finding of round 2 (no plan yet) is repaired; the sentence of T049 says more than is so. After such a drop without a plan, the panel also opens by itself with the next upload, even when that has nothing of this kind.
3. **List. Something that was told is now hidden.** When the stock or the hold is missing, and the orders or the transfers too, only the first is told. Before, both were. It takes two different files of another kind to come to four, so it is rare; it costs one more round.
4. **List. A good hold is still blamed when the stock file is only missing, not damaged.** A hold without rows: “hold.xlsx is empty”, beside the right sentence. A hold without the column Incoming: “the column is missing”. T049 names this only for the damaged file. It was so before.
5. **List. Three files of the stock kind.** “Stock on hand: 3 files. Send one.”, and when they are all different also “Quality hold: the file is missing”, though it is there. It was so before.
6. **List. A corrected file is also “chosen twice”.** Whoever puts one file right and chooses it again reads “was chosen twice: the last one counts”. True, but it sounds like a fault.
7. **List. No test sees that a filter on the findings ends with the files.** With the key of the preview's table taken out, all the T tests of the pages stay green. The page does it rightly.

## Not seen

- Anything of a browser: places, colours, widths, the two pages of a failure that got a frame, the button “Sign out”.
- Excel itself: another program read the files.
- The hour of a preview and the five minutes of the clean-up as they pass: I called the clean-up, with shorter limits in the trial of five people.
- The plant's own files, and the largest files that may be sent: how long publishing waits while such an upload is written.
- Backup, restore and release: not touched by these repairs.
