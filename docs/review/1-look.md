# Review of piece 1: look

Commit 35da1c1. Reviewer: look. By pictures, code, small page tests and requests to my copy (port 8024).
There is no browser here. All 41 pictures of `inputs/pictures` were opened one by one. A state without a picture is "not seen".

## Verdict: must change

One line of the plan is still owed to the owner (finding 1). It is met by showing him, not by code. Nothing in the look stops a person from their work. The other findings are for the list.

## What I saw

| Step | How | What came out |
|---|---|---|
| Tests | `python -m pytest -q`, `npm run check` | 147 and 59 passed. "Nothing new leaves Hadi's rules." |
| Copy | `docker compose ps`, `curl -I localhost:8024/` | Three parts healthy, 200 |
| Order of the rows | ann: uploaded and published `samples`, then `many`; read `/api/materials` for 3, 6, 9 and 12 months | 1,193 materials. Short ones first, by month, then by most waiting orders. After them the rest, by most waiting orders. True in all four periods |
| Contrast from the code | Worked out from the library's colours, which `look.ts` does not change | See the table. Nothing is under its limit |
| Contrast on the pictures | 34 places measured, light and dark | Lowest: white on the green main button, 4.9. The pictures are JPEG, so the darkest ink is a little off. The figures from the code are the exact ones |
| States with no picture | Ten small page tests of my own, not committed. Nine ran as meant, the tenth (the card of a figure) failed by my own mistake and proves nothing | Old data turns to a warning in words, "10 days old". The page title is "Materials · Nexus". Only the code is fixed when the table moves sideways |

### Contrast, from the code

| Words on their ground | Light | Dark | Needed |
|---|---|---|---|
| Main text on white or dark sheet | 16.8 | 15.3 | 4.5 |
| Quiet text on the sheet, on a table head, on the open row | 6.2, 5.7, 5.4 | 7.3, 6.5, 5.8 | 4.5 |
| Red balance on the sheet, on the open row | 6.5, 5.7 | 8.4, 6.7 | 4.5 |
| Badges: Buy, Bring forward, Confirm delivery, To check, Review hold | 5.7, 5.9, 5.9, 6.6, 7.6 | 7.5, 7.4, 9.2, 7.7, 8.6 | 4.5 |
| Main button | 4.9 | 7.5 | 4.5 |
| Edge of a box on the sheet, on the ground | 3.5, 3.3 | 4.2, 4.6 | 3 |

### The owner's wishes

| Wish | |
|---|---|
| No navy | Kept in the light. In the dark the ground of "Bring forward" is #17283f, a very dark blue: question 3 |
| No bar on top at a desk | Kept, pictures 5 to 7, 14 to 29. A phone has one, with the menu and the search |
| No title of the page | Kept at a desk. It is there for a screen reader |
| Search by shortcut, in the middle | Kept, picture 8. Ctrl K stands in the account menu too |
| The whole width for the table | Kept: from the menu to the edge at 1280, 1440, 1920. The height is not (finding 2) |
| A tidy side menu | Kept at a desk: 88 wide, sign and word. Narrow on a phone (finding 16) |
| All light or all dark | Kept in every sound picture: page, panel, menu, dialog, card, sign-in |
| "Nexus" alone | Kept: sign-in, phone menu, window title. No company name found on a page |
| One balance for each month | Kept |
| First to run short on top, then most orders waiting | Kept, by picture 16 and by the copy |

## The method, point by point

M = Materials with its panel, D = Data, S = sign-in and password. The numbers in brackets are findings.

### What comes first

| Point | M | D | S |
|---|---|---|---|
| 1. By what it costs to miss | Kept | Kept: a refusal stands over the upload. Order of the rest: question 2 | Not needed: one form |
| 2. Most at stake first in a list | Kept | Kept: what matters first, then the count | Not needed |
| 3. Colour with an order | Kept: red only for short, blue and amber apart. In "Runs short" every row has red, as every row is short. Blue has no written meaning (15) | Kept | Kept |
| 4. A count is work waiting | "All 1193" is a total (12) | Kept: 1 at Data | Not needed |
| 5. What cannot be acted on does not interrupt | Kept | Kept | Not needed |
| 6. Same thing, same place | Age of the data always at the far end. Export moves 400 to the left when the panel opens | Kept | Not kept between the two password forms (9) |

