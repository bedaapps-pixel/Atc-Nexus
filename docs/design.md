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

Upload, preview, publish; what was found in the files, and before publishing what was found in the new ones beside it; the other plans. Before publishing the day of the new files stands large, with its weekday and “9 days before today”, beside the day of the plan in use, and the button says it too: “Publish the plan of Wed 16 Dec 2026”. An earlier day than the one in use is refused, with the way out; a preview whose day became the earlier one says so and has no button to publish. After going back to an earlier plan the page says when the plan that was left has another classification. A count stands at Data in the menu while an upload waits. Dropping an upload and using an earlier plan ask first.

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

# Piece 2: Today, Orders, Buying and suppliers

Drawn on 24 December 2026 before any code, with made-up rows (237 orders, 28 materials, 9 suppliers) worked out by the real calculation. The pictures are in `docs/shots/plan-2/`; they show no name or figure of the plant.

## The work and the decisions

The planner uploads twice a week and looks every morning. The three things done most: see what can start and why it did not, call suppliers for dates, hand over what is to be bought.

| When | Decision | Questions | Page |
|---|---|---|---|
| Morning | Where do I begin? | Which answer lets the most orders start? What can start today? | Today |
| Then | Which order do I start, and what do I do for the others? | What holds it? Does one thing hold it? Is it still needed? | Orders |
| On the phone, by mail | Whom do I call, and what do I ask? | Which deliveries, which day do I need? Is it still coming? | Buying: Call suppliers |
| Once or twice a week | What do I hand over to be bought, how much, by when? | Is there held stock that would do? | Buying: Buy, Ask quality |

## The figures

| Figure | Counts | Bad when, and then | Behind it |
|---|---|---|---|
| Start | Ready orders whose Start has come; of them those more than 30 days ago | Any: start it, or say why not | Orders, Ready, start has come |
| Call suppliers | Suppliers with a late delivery, or one to bring forward; of the deliveries, how many orders wait for | Any: copy the message | Buying, Call suppliers |
| Buy | Materials that neither stock nor an open delivery covers | Any: copy the request | Buying, Buy |
| Check the data | Orders with a fault in the files | Any: put it right in Odoo, upload again | Orders, To check |
| Can start after it | Orders that this one answer frees (R024), those due within 30 days apart | High: call here first | Orders held by it, “One thing holds it” |
| Wait for it | Orders that need this answer, alone or with others | | Orders held by it |

## How the rows are divided

At least three ways were tried on the drawn rows for each page.

| Page | Tried | Taken, and why |
|---|---|---|
| Today | A figure for each area, as the old Overview; by who has to act; **by what one answer frees** (not asked for) | The last: its first row is the best use of the first call. The figures per area are the four steps above it |
| Orders | One list with a state in each row; by week of the start; by what holds them; **by the step they wait for** | The last: every order of a view has the same kind of next step. What holds them became a filter and the page Buying |
| Buying | By delivery line; by material; **by whom to speak to** | The last: 22 deliveries of the drawing are 8 calls |

## The story of each page

| | Today | Orders | Buying |
|---|---|---|---|
| Where we stand | “55 orders can start now, and 153 wait for an answer”, four steps | The numbers on the views | The numbers on the views |
| What needs a look | The step to begin with is marked | Start has passed, more than 30 days, late | “Still coming?” over 60 days; hold before buying |
| The work | Answers, the one that frees the most first | Orders, the earliest start first; under To check the correction that clears the most first | Suppliers, who frees the most first; materials, what has to arrive first |
| Why | Opens the list behind it | The panel: what holds it, parts orders, its shares | The panel: deliveries, the orders that wait and what else holds them |
| What to do | The button names the answer that is wanted | “Buy 4”, “Ask for a new date”, “Say why” | Copy the message or the request |
| The order of the rows | First who frees the most orders due within 30 days of the day of the files, then later ones, then who holds the most, then the earliest start | Ready: start passed within 30 days, then older, then to come. Others: earliest start | As Today; what has to arrive first |
| Costs most to miss | An order that could start and did not | The same | A supplier many orders hang on |
| Not here | Materials nobody waits for: Materials. Figures without a next step: reports, piece 3 | The hour of a start: no meaning (C17). End date, produced quantity: Odoo | Prices: outside planning. Deliveries in time: folded under the supplier |

Two proposals nobody asked for: “can start after it” with “one thing holds it”, and the mark “message copied on”, so that nobody is called twice.

