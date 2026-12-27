# The pages

| Page | The decision it serves | What it opens on |
|---|---|---|
| Materials, from piece 2 on Material Explorer | What runs short, when, and what do I do? | What runs short, the first month first |
| Data | Do I trust the figures, or upload new files first? | The plan in use and its day |

The pages of piece 2 stand below. All are made of Hadi's parts (`hadi-ui`, vendored). What stands between the parts is `frontend/src/app.css`, and the look (colours, corners, type) is `frontend/src/look.ts`.

## The width of a page

What a page holds reaches from its one edge to the other, on every page: the owner's rule of 25 December 2026. No block has a width of its own, and nothing stands at one side with empty room beside it.

- One list or table: it takes the whole width by itself.
- Several short blocks: `.nx-pairs` puts as many side by side as have 620px, and those of the last row share it. The order of reading stays, from the start of a row to its end.
- A form on a page (`.nx-form-page`): two boxes in a row. In a panel or a question it keeps one.
- Two cards side by side end at the same height, and the shorter one is filled with more of its own rows, not with nothing.
- Below 1,100px each of these is one column again.

`e2e/fills.spec.ts` opens every page at 1440, 1920 and 2560 and fails when something ends before the far edge. A new page is added to its list.

## The width of a panel, the columns, and the next row

- The edge between a list and its side panel is pulled (`Panel.tsx`): by the mouse, by the arrow keys, by a finger that rests on it. Two presses bring back the usual width, 416. The panel gets no narrower than 300 and leaves the list 480; under 900 the panel stands in place of the list and has no edge. Each page keeps its own width, on the account. The assistant is pulled in the same way: 400 at first, 320 at least, and 648 stay for the menu and the page.
- Every table hides its columns, puts them in another order and has them pulled, under “Columns”; the first column stays. Procurement draws its table itself, so it has the same from `Columns.tsx`, its first column too, and a kept view of it holds the columns too. A thin line between two heads says where a column is pulled.
- Over the title of a panel stand previous and next, and the place in the list (`steps.ts`). They follow the list as it stands there, with its order and its filters, and bring the open row into sight. The focus stays on the button; at an end that button is off. Words that are not saved are asked about first.
- Rows are ticked in the lists of MO Readiness, Material Explorer, Shortage Analysis and Procurement (`Ticks.tsx`). Over them then stand what they add up to, “Export these” and “One task for these”, and in the first three “Follow”, which puts the star on all of them. Each unit has a sum of its own, under the name of the column it adds; an action wears its colour. What nobody knows is counted beside the sum and never a zero in it. In Procurement the tick of a heading takes all of its rows, and each action is added by itself. What a filter of the page hides is in no sum and in no file; what a filter in a head hides stays in both, and the bar says how many are not in sight. A new plan takes the ticks of Procurement away, since a row of another file is another delivery. The form of the task is held by the frame (`TeamFrame`), so what a person was writing stays when the list is read anew. While the files of a material have to be put right, what is to be bought of it is “not known” and never “None”. Paper has no ticks. Once the task is given, nothing is ticked any more. On a phone there are no ticks.
- A name takes two lines before it is cut, and then the whole of it is in its title; in Procurement, whose rows are as high as what stands in them, it is whole. A day never breaks. On a phone the button of the ring stands in the bar on top, so that it lies over no figure.
- A long list draws only the rows in sight. The library guesses the height of the others at 34, where ours have 49 and more, and `rows.ts` gives it those that were seen. Near its end nothing holds the place but the hand (`data-last`, `edge.ts`): without that it trembled there and did not come to rest.
- After `:has(...)` a rule names what it styles, and inside it what it looks for: `> *` or `> :nth-child(7)` there makes the browser style the whole table again for each row that comes (`css.test.ts`). The columns of a list stand in `useMemo`, and the count beside a choice of a filter is a function that is asked when the list opens.

## Material Explorer

The Materials page of piece 1, as page 17 has it since T072: see also “Piece 2”.