### The head of a page

| Point | M | D | S |
|---|---|---|---|
| 1. No page name | Kept | Kept | Not needed |
| 2. A view does not repeat it | Kept | Not needed: no views | Not needed |
| 3. Views, filters, actions in one bar | Not kept: the actions stand in a bar of their own (2) | Not needed | Not needed |
| 4. One control for one kind of choice | Period has four choices and is a dropdown; the method gives two to five a `Segmented` (12) | Kept | Not needed |
| 5. One line, or two whole ones | Not kept: two lines at 1440 and 1920, three at 1280 (2) | Not needed | Not needed |
| 6. One edge, nothing cut | Empty page (5), tabs on a phone (4) | Kept | Loading (5) |
| 7. Phone: views, what needs a look, rows | Not kept (4) | Kept | Not needed |

### Use the space

| Point | M | D | S |
|---|---|---|---|
| 1. Table to the foot, head and total in sight | Kept with rows. With nothing found the foot jumps up, picture 20. The line over the months leaves when the table is moved (11) | Not needed: short tables | Not needed |
| 2. Panel of 240 to 300 | 400, the library's own. At 1440 one month stays in sight beside it, at 1280 none. The panel holds the months of the open one, so the work goes on | 400, same | Not needed |
| 3. No frame in a frame | Kept | Kept | Kept |
| 4. A code keeps to one line | Not kept (3) | Kept | Not needed |
| 5. A short block is a sentence | "No delivery is open" is a heading over nothing. Foot lines under small tables (13) | Same foot lines (13) | Not needed |
| 6. Compact | Kept | Kept | Kept |
| 7. Four widths, longest words | Seen | 1440 and 390 only | Sign-in dark at 1440 and 390, first password light at 1440 |

### What to show, the story, figures, states

| Point | M | D | S |
|---|---|---|---|
| The decision in one sentence | Kept, `design.md` | Kept | Not needed |
| Three divisions tried on real rows | Not written anywhere: only the four views are named | Not needed: a list of files | Not needed |
| Four places for information | Kept: seen, counted, one press away | Kept | Not needed |
| The system concludes | Kept: "Buy 645.9", and the panel says why | In part: two counts with no difference (7) | Not needed |
| Points at the exact place | Kept: order, delivery, supplier, day | Kept: file and row | Not needed |
| What is missing is shown | Kept: "+1", "Not counted", "Not in the plan" | Kept | Not needed |
| A row says why, in words | Kept | Kept | Not needed |
| Details beside the list | Kept at a desk | Kept | Not needed |
| One main action | Kept: none is needed | Kept: check, or publish | Kept |
| Unknown is a dash, not 0 | Kept in the code, read | Kept in the code, read | Not needed |
| A figure explains itself | Kept, picture 27, but see (6) | No card on the four counts. Not needed: they are plain counts | Not needed |
| Never by colour alone | Kept: minus and bold with the red, sign and word with a state, word in each badge, line and bold under the chosen tab | Kept | Kept |
| Empty, one row, many, long | Seen: 1c, 21, 16 and 17, 18 and 19 | Seen: 2, 3b, 15 | Not needed |
| Loading, failed | Picture 1 only, by chance (5) | Not seen | Not seen |

## Findings

Stage: where it should have been caught.

