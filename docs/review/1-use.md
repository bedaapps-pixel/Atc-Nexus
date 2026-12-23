# Review of piece 1: use

Commit 35da1c1, 23 December 2026. Reviewer: use. I built none of it. My findings were written before I opened the build log, the tasks or the two checks.

**Verdict: must change.** Three findings stop, sixteen are for the list. The daily road works from start to end: sign in, upload, look, publish, read, take the Excel file, go back to an earlier plan. What stops is what happens when something was typed wrong or came in between.

## How it was looked at

The real pages ran in jsdom, pressed and typed into as a person does, against my running copy at http://localhost:8023 (each request and each answer was the server's own). There is no browser here. The tests I wrote for it are in frontend/src/use of my clone, not committed. Tests first: 147 of the server and 59 of the pages passed, and `npm run check` was clean. The files were made up: `inputs/samples`, `inputs/many`, and `tools.sample` for 16, 18 and 20 December, some of them spoiled by hand.

## What I saw

| Step, account | What I did | What came out |
|---|---|---|
| Sign-in, ann | Nothing typed; a wrong name; a wrong password | “This is needed”; one sentence for both |
| Sign-in, rita | Five wrong ones, then a sixth, then the right one | “Too many tries. Wait a quarter of an hour”, also for the right one |
| First sign-in, ann | Too short, two that differ, the old one, a wrong present one, a common one | Each refused with its reason. All three boxes keep what was typed |
| No plan yet, ann | Materials, then the button to Data | Leads there. The button waits and says how many files are missing |
| Files, ann | One twice, six, a .md dropped in, one taken out | Each is told. The button waits |
| Upload, ann | Pressed twice; away to Materials at once | One upload. The message comes there, and a 1 stands at Data |
| Preview, ann | Every finding opened; Drop; Publish pressed twice | Rows with their numbers. After Drop the files and the day are still in the box. Published once |
| Refusals, ann | Not Excel, no column, two of a kind, formula, #N/A, 118 bad cells, four faults in two files, the files in use, an older day | All refused, the plan in use stayed, the files stayed in the box. See 3 |
| Materials, ann | Four views, search (words in any order, nothing found), five actions, category, 12 months, sort, column filter, views, reload | Counts are the rows. Way back when nothing is found. Sorting and filter end with a reload, the period stays in the address |
| Panels, ann | Five read from top to bottom. All 1,193 of the large plan by request | Months, needs, deliveries and the steps of each action add up in all of them. 12 months change none of the first six |
| Excel, ann and rita | All, a filter, 1,193 rows | The rows of the screen. All months add up. The notes say day, plan and period |
| Back, ann | Two materials, then Back; Forward; Back after signing out | The panel closes once. After signing out: the sign-in and nothing else |
| Keyboard, ann | Arrows, Enter, Escape, Ctrl C, Ctrl K | All work, and Escape goes back to the row |
| Go back to a plan, ann | Use this plan, Cancel, then yes | The question starts on Cancel. The plan left behind is in the list |
| Two windows, ann | The plan changed in the other one: Export, a material, a yes that was open | Nothing done on the old plan, it is told, the new one is shown |
| Ann and omar | Omar changes the plan before Ann publishes | Refused, compared again, then it can be published. See 2 and 4 |
| rita | Data, Materials, Export | No upload, no “Use this plan”. The Excel file comes |
| rita, account closed | The next press | Out at once, and cannot come back in |
| Nexus down; the worker stopped | Sent the files | It is told, the files stay. The upload goes on when the worker is back |
| Very many, ann | 1,200 materials, 5,897 lines of one finding | 1.7 s to the preview, 0.3 s to the list, 0.3 s to the Excel file. “The first 5000 of 5897” |
| Phone width, ann | Filters, menu, account, dark | Each can be pressed. The filter counts at its button |

## Findings