- Four views by what a material needs: runs short, waits for a delivery, to check, all. A material can stand in more than one. The fifth, not requested, is what nobody asks for, and in none of them.
- What to do is a filter and stands in the panel, under the names of page 14.
- Code and description stand still. For each month demand, incoming and balance, red below zero; under the first demand, in amber, what of it is older. A press on one opens what makes it. In the list a figure of four digits or more goes without its decimals; the panel has the exact one, whole up to −9,999,999.99 on a screen of 360 and more. A shortage is never hidden by rounding: “> −0.01”.
- The panel and Material Plan have one chart (`BalanceChart.tsx`): demand and incoming as bars, what is late and has no date apart in amber, and the balance as a line over them, red below zero. They are the figures of the table beside it and no others. Its title says at the end of which month the balance is first below zero. A press on a month opens what makes its balance. Where a balance is not known there is no chart.
- Charts are drawn by `Plot.tsx`, on the card and in the colours of Hadi: its own chart has no line over bars, writes a figure in another way than the tables, and gives fifty weeks five points each. Each period is as wide as a finger; where there are more than fit, they move in their frame and the axis stays. On paper all periods stand side by side over the width of the sheet. `Plot.tsx` goes when the Chart of Hadi has all this: they have taken it on (25 December 2026), for the second version from now, with no date.
- The wheel over a chart with dates goes into the time (A142, `nearer.tsx`, `sight.ts`): from the months into four of them by half month, two by week and one by day, always round the month under the pointer, and “Week by week” of Overview from its weeks into one month by day. A step is no enlarged picture: the server works the figures out in the finer cut, the last one of a month ends where the month does, and until they are there those of the step before stay. Two fingers do the same on a phone, + and − on the keyboard, and the buttons under the drawing for everyone; there stands also where one is, with each step before it one press away. A page that is being scrolled is never caught: the wheel is heard only after the pointer moved on the drawing, and with no further step the page goes on. A press on a day opens what makes its balance, and its link leads there again.
- A list that is wider than its room is moved freely and stays where the hand leaves it. Where more lies behind the far edge, or under the columns that stay, a fade of one width stands (`edge.ts`): “223” there would read as a balance and is 223,087. Until 25 December 2026 a cut column was covered while the list rested, and the list was pulled to the start of a column: the edge seemed to shrink and grow, and the owner asked for it to stand still. The tick or the arrow before a row stays with its name (A173), and what a row unfolds stands in sight beside them.
- Each list fills the window by “Full screen” at the end of its bar, on a phone at the end of the line of Filters, and comes back by “Normal size” or Escape (`full.tsx`). Escape first closes what is open: a menu, a question, a panel, and empties the search. The menu, the views and the corner are not drawn meanwhile; Export is. Filters, order, place, ticks and the panel stay. Another page stands in its frame again. Tables of a few lines inside a page have no such button.
- Under a finger the edge of a heading does not change the width of a column, so that a swipe that begins there moves the list.
- A click opens the panel beside the table: what to do with its steps, the balances, the orders in their turn, the deliveries. Back closes it. The address holds everything that was chosen, so it can be sent to someone.
- Widths and hidden columns stay with the person, on every computer. What rows are looked at, and in which order, is kept with the page (below, “found as it was left”).

## Data

Upload, preview, publish; what was found in the files, and before publishing what was found in the new ones beside it; the other plans. Before publishing the day of the new files stands large, with its weekday and “9 days before today”, beside the day of the plan in use, and the button says it too: “Publish the plan of Wed 16 Dec 2026”. An earlier day than the one in use is refused, with the way out; a preview whose day became the earlier one says so and has no button to publish. After going back to an earlier plan the page says when the plan that was left has another classification. A count stands at Data in the menu while an upload waits. Dropping an upload and using an earlier plan ask first.

## Before the menu

Signing in and the first password stand over a line that builds a transformer: on a desk the way in takes the far side and the picture the rest, on a phone the picture stands above. It is one page, light or dark as the rest. The picture comes by itself after the form can be used; without it the mark stands there. Where the computer asks for less movement it is a still. The owner saw the film and the pictures and said yes on 25 December 2026.

## The words

States, actions and faults are in `frontend/src/words.ts`. The sentences of the pages still stand in the pages (left over: see `hadi.md`).

| Word | Means |
|---|---|
| Runs short | A month ends below zero |
| Waits for a delivery | Enough in all, but not without a delivery that is late: it comes after an order starts, or is overdue without a new date |
| To check | The files do not agree, or something in them could not be read |
| If it comes | This month is not below zero only because a late delivery without a new date is counted |
| Affected orders | Orders that this material holds up, in the months in sight |
| Usable | On hand less the quality hold, never below zero |

## Not shown before it was built

The method asks for a drawing of the page before the code. Here the owner had chosen the shape in December and saw no drawing of this piece first. See `build-log.md`.

He chose the look on 23 December from three, on a preview with his own figures: Hadi’s, a light menu, and green for what can be pressed. The others were a dark green menu, and all white with straight corners.

# Piece 2: Overview, MO Readiness, Procurement and the materials