1. **The two or three drawings of the menu and the colours were not shown.** Plan, assumptions, "What I decided": he sees two or three with the page of the materials, and the work goes on with the recommended one until he chooses. `docs/product.md` P18 says "Not kept", with a choice of looks promised before publishing. The look is Hadi's own with smaller corners, and nothing in the repository shows a second one. To put right: show them before the question "publish?". **Stops.** Stage: the model, before the code.
2. **The table tools take a line of their own.** Views, Columns and Export stand at the right end of an empty line, pictures 5, 16, 20. The table's head starts at 136 of 900 at 1440 and at 180 at 1280, where the controls take three lines. That is one to two rows of the table lost all day. Method: head of a page 3 and 5. The builder knows it (`docs/hadi.md`, proposed to the library). List. Stage: the model.
3. **A code breaks into two lines.** At every width: the long code in pictures 16, 18, 19, 22, also at 1920. On a phone already at 12 letters, pictures 9 and 31. Its row is then higher. Method: use the space 4. Cause: the width of the column in `columnsOf`, 156 and 126. List. Stage: pictures with long words were taken, and nobody measured this.
4. **On a phone the list starts at a third of the screen.** Pictures 9 and 31: title, tabs, filters, age, tools, then the head at 262 of 844. The fourth tab, "All", is out of sight and nothing says so. With a material open (10, 11) tabs, filters and age stay over it, and it starts at about 190. The library's guide says a panel takes the page. List. Stage: the model of the phone.
5. **What stands alone touches the edge.** Picture 1c: "No plan yet" and its button start at 88, on the line of the menu, where every other page starts at 104. Picture 1: the loading bars start at 0. "No plan yet" is the first page a new person sees. Cause: the library gives the margin only to `.hd-table-wrap > .hd-empty`, and `MaterialsView` and `App` put `Empty` and `Loading` in without it. `Failed` in `App` is the same part in the same place: read, not seen. List. Stage: own look at the pictures.
6. **The card of a balance has the wrong line as its sum, and one figure out of line.** Picture 27: "Balance" is thin, "Still missing for the orders of this month alone" is bold under the line, as if it were the total. Its figure ends 10 to the right of the others. Cause: the library makes the last line the total, and `MaterialPanel` adds a line after the balance. While it is open or under the mouse, the negative balance is green (`.hd-open:hover`), and green means enough here. List. Stage: own look at the pictures.
7. **"What changes" is hard to read across, and leaves the comparing to the reader.** Pictures 3, 14, 29: the word at 120, the figures at 1031 and 1408. No difference with its sign. The sentence under it tells it for the short ones only. Method: the system concludes; actual against plan. On a phone (30) it reads well. List. Stage: the model.
8. **The description is cut to about 17 letters, with free room beside it.** Pictures 16: at 1280 and 1440 "Insulation copper b…". 992 of the 1,193 made-up names look alike in what is left. At 1920 it is still cut, while "What to do" keeps over 100 empty. The whole name is on the mouse and in the panel. The specification, page 17, also wants code and description fixed when the table moves; only the code is. List. Stage: the plan (widths), and the check against page 17.
9. **The first password page is not of one piece with the rest.** Picture 1b: no mark, no name "Nexus", in the corner of an empty page, while the sign-in (33) is a card in the middle with both. It is the second page a new person sees. List. Stage: own look at the pictures.
10. **"The files are there. Nexus works them out." stands beside "The last files were not taken".** Picture 4b. The two messages say opposite things at the same moment. The first also covers the account button and two lines of the table. List. Stage: use.
11. **The line over the months goes away.** Picture 17: after moving down, "Balance at the end of the month" is gone and the heads say only Dec, Jan, Feb. With the panel open at 1440 it is cut: "Balance at the en" (6, 7, 27). Cause: the library does not keep that line in place. List. Stage: the library.
12. **Small things in the bar.** The same count is "1193" on the tab and "1,193" at the foot, pictures 16. "All" counts a total, not work. Period has four choices and is a dropdown. List. Stage: the library, the model.
13. **Lines that say nothing.** "6 rows" under six months, "4 rows" under four groups, "1 to 1 of 1 row" in the panel, pictures 3, 4, 6, 14. "Data from 23 Dec" and "Files taken from Odoo 23 Dec 2026" in one block, 3b. Method: take off what would not be missed. List. Stage: simplify.
14. **"Use this plan" does not look like a button.** Pictures 15 and 29: plain bold words, as the bold date in the same row. It changes the plan for everyone. It does ask first (28). "Show the password" (33) is the same. List. Stage: own look at the pictures.
15. **Two colours have no written meaning.** `look.ts` names red, amber, violet and green. Blue ("Bring forward", "On its way") and grey ("Review hold") are nowhere. Method: what a colour means is written beside the style. List. Stage: the design sheet.
16. **The phone's menu.** Picture 31b: the mark ends at 45 and the first entry starts at 48. "Ctrl K" is shown on a phone. List. Stage: own look at the pictures.
17. **The refusal is squeezed on a phone.** Pictures 12 and 13: the button stands beside the words, which keep about 150 of 390. The library's own page says the action goes under the words. List. Stage: own look at the pictures.
18. **The filter of "Short from" says "1 Dec 2026" where the cell says "Dec".** Picture 26, in its readable part. One thing, two names, and it reads like a day. The builder knows it (`docs/hadi.md`). List. Stage: the library.
19. **The control for Excel is not the one of the specification.** Page 18: green, and at the same place on every page. Here it is outlined, called "Export", and moves with the panel. It may be a choice, but it is not written as one in `design.md` or `compare.md`. List. Stage: the check against the specification.
20. **Words run together in the pictures.** "Thefiles", "differsfrom", "Savethe" (14, 1b). It is in most pictures. It may be the drawing of letters on the machine that took them. To look at once on the owner's computer. List, not proven. Stage: a look on a real screen.