1. **A plan published with the wrong day cannot be put right. Stops.** The day in the box is today, and nobody has to choose it. I uploaded the files of 16 December without touching it and published. The pages now say “Data from 23 Dec, today”, and the day decides what is late. I chose the same files with 16 December: “The plan in use is of 23 Dec 2026. These files are older.” With a first plan there is no way on but a new export from Odoo. With an earlier plan there is one (use that plan, then upload again), and the page does not say it. Breaks P4 and P5 in effect: the wrong plan keeps the place. Likely on the very first day, when files of last week are uploaded. Stage: plan; the case is not on the test sheet.
2. **“In use now” in a waiting preview is of another plan after going back. Stops.** Three plans of one day: A, B in use, C waits. The preview says “Runs short: in use now 5, new plan 4. No longer short: 1”. I pressed “Use this plan” at A. The page said that A is in use, and the preview beside it still said 5 and 1. The truth is 6 and 2: that is what it showed after I pressed Publish and was refused. One person alone can do this, and it stays wrong until Publish is pressed or the hour ends. Publishing itself is guarded. The table of findings below it takes “In use now” from the new plan, so one page speaks of two. Breaks P3. Stage: tests; a test looks at the refusal and not at the figures before it.
3. **Not everything wrong is told at once, and not always with the row. Stops, by the letter of P1** (“all of it at once, with the file and the row”; `system.md`: “with all reasons at once”). Four files: a formula in stock, three faults in orders, one in hold. Only “stock.xlsx has formulas” came out; the other four come with the next upload. The same with a missing or doubled file. And a formula or an #N/A is told without its row, in files that can have a hundred thousand of them. Nothing is lost, it costs rounds. `tests.md` promises only “the file by its name”, so the sheet asks less than the plan. Stage: test sheet.
4. **What it says of an upload that somebody else replaced is not true. List.** Ann looks at her preview, omar uploads. Ann presses Publish: “It was published, or its hour has passed.” Neither happened. In its place stands omar's preview with a Publish button, and nothing says whose files they are. If she had not pressed, she would not have been told at all. Two windows of one person do the same. P3. Stage: build.
5. **An old refusal stays. List.** “This upload is no longer waiting…” was still on top after omar had published and the page had shown the new plan. It goes only with the next press. Stage: tests.
6. **A refusal stands at the top of Data, the buttons far below. List** (read, not seen). Nothing scrolls to it or moves the focus there. On a phone, and at “Use this plan” under a long page, a press can look as if nothing happened. Stage: build.
7. **Signed out while files are chosen: they are gone. List.** The page says “Sign in to go on where you were”. The page and its filters come back, the files and the day do not. Stage: test sheet.
8. **A tick in a column filter lives on when the plan changes. List.** I ticked January at “Short from”. A new plan came with two materials short in December, one of them new. The page said “You see the new one” and showed one row: the two most urgent were hidden. “1 of 6 materials” and “Clear filters” are there. P7. Stage: plan of the page.
9. **The day of a refused upload is proposed the next morning. List.** Refused with 20 December; 14 hours later a fresh page proposes 20 December and not today. The refusal stays a day. With new files this leads to finding 1 the other way round. Stage: tests.
10. **Dropping the first upload with a finding open leaves “The findings could not be read” beside the page. List.** Try again cannot help. Stage: tests.
11. **A corrected file from another folder stands beside the old one. List.** Same name, another size: two lines “orders.xlsx”, no word, and the button is open. The server refuses it as two files of a kind. Only a file saved over the old one takes its place. Stage: build.
12. **A first plan without the classification says nothing. List.** The page says to add it only when it changed, so on the first day it is left out, and the preview does not name what is missing. Stage: test sheet.
13. **The Excel file does not name a column filter. List.** “All, filtered by column”: which one is not there (specification page 20 asks for the filters). With no row left, Export still writes an empty file and says “0 materials written to Excel.” P9. Stage: test sheet.
14. **A view keeps the columns only. List.** Kept in All, used in Runs short, it shows other rows. View, action, category, period and search are not in it, and nothing says so. Stage: plan of the page.
15. **Two plans of one day cannot be told apart in the question. List.** “Use the plan of 23 Dec 2026?” while the plan in use is also of 23 December; the message after it is the same. The hour of publishing would do. P5. Stage: build.
16. **By keyboard the first material is 52 presses of Tab away**, because each head has three stops. After “Check the files” and after “Publish” the focus is at the start of the page. Ctrl C on “Buy 101.5” copies “Buy”. Ctrl K is a way round. **List.** Stage: build.
17. **“Ann” is not “ann”. List.** A capital in the user name is refused as wrong, and counts for the lock. Stage: build.
18. **The page “Choose your own password” has no way out. List.** Whoever signed in with the wrong account cannot sign out there. Stage: test sheet.
19. **A finding that matters does not appear at its material. List.** “Deliveries and stock report differ, matters: yes” names a material whose panel says only “Enough”. That follows R008, but the person sent to look finds nothing, and the row does not lead to the material. P8. Stage: plan of the page.

## Not seen

- Anything of a browser: whether a message is in sight, scrolling, dragging a column wider, a real file saved again after it was chosen, the menu for choosing files, a real phone. The pages were looked at in text, and a few in the pictures.
- The Excel file in Excel. Another program read it.
- Eight hours of a session and an hour of a preview: I ended the session and moved the hour by hand. In the minutes before the clean-up an upload whose hour is over still stands there with its button; Publish refuses it.
- The change of the day at midnight in an open page, and more than ten plans.
- The colour of the old age of the data: “5 days old” and “7 days old” were read, the colour is held by a test.
- P16 and P19 are the owner's. P12 on the plant's server.

## For the others

- Security: `/api/data` gives rita, who only reads, the file names and the faults of an upload that is not published. No page shows them to her.
- Look: the refusal at the top of Data on a phone (finding 6); the lists in a filter say “1 Jan 2027” where the column says “Jan”.
- Code: nothing found. The sums of 1,193 panels held.