Drawn twice on 24 December 2026, before any code, with made-up rows (239 orders, 35 materials, 9 suppliers) worked out by the real calculation. No picture shows a name or a figure of the plant. The first drawings had a step in place of the state, and three tabs under Buying. At 19:56 the owner said to follow the book in everything. The drawings below do; those in `docs/shots/plan-2/` are kept because the paper of the checks names them, and they no longer show what is built.

The menu: Overview, Material Explorer, Material Plan, MO Readiness, Shortage Analysis, Procurement, Reports (piece 3), Data. The app opens on Overview. A page that is not released is not in the menu.

Each entry has a sign of its own (`Models.tsx`): the transformer, a reel of copper wire, months that go down until a delivery comes, the core with its coils, crates with one missing, a crate on the hook, the rating plate, a job card, the four files, the tap changer. They are drawn from the same boxes and drums in one light, stand still, and their colours say no state. The open page is a tab that runs into the page. Data and Settings stand at the foot. At a desk the menu is always narrow and nothing makes it wide (the owner, 25 December 2026): each entry is one word on one line (`SHORT`), as high as the next, and its title is the whole name. On a phone it opens as a drawer with the whole names. The menu holds eleven entries at 1280×720 without being moved.

## The work and the decisions

The planner uploads twice a week and looks every morning. The three things done most: see what can start and why it did not, ask suppliers for dates, hand over what is to be bought.

| When | Decision | Questions | Page |
|---|---|---|---|
| Morning | Where do I begin? | How many orders can start? Which materials and which suppliers hold the most? | Overview |
| Then | Which order do I start, and what do I do for the others? | What holds it? From which day can it start? Is it still needed? | MO Readiness |
| On the phone, by mail | What do I ask this supplier? | Which deliveries, how much of each, for which day? Is it still coming? | Procurement, By Supplier |
| Once or twice a week | What do I hand over to be bought, how much, by when? | Is there held stock that would do? Do the two totals agree? | Procurement, By Material |
| When a material is spoken of | How does it stand? | In which month does it run short? What came, what comes? | Material Explorer, Material Plan |
| Once a week | What needs something at all? | Which quantity by which action, and how many orders does it touch? | Shortage Analysis |

## The figures

| Figure | Counts | Bad when, and then | Behind it |
|---|---|---|---|
| Ready Now | Orders of the period in that state, and in the plans that are kept (R069) | A start that has passed: start it, or say why not | MO Readiness, Ready Now |
| Uncovered Shortage | Orders in that state. A known shortage of an order under Data Issue is not in it, and the panel of that order shows it | Any: buy | MO Readiness, Uncovered Shortage |
| Expedite, Late delivery, QC review, Purchase required | Code and unit, once for each action. The rows behind can be more: one for each delivery line | Any: the action named | Procurement, By Material, that action |
| Wait for a date | Orders under Data Issue that count on a late delivery without a new date (C24) | Any: ask the supplier | MO Readiness, Data Issue, “Delivery date unconfirmed” |
| Affected orders | Orders with this component of their own that miss some of it, get some too late or count on a late delivery of it; each once. Who waits only through a part is counted at the supplier and in the panel of the order (R023) | Many: first (R035) | Shortage Analysis, Material Plan |
| Late lines | Receipt lines of a supplier whose day has passed | Many: first (R036) | Procurement, By Supplier |

## How the rows are divided

As the book has it: states on MO Readiness (p12), supplier or material in Procurement (p18), code and unit elsewhere (p17, p18). Inside that:

| Page | The first row | One row is |
|---|---|---|
| Overview, critical materials | The one that affects the most orders, then the earliest need (R035) | A code in one unit |
| Overview, overdue suppliers | The one with the most late lines, then the oldest (R036) | A supplier |
| MO Readiness | The earliest start, then the number (R004), in every view | An order |
| Procurement, By Supplier | As the overdue suppliers; under each the late lines first. “Unassigned” (to buy) and “No supplier” (quality, totals) stand at the end | One action on one delivery line, one quantity to buy, or one hold |
| Procurement, By Material | The material that affects the most orders | The same rows |
| Material Explorer | The first month that runs short, then the most orders | A code in one unit |
| Shortage Analysis | As the critical materials | A code in one unit |

## The two views of Overview, and the chart of an order

