# The pages

| Page | The decision it serves | What it opens on |
|---|---|---|
| Materials | What runs short, when, and what do I do? | What runs short, the first month first |
| Data | Do I trust the figures, or upload new files first? | The plan in use and its day |

Both are made of Hadi's parts (`hadi-ui`, vendored). What stands between the parts is `frontend/src/app.css`, and the look (colours, corners, type) is `frontend/src/look.ts`.

## Materials

- Four views by what a material needs: runs short, waits for a delivery, to check, all. A material can stand in more than one.
- One action in full, and “+1” for what else there is. The one that was filtered for comes first.
- One balance for each month, red below zero. In the list a figure of four digits or more goes without its decimals; the panel has the exact one, whole up to −9,999,999.99 on a screen of 360 and more. A shortage is never hidden by rounding: “> −0.01”.
- A list that is wider than its room comes to rest at the start of a column, and a column that the far edge would cut is covered until there is room for it (`whole.ts`): “223” there would read as a balance and is 223,087.
- A click opens the panel beside the table: what to do with its steps, the balances, the orders in their turn, the deliveries. Back closes it. The address holds everything that was chosen, so it can be sent to someone.
- Widths and hidden columns stay. A filter or a sorting of a column ends with the page.

## Data

Upload, preview, publish; what was found in the files, and before publishing what was found in the new ones beside it; the other plans. A count stands at Data in the menu while an upload waits. Dropping an upload and using an earlier plan ask first.

## The words

States, actions and faults are in `frontend/src/words.ts`. The sentences of the pages still stand in the pages (left over: see `hadi.md`).

| Word | Means |
|---|---|
| Runs short | A month ends below zero |
| Waits for a delivery | Enough in all, but not without a delivery that is late: it comes after an order starts, or is overdue without a new date |
| To check | The files do not agree, or something in them could not be read |
| If it comes | This month is not below zero only because a late delivery without a new date is counted |
| Waiting | Orders that this material holds up, in the months in sight |
| Usable | On hand less the quality hold, never below zero |

## Not shown before it was built

The method asks for a drawing of the page before the code. Here the owner had chosen the shape in December and saw no drawing of this piece first. See `build-log.md`.

He chose the look on 23 December from three, on a preview with his own figures: Hadi’s, a light menu, and green for what can be pressed. The others were a dark green menu, and all white with straight corners.