## Where each thing stands

- A panel stands beside the table and covers nothing; on a phone it stands before the list.
- The filters stand in the bar of the table. There are two lines above the first row, on every page the same: views, then what narrows the rows and the buttons of the table.
- The button in a row names what is to be done and opens the panel there.
- Columns of a view that would be empty or the same in every row are not there (“On its way” is seen only under All).

## Pictures

| Page and view | Picture |
|---|---|
| Today | `docs/shots/plan-2/01-today.png`, phone `docs/shots/plan-2/10-phone-today.png` |
| Today, Readiness | `docs/shots/plan-2/13-today-readiness.png`, phone `docs/shots/plan-2/14-phone-readiness.png` |
| Orders, Ready | `docs/shots/plan-2/02-orders-ready.png` |
| Orders, To buy | `docs/shots/plan-2/03-orders-to-buy.png` |
| Orders, Date unconfirmed, with the panel and what if material changed hands | `docs/shots/plan-2/04-order-panel.png`, dark `docs/shots/plan-2/09-dark-orders.png`, phone `docs/shots/plan-2/11-phone-order.png` |
| Orders, To check | `docs/shots/plan-2/05-to-check.png` |
| Materials, with what T072 adds | No drawing: lines in the panel that is there |
| Orders, Arrives late and All | The same table as To buy; two more columns: can start on, days late |
| Buying, Call suppliers, with the panel | `docs/shots/plan-2/06-call-suppliers.png`, phone `docs/shots/plan-2/12-phone-suppliers.png` |
| Buying, Buy, with the panel | `docs/shots/plan-2/07-buy.png` |
| Buying, Ask quality | `docs/shots/plan-2/08-ask-quality.png` |

Measured on the drawings: rows in sight at 1280×720: 9 on Today, 12 on Orders. No page moves sideways at any width; with a panel open at 1440 the table inside does, by 28 to 174 pixels.

Export stands at the right end of the top bar; on a phone under the filters, over the whole width. The pictures leave out what the tasks add: the view On its way and No material under All, transfer and row, open and needed quantity in the panel of a supplier (T055, T062), the causes of a fault (T061). “Wait for it” counts an order and the order it makes a part for; Materials counts only the one whose component it is. The figure says so when the mouse rests on it.

## The presses of the three common tasks

| Task | Old Nexus | Drawn |
|---|---|---|
| From opening to the first supplier's message on the clipboard | not measured | 3: the row's button, Copy, or from Buying 2 |
| Say why ten ready orders did not start | not possible | 12: Start, ten ticks or one for all, the reason |
| Hand over the first material to buy | not measured | 3: Buy, the material, Copy |

## Piece 3

| Page | Question | Picture |
|---|---|---|
| Materials by week, by half month from a later month | In which week is it missing? | `docs/shots/plan-3/01-weeks.png`, `02-half-months.png`, phone `10-phone-weeks.png` |
| Data, Written twice? | Is this one need, and what changes if I take it off? | `03-written-twice.png` |
| Reports | What do I send, and to whom? | `04-report-to-buy.png`, `05-report-late.png`, `06-report-readiness.png`, phone `09-phone-report.png` |
| Settings, Materials left out | What should Nexus not warn me about? | `07-left-out.png` |
| Settings, How Nexus counts | How was this figure made? | `08-rules.png` |

Settings stands in the menu below the pages of the day. “Written twice?” is a view of Data because it is a question about the files. Balance by week is a choice on Materials and no page of its own: the same rows, cut finer.

What it costs in presses: a kept report to Excel 2 (view, Export); leaving a material out 3 from its panel (Leave out, why, save); taking off 3 after the proof is written (pair, proof, approve).

## The words of piece 2

| Word | Means |
|---|---|
| Ready | All its material is in usable stock, also that of the parts made for it. It says nothing about machines, people or a part that is not finished |
| To buy | Something it needs is covered by neither stock nor an open delivery |
| Date unconfirmed | Overdue Incoming — Delivery Date Unconfirmed, as C24 has it. It counts on a late delivery, and the supplier has given no new date |
| Arrives late | Everything is on its way, some of it can be used only after the start |
| On its way | Everything is in stock or arrives in time |
| To check | Something in the files is missing or does not agree |
| No material | It asks for no raw material and no consumable |
| Held by | The material, supplier or fault it waits for |
| One thing holds it | One answer, and it can start |