- The page begins with the six figures of page 17 on the ground itself, Ready Now first and largest, with the plans that are kept as a small line. Under them one of two views; under that the critical materials, the overdue suppliers and the product groups. Boxes beside each other end at the same height.
- **Who frees them**: a flow from the Start over the state to the answer. A ribbon is as thick as it has orders and wears the colour of the state. A name in hand leaves only its own orders in colour. What the ticked answers free turns green, the colour of Ready Now, because that is what it would become. Seven names stand alone; the other single answers stand together, or the column could not be read.
- **Week by week**: four lanes on one ground, so that one line shows a week in all of them. The room between due and able is what lacks material. The line is moved by mouse, by finger and by the arrows; the week it stands on is open beside it.
- What is pressed opens its orders in the box beside the drawing, not on another page: whoever looks for the reason keeps the picture in sight.
- Every drawing stands as a table too, by the button in its corner. A phone has the bars of page 12 in place of the flow, and the weeks move in their own frame.
- The colours are those of the states everywhere in Nexus. No colour stands for a name.
- Late lines have a bar beside their number, against those of the first supplier. On a phone the number stands alone.
- In the panel of an order each material has one bar over its figures: in stock green, late amber, dated blue, missing red (grey where the material is excluded). Where a figure is not known there is no bar.

## The card over what the pointer rests on

- One layer for the whole application (`frontend/src/tells/Tells.tsx`). It listens at the document and finds what lies under the pointer from the inside out: something with a hint of its own is left alone; then what a page has marked by `telling()`, a name, a state, a tab, a legend, a figure in a table, the head of its column. A new table with the `List` of `parts.tsx` has cards by itself; a page gives `tells` only where it knows more than the head of the column.
- **What the page says goes first**: what it marked, then a sign in the cell, then the name the row is about, then what the column means there (`means` of the list, or the hint on its head), and last what a head of these words means in general. A card says “in time” or “enough” only where that is known.
- **It works no figure out by a rule.** What it shows is the row the page already has, or the answer the page would ask for. Only one line is asked for by name (`/api/materials?key=`, `/api/buying/call?key=`), and that is the line of the list. Where a sum stands in it (“10 + 4 − 6 = 8”), its parts and its result are all from the answer.
- From above: what it is, the figure, one picture, what belongs to it, and at the foot from which file of Odoo it comes. The colours are those of the states; no colour stands without its word. A name that means the same on every page stands once, in `frontend/src/words/tells.ts`.
- It opens a moment after the pointer rests and at once from one thing to the next. It never lies over what it explains, is no stop on the way of Tab, lets a press through to what lies under it, and goes when the page is moved, when something is pressed, and by Escape, which then closes nothing else.
- The pointer cannot move onto the card: a card that could be entered would take the press meant for the row under it. WCAG 1.4.13 would like it otherwise. Whoever needs the card to stay opens it by the keyboard.
- By keyboard “?” (also “؟”) opens it at what has the focus, and it follows the arrows. By finger a tap on something that has no press of its own; the touch that closes it presses nothing.
- “Explain what I point at” in the menu of the account switches it off.
- Not here: inside the drawing of a chart over time, which has its own line and its own words (`Plot.tsx`).

## The map of an order, and two side by side

- The map reads from who gives to the order: supplier, material, part, order. A piece has the colour of its state at its edge; what holds the order is tinted, and what is to be done first shines. Nothing is said by colour alone: the same words stand in the piece, in the box beside it and in the table.
- What is in stock stands together in one piece as soon as there are more than seven materials, and opens on a press. A line that comes in time moves; one that is stuck stands still. Nobody who asks for less movement sees any.
- `frontend/src/order-map.ts` says what is drawn and where, and knows no React: no piece lies over another, and a line goes past what it does not join. It judges nothing. The pieces grow with the letters of the person.
- A room narrower than 868 shows the same as a tree from the order down: that is a phone, and also a computer with the assistant open.
- Side by side puts the name of a fact in the middle and a figure on each side. A bar is drawn only of two figures in one unit and on one side of zero, and only where one is better is one marked. A fact that neither has is left out.
- Neither page has an entry in the menu: one comes from the three panels, and from two ticked orders. Without anything in the address they choose for themselves, so they are never empty. They have no Excel file: the lists have those figures.

## Rows over dates: the timeline and the map

- MO Readiness and Material Explorer have a second way to show the same rows: List or Timeline, List or Map. The view, the filters, the search and the order of the rows stay; the choice stands in the address and in kept views.
- `frontend/src/DateRows.tsx` holds both: names at the left, dates on top, only the rows in sight are drawn, one stop for Tab and the arrows from there. `dates.ts` says what stands where, and knows no React. On paper every row is there, and the dates stand on every sheet.
- **Timeline.** A diamond is the Start, a dot a delivery: blue in time, amber too late, with a number where several share a place. A strip that nobody can end fades out. What has no day stands in a column of its own at the far edge, by what has to be done.
- **Map.** Every period is as wide as the others. Red is what the first page counts too (R070): the material runs short, and its balance is below zero at the end of the period. The three reds are how much of what was asked for until then is missing: that is a depth of colour and no figure of Nexus. The map opens by week.
- The wheel over the dates goes into the time as in the charts; over the rows it moves them.