## Questions for the owner

1. The menu says Materials, then Data. The plan's table, "in the order of the day, as you chose", has Data first. Which one?
2. On Data the upload stands between the plan in use and what was found in it. The files change twice a week; whether to trust them is asked each day. Should what was found come before the upload?
3. In the dark the ground of "Bring forward" is a very dark blue. Does "no navy" mean this too?
4. At 1280 four of the six months are in sight. How wide is his screen?

## Not seen

- **Picture 26 is damaged.** The file itself has broken data (two readers say so): from line 144 down it is shifted, blue-grey and grey at the foot. It is the file and not the page: 22, 23 and 25 show the same page whole. So the column filter was not seen whole, and its colours say nothing. It should be taken again before it is sent to anyone.
- **Picture 1 is not the sign-in.** It was taken while the page still loaded. The sign-in in the light, and with an error, was not seen.
- Data at 1280 and 1920. Materials on a tablet, 641 to 1023, and lying phones.
- 3, 9 and 12 months, and a balance of seven digits in a column of 84.
- The tabs "Waits for a delivery" and "To check", and the panel of a material to check or with a fault.
- The menu made wide; the list "Views"; the calendar; an open dropdown in the dark; larger and smaller.
- The files being worked out; a page that failed, was not found or lost the server. Their words are in the page tests, their look is not.
- Old data as a warning: its words came out in a page test ("10 days old", marked warning), its look was not seen.
- What rita sees: the words came out in a page test, no picture.
- What was found and the other plans on a phone, and the search on a phone.
- Touch: the code gives 44 high under a finger. Read, not seen: the pictures were taken as with a mouse, where buttons are 32.
- Print, also from the dark. Moving, and the page while it moves.
- The pictures he was sent in December are not in my inputs, so nothing was compared with them.

## For the others

- Use: "Change my password" opens with the focus on the closing cross, not on the first box (24). That dialog has its button at the left and no Cancel; "Use the plan" has both at the right (28).
- Use: the specification, pages 17 and 18, asks for a button that copies the code or the PO. None in the pictures or in the code of the pages.
- Use: on the first password page there is no way out but the password.
- Code: page 17 asks for On Hand and QC Hold as columns. The list has "Usable", the two stand in its card.
- Code: `docs/tests.md` says the browser test covers 1440 and a phone; it also takes 1280 and 1920 for Materials.
