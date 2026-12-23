# Review 4: the last lines

Commit 2d3cb73, 23 December 2026. I built none of it. I looked only at `git diff ac43216 HEAD`, without `docs/checklist.md` except row 134. My own copy (port 8025), made-up answers only.

**Verdict: yes, the owner may be asked to publish this commit.** Nothing I found stops it. Finding 1 of [review 3](3-last.md) is repaired. Five small things for the list; two of them are about tests and records, not about the program.

First: 201 server tests and 73 page tests passed, with the type check, the code check and Hadi's rules. The build passes. The copy answers with version 2d3cb73, the worker is well, and it serves the same style file that I built.

## Who is told “The new files are worked out”

Ten small tests of my own on the page Materials, reading every message that appears, and two on the page Data for the findings. They passed in each of five runs.

| Case | What came out | Right |
|---|---|---|
| First upload, no plan yet | Told once | Yes |
| Page opened while a preview is ready; the plan changes; compared again (finding 1 of review 3) | Only “Somebody changed the plan in use” | Yes |
| A preview waits, then a new upload of one's own | Told once | Yes |
| A preview waits, then somebody else's upload; later compared again | “… uploaded other files”, then told once; not again after the comparison | Yes |
| Refused, then a new one ready; also when the page was opened on the refused one | The refusal, then told | Yes |
| Page opened during the first work | Told once | Yes |
| Page opened during a second comparison | Told, as if new. The page cannot know better | List, 2 |
| Nothing waited, and the next reading finds somebody else's ready at once | No message, only the count at Data. The same at ac43216 | Yes |
| A person who only reads | Nothing. The server does not send them an upload either | Yes |

With `App.tsx` of ac43216 put back, my test of the second row fails each time (3 of 3). The test of the repository does not: finding 1.

## The other lines

| Line | What I did | What came out |
|---|---|---|
| The findings close with the files | Dropped by another; compared again; another upload in its place; only read again | Closed in the first three, open in the last. With the closing taken out two tests of the repository fail |
| `told` in `workbooks.py` | All 72 ways of 0 to 2 orders, 0 to 2 transfers, stock, hold and an unknown file, there or not | Each missing file is told, once, and nothing untrue. With an unknown file nothing is called missing. With the old line put back the test fails |
| `scripts/try-worker.sh` | Ran it whole on my copy | “A dead worker fails the start.” “The real one passes.” The log is read whole, so the pipe cannot break any more |
| “was there already” | Read, and its test | True for a corrected file as well |

## The looks

- Nothing of the other two is left: no `looks/`, no step in the browser test, no class, no word in code or tests.
- I built ac43216 and this commit and compared the style they give out. One line differs: `.nx-more{flex:none}`. `look.ts`, the library and its version are the same.
- `.nx-more` stands on the “+1” of the list and nowhere else. It keeps the “+1” from being squeezed into two lines, and does nothing more. See finding 4 for its other side.
- `product.md` (P18, P19), `design.md`, row 134 (the builder's column) and `review/README.md` say what the code shows: the first look is the program as it stood, the others are gone, and no drawing came before the building.

## Findings

1. **List. The test of the repair does not always see the fault.** With `App.tsx` of ac43216 put back, “on another page nobody hears of a comparison …” failed in 7 of 12 runs alone and in 1 of 3 runs of the whole file. It looks for the message in the moment the count appears, and the message comes a moment later. It never fails wrongly. Let it wait a little, or for something that comes after the message. The repair itself holds.
2. **List. A page opened in the seconds of a second comparison hears “The new files are worked out”.** Rare, and no harm: the files are there to be seen.
3. **List. With no upload in sight, the findings stay open when the plan in use changes.** Seen as a person who only reads: the panel stays under its title while the new plan has nothing of that kind. The comment in `DataView.tsx` says more (“closes with them, whoever took them away”). The panel reads the new plan, so no old row is shown as new.
4. **List. The browser test of the “+1” measures only its height.** The “+1” does not shrink now, and neither does the label before it; what does not fit is cut at the edge of the cell. With a long figure on a phone the “+1” could be cut instead of broken. Read, not seen. Measure also that it ends inside its cell.
5. **List. Two sentences of the records.**
   - `review/README.md`: “four of the six are repaired with a test each”. Finding 7 of review 3 is not: with the key of the preview's table taken out, all 73 page tests stay green. The page does it rightly. The new test sees that the panel closes, not that the tick in the table ends.
   - `checklist.md`, row 134, the reviewer's column: it speaks of `looks/2.css` and of the browser test that takes both. True on 34a44dc, which it names; both are gone here.

## Not seen

- Anything of a browser: the ten browser tests on this commit, the picture `30b-phone-waits-dark`, where the “+1” stands on a phone.
- The run of the checks on GitHub for this commit, and the count of 11 browser tests on 34a44dc that the README names.
- The preview that the owner was shown, and his own words with their hour. I compared only what the code says of the choice.
- The rest of `checklist.md`; backup, restore and release: not touched by these lines.