## Earlier plans, and the large screen

- **Earlier plans** is the second view of Shortage Analysis: the search, the category and the period go along. Above the list stands one bar for each plan with its slider under it: what was short before is pale, what is new is full, what was solved hangs below the line. The bars, the slider, the arrows and “Play” all choose the plan, and the list, its tabs and the file are those of the chosen one. Two plans of one day are told apart by the hour they were published.
- A panel shows one material over all the plans: what was missing, and out of what that came.
- **The large screen** (`/screen`, a button on Overview) has nothing around it: no menu, no search. Six pages of Overview and of the earlier plans, one question on each, seven rows at most, and the rest is counted. It is dark at first, for a television in a hall.
- It is drawn at 1920 by 1080 and made larger or smaller as a whole, so it looks the same on every wall. The sizes that somebody has for the pages do not touch it, and what is set up on it stays in that browser and not with the account.
- Nobody stands beside it: the buttons go when no hand is at them, a fault is tried again every half minute, and the old figures stay in sight meanwhile. Days that the files are old are said in amber.

## My dashboard

- A row is always full. A card takes what the cards beside it leave, and the last row takes what the window leaves, so no hole can be made by arranging.
- Outside of arranging a card has no frame of tools: its menu alone. While arranging, edges are dashed, and the lines that can be pulled are seen.
- Before the first card stand the ready ones, each drawn with the figures of today, so that one chooses by what one sees.
- A figure has the colour of its meaning as a small square before its name, never as the colour of the number.
- A slicer that a card does not know is named beside its title. A filtered look on an unfiltered figure is the worst fault that a dashboard can have.
- On a phone, and beside Ask AI, the cards stand under each other in their order, and arrows take the place of pulling.

## The story of each page

| | Overview | MO Readiness | Procurement |
|---|---|---|---|
| Where we stand | Six cards, the chart of the states, and beside it the same orders by the month they start in | The numbers on the views | The numbers on the actions |
| What needs a look | Overdue suppliers, how many materials are below zero at the end of each month, critical materials | A start that has passed; more than 30 days: “Still needed?” | Days overdue; more than 60 days: “still coming?” |
| The work | Opens the rows behind a card, a bar, a name | Orders, the earliest start first | Suppliers with the most late lines first |
| Why | One press further | The panel: what holds it first, then all materials, the parts orders | The panel: the lines, the orders that wait, transfer and row |
| What to do | The action beside each critical material | “Buy”, “Ask for a new date”, “Say why” | Copy the message or the request |
| Not here | A list by what an answer frees | The hour of a start (C17). End date, produced quantity: Odoo | Prices: outside planning |

| | Material Explorer | Material Plan | Shortage Analysis |
|---|---|---|---|
| Where we stand | The numbers on the views | On hand, hold, usable, affected orders | How many materials need something |
| What needs a look | Red balances; amber: demand from before the month | The gap of a month, a late delivery | What affects the most orders |
| The work | Look a material up | Read one material to the end | Compare the actions of one material |
| Why | A press on a figure opens what makes it | The deliveries, and who gets what in turn | The code opens its Material Plan |
| Not here | What to do in words: the filter and the panel have it | Buttons to act: Procurement | Quantities of one product group: they are always the plant's, and the page says so |

## Where each thing stands

- A panel stands beside the table and covers nothing. On a phone it takes the place of the list, with the way back on top.
- The filters stand in the bar of the table. There are two lines above the first row, on every page the same: views, then what narrows the rows and the buttons of the table.
- The top line ends in the corner: Ask AI, for whoever it is open to, and the bell. `App.tsx` draws the corner once, over the page, and the bar of a page only leaves its room free (`strip.css`), so it stands at one place on every page, 20 from the end and 8 from the top, and nothing moves from page to page. On a phone both are in the small bar.
- Before the corner stands which files the page shows (on Data in the part “The plan in use”): the sign of Data, their day in bold with its age and amber when they are old (P011), and under it the plan with what is excluded or taken off. It is two lines on every page and never more. Where there is no room the views move in their own strip, with a shade at its edge and the one that is on in sight. The line is 48 high.
- Export stands in the foot of each list, right after the number of rows, because these are what it writes. A page without a list (Overview, one material in Material Plan) has it at the end of its first line. Where nothing fits it stays, and says that there is nothing to write.
- Whatever is chosen from a list is chosen in `Chooser` (`frontend/src/Chooser.tsx`), never in the list of the device. A filter that is on is green, with a button that takes it off; from nine choices on it has a search box; beside a choice stands how many rows it leaves, with all else that is chosen above the table; on a phone it is a sheet from below. The button is as wide as its widest choice, up to its limit, so nothing beside it moves.
- A filter takes several choices (`several` of `Chooser`): a row fits when it is any of them, and fits each other filter too. Each tick counts at once and the list stays open; the count beside a choice is what that one alone would leave. What is one of its kind stays one choice: a period, a month to begin at, a grouping, a field of a form. An address, a kept view and a request hold all of them in one text (`frontend/src/several.ts`, `several` in `backend/planning/web.py`), so one choice is written as before and old links and views still open.
- A page is found as it was left: from the menu, the search and the ring's “Go to” it has its filters, search, period, order, open panel and place in the list again (`useStay` in `frontend/src/hooks.ts`). It lasts as long as the tab and the sign-in, over a reload too: a filter of last week would hide rows from somebody who has forgotten it, and what is to last is kept as a view. A link with choices of its own opens the page as it says; one that only shows one order or material does not take away what was chosen before. The page's own entry in the menu begins it anew.
- “Clear 2” beside the filters says how many of them hide rows, the search and what is ticked in the heads of the columns too, and takes them off with one press (`Clear` in `parts.tsx`). The view and the period stay. On a phone it stands beside Filters. A new page with filters gives its `Bar` and `Top` the same `clear`.
- The filters take two lines at most from 1280 on, with everything chosen too. Views and Columns stay side by side. `e2e/places.spec.ts` holds all of this over every page.
- A list that filters by product group or SEC item without changing its quantities says so in a line over the table.
- Columns keep the width that their longest figure needs. At 1440 Procurement, MO Readiness and Shortage Analysis show every column, and Material Explorer two fixed columns and three whole months, up to −9,999,999. What is further right comes by moving the list; no figure is cut in the middle.

## The tour of the first sign-in

Five steps on the real pages, in the order of a morning: the first page, the states of the orders, the suppliers and what to do, the day of the files, the search and the help. The page goes dark but for the place that is spoken of, and a card stands beside it, never on it while there is room. It is a window: nothing under it is pressed by mistake, and Escape leaves it. It begins by itself once, on Overview, when there is a plan to show, and afterwards stands in the menu of the account. A step is two sentences at most and calls things by the names they have on the page. A new page gets no step of its own: five is the most that somebody reads before beginning.

## The story of a page

An open book on every page tells what the page is about, as a tale and not as a list of its buttons. It has four parts, always the same: the question the page answers, what happens on it now, what that means, and what there is to decide. Each part is one sentence with a figure, a line under it and one small drawing, and beside the first three the place on the page is lit that holds the figure. The last part is at most six decisions, each a button to the place where it is taken; when there is nothing to decide it says so. Ten pages are ten chapters: Data, Overview, MO Readiness, Shortage Analysis, Material Explorer, Material Plan, Procurement, Tasks, Following, Reports. The last button opens the next one, which tells its own. It opens only when somebody asks for it.

The figures come from the same answers as the page, never from a calculation of the story, and are of the whole plant: on a filtered page the card says so. A new page gets a line in `CHAPTERS` (`src/story-of.ts`), a file in `src/stories` and its words in `src/words/stories.ts`.

## Text and spacing

Each person chooses in the menu of the account: letters of 13, 15 or 17 px in a table, and rows close together or with room. Everything begins as it always was: 13 px, close. The columns widen by the same share as the letters (`useWider`, `--nx-wider`), so what fits at first fits in every size and the list becomes wider instead of cutting a figure. A width that somebody pulled is kept as it would be at 13 px. A new width in `app.css` that holds text is multiplied by `var(--nx-wider, 1)`. The letters on paper stay 13 px.

## Pictures

| Page and view | Picture |
|---|---|
| Overview, as it was before T129 | `docs/shots/plan-2-book/01-overview.png`, phone `docs/shots/plan-2-book/11-phone-overview.png` |
| MO Readiness | `docs/shots/plan-2-book/02-mo-readiness.png`, phone `docs/shots/plan-2-book/12-phone-mo-readiness.png` |
| MO Readiness, with the panel | `docs/shots/plan-2-book/03-mo-readiness-panel.png`, dark `docs/shots/plan-2-book/10-dark-mo-readiness-panel.png`, phone `docs/shots/plan-2-book/13-phone-mo-readiness-panel.png` |
| Procurement, By Supplier | `docs/shots/plan-2-book/04-procurement-supplier.png`, with the panel `docs/shots/plan-2-book/05-procurement-supplier-panel.png`, phone `docs/shots/plan-2-book/14-phone-procurement.png` |
| Procurement, By Material | `docs/shots/plan-2-book/06-procurement-material.png` |
| Material Explorer | `docs/shots/plan-2-book/07-material-explorer.png` |
| Material Plan, one material | `docs/shots/plan-2-book/08-material-plan.png` |
| Shortage Analysis, with a product group chosen | `docs/shots/plan-2-book/09-shortage-analysis.png` |

Measured on the drawings: whole rows in sight at 1440×900: 15 on MO Readiness, 12 in Procurement, 13 in Material Explorer, 9 in Shortage Analysis; at 1280×720: 9, 8, 9 and 7. No page moves sideways at 1440, 1280, 1024 or 390.

Measured on the pages on 25 December 2026, in letters as wide as those of Windows, on a plan of the plant's size with codes and units longer than usual, the menu open: Material Explorer shows 10 whole rows at 1280×720, 14 at 1440×900 and 15 at 1890×930 (before: 5, 9 and 10); asked are 7 and 13. A row is 48 high: the description over its unit and the day it is needed, with the code beside them. The height came from the line over the page (48 for 55 or 89), the filters (44 for 52), the foot (38 for 78: what it says stands beside its buttons) and from rows in which the copy button of a long code no longer takes a line of its own; letters and what a finger presses are as they were. Two things pay for it: the code is 22 wider, and a unit that is long is cut in the row and whole in its title. The day says its year only before the plan. A code on three lines makes a row of 68, and a list of nothing but those shows 11 at 1890×930.

The pictures leave out: what if material changed hands (T065; it stands in the panel as in `docs/shots/plan-2/04-order-panel.png`), the range of one's own (T080), Reports (piece 3).

## The presses of the common tasks

| Task | Old Nexus | Drawn |
|---|---|---|
| From opening to the first supplier's message on the clipboard | not measured | 2: the supplier on Overview, Copy |
| Say why ten ready orders did not start | not possible | 13: Ready Now, ten ticks, the button, the reason |
| Hand over what is to be bought | not measured | 3: Procurement, Purchase required, Copy the request |

## Piece 3

| Page | Question | Picture |
|---|---|---|
| Material Explorer by week, by half month from a later month | In which week is it missing? | `docs/shots/plan-3/01-weeks.png`, `02-half-months.png`, phone `10-phone-weeks.png` |
| Data, Written twice? | Is this one need, and what changes if I take it off? | `03-written-twice.png` |
| Reports | What do I send, and to whom? | `04-report-to-buy.png`, `05-report-late.png`, `06-report-readiness.png`, phone `09-phone-report.png` |
| Settings, Materials left out | What should Nexus not warn me about? | `07-left-out.png` |
| Settings, How Nexus counts | How was this figure made? | `08-rules.png` |

Settings stands in the menu below the pages of the day. “Written twice?” is a view of Data because it is a question about the files. Balance by week is a choice on Material Explorer and no page of its own: the same rows, cut finer.

What it costs in presses: a kept report to Excel 2 (view, Export); leaving a material out 3 from its panel (Leave out, why, save); taking off 3 after the proof is written (pair, proof, approve).

## The eight reports and the team

Drawn on 24 December 2026 with the parts of the application itself, on made-up data; proposed, not yet seen by the owner.

| Page | Question | Picture |
|---|---|---|
| Reports | Which list answers my question, and for whom is it? | `docs/shots/plan-4/01-reports.png` |
| Reports, one opened | Is this what I want to send? | `02-report-shortages.png`, `03-report-requirements.png`, dark `15-dark-report.png`, phone `12-phone-report.png` |
| Tasks | What waits for me, and for how long? | `04-tasks.png`, phone `13-phone-tasks.png` |
| Tasks, one opened | Whose turn is it, and what happened? | `05-task.png`, dark `16-dark-task.png` |
| The bell; Tasks, Notices | What concerns me since I last looked? | `06-bell.png`, `07-notices.png` |
| A panel of an order, a material, a supplier | Does somebody have this already? | `14-order-tasks.png` |
| Settings, Accounts | Who is in, and what may they do? | `08-accounts.png`, `09-account.png`, phone `17-phone-account.png` |
| Settings, Who may do what | What does a role mean? | `10-rights.png` |
| Settings, Activity | Who did that, and when? | `11-activity.png` |
| Settings, Errors; Guide; My account | What failed? How is it done? What is known about me? | in the clickable drawing |

Where they stand: the menu gets Reports and Tasks between Procurement and Data. The bell stands in the corner of the top line (the owner’s wish of 25 December), on a phone in the small bar. It opens one list: my open tasks, four at most and the late ones first, and under them the notices. Notices are a view of Tasks, because nearly all of them speak of one. Accounts, rights, activity and errors are views of Settings and are seen by a Super Admin alone. Guide and My account open from the menu of the account.

What it costs in presses: a kept report to Excel 3 from the menu; a task from an open order 4 and one line of words; handing over 3; closing an account 3, with who takes the tasks.

The drawing leaves out: choosing the month end in QC hold impact (R052), the photo itself, and the views Materials left out and How Nexus counts, which were drawn with piece 3.

## A report that was changed

Drawn and agreed on 26 December 2026 (T152). From top to bottom: the strip, the figures and charts, what the colours and the choice of rows are, the bar, the table.

- **The strip** has the green of what Ask AI did, says that only this person sees it so, and holds Undo and “Original”. On the list of all reports the same strip says what came off, with “Removed” at its end.
- **Colours** are those of the application: danger, warning, success, as a wash over the row or the cell. What each means is written over the table, and the word of the colour stands in the row for whoever hears the page.
- **A bar** lies before its number, never under it. The column takes its room from the widest column of words, so the table stays as wide as the page.
- **On a phone and in a low window** the page itself is moved, and the table keeps most of a screen.
- **One that was built** (T153) has the same strip, “Your report”, and stands first in the list with a green mark; one that was changed has a blue one, one that is for everyone a grey one. “New report” stands at the beginning of the bar over the list.
- **For everyone** the strip has the sign of several people in place of the sparkle, and says who set it up and when. The button has an edge, since it does more than the quiet ones beside it, and asks once more in words what everybody will see.

## Marks, stars and notes

One slim column, Marks, beside what names the row on MO Readiness, Material Explorer, Material Plan and Shortage Analysis: an arrow, or a plus for what is new, the star, and a sign for notes. Each has its own place in it, so that the eye finds it down the list, and no other column and no height of a row changed. The star of a row that is not followed shows when the mouse or the keyboard is on the row. On a phone the card of an order says the same in words, the lists of materials have the signs small under the code, and the star is pressed in the panel, where a finger has room. Only on Following it is pressed in the row, since what is gone from the plan has little of a panel.

- An arrow is green and points up, or red and points down: the direction says it without the colour. Most rows have none. Another day alone is said in the panel, or half of all rows would have a mark.
- The foot of the list says how many got better, worse or are new among all that fit the filters over it, whichever view is open. A press on one goes to All with those alone, and as many, and takes the ticks in the heads of the columns off. On a phone the rows need that line, and the filter has the same counts.
- Following is a page of the menu, after Tasks: what each stands at now, what it was, and the last note. A star that is taken off leaves its row there until the page is opened again, so that a slip is put right with one more press; of what is gone from the plan that is not so.
- In a panel the star stands under the name, “Was …, now …” above the figures, and the notes after them.
- Without a plan before this one there is no arrow and no line at the foot. While the one before is still worked out, the foot says so, and nothing can be filtered by it.

## The words of piece 2

| Word | Means |
|---|---|
| Data Issue | Something in the files is missing or does not agree, or a material is covered only with a late delivery that has no confirmed date |
| Overdue Incoming — Delivery Date Unconfirmed | It counts on a late delivery, and the supplier has given no new date (C24). The button of the filter says “Delivery date unconfirmed” |
| Uncovered Shortage | Something it needs is covered by neither stock nor an open delivery |
| Late Material | Everything has a date, some of it can be used only after the start |
| Covered by Incoming | What is not in stock arrives in time |
| Ready Now | All its material is in usable stock, also that of the parts made for it. It says nothing about machines, people or a part that is not finished |
| No material lines | It asks for no raw material and no consumable; the reason stands beside it |
| Purchase required | Stock and open deliveries do not cover it |
| Expedite delivery | A delivery has a day, and an order needs it earlier |
| Late delivery | Its day has passed and there is no new one |
| QC hold review | Held stock might cover what is missing |
| Verify Supply | The deliveries and the stock report do not agree: no advice to buy or to expedite until they do |
| Held by | The material, supplier or fault it waits for |
| Not requested | In stock, and no open order asks for it |
| Plant-wide quantities | The filter chose the rows; each quantity is that of all orders |
