# Release Notes

## Hadi 0.5.2
- The look follows the newest Hadi: rounder corners, softer shadows, a blurred ground behind dialogs, and a menu on the ground of the page with the open page raised. Movement is short, and there is none when the computer asks for less.
- **Every count on the Overview explains itself**: rest the mouse on the sign beside it, or press it, to read what it counts, the rule and the source. The counts above the tables of Material Plan, MO Readiness and Shortage Analysis have the same words as a hint.
- While a screen loads, quiet lines stand where the rows will be.
- Corrected: for a period that starts after the snapshot month, the Overview said that overdue deliveries are outside the period, while it did count the ones that orders of the period depend on. It now shows the next step, and says so only when there are none.
- No change to figures, order of rows, addresses or files.

## The order of the screens
- **Overview** starts with four steps: late delivery, purchase required, expedite delivery and one blocking material. The first one with something to do is marked. One line then says how many orders are ready and what holds the others. Each number stands once, and no number or link was removed.
- **Menu**: ten entries instead of seventeen, the day's work first and data and administration below a line. The other pages stand under the entry they belong to: Overlap Review under MO Readiness, Team Tasks under My Tasks, Saved Reports under Reports, Data Quality, Global Exclusions and Snapshot History under Data Center, Activity Log under Users & Permissions. Addresses, favorites and `Ctrl+K` are unchanged.
- **Filters** of MO Readiness, Shortage Analysis and Reports fold behind one button when they do not fit in one row, as on Material Plan, so more rows are in view.
- Data Quality: select Critical or Warnings to see only those.
- Phone: Columns, Filters and Excel are signs, so the tables start higher.
- No change to figures, the order of rows or files.

## The Hadi look
- Colours, type, buttons, fields, menus, dialogs, tables and states now come from Hadi, the design library shared by the company's applications (`hadi-ui` 0.3.1, kept in `frontend/vendor`). The brand green stays.
- Light and dark have the same source. Paper is always light, also when printing from the dark theme.
- The typeface is Archivo instead of Inter.
- On touch screens buttons and choices are at least 44 px high. Controls inside table rows are 32 px, so rows keep their height.
- No change to screens, order, figures or files.

## Age of the data, and clearer dialogs
- When the snapshot is more than 3 days old, its age in the menu shows in the warning colour. People who may import see an Import link beside it.
- Buttons in dialogs name their result, for example "Publish to everyone". In dialogs that change something for others the focus starts on Cancel.

## Data issue orders by cause, and which supplier to call first
- Overview and MO Readiness split the "Data issue" orders by cause: delivery date not confirmed, incoming quantity that does not match, no component lines, incomplete record. Each cause has its own next step. Before, the Overview said to correct the data in Odoo, also when the only thing missing was a date from the supplier.
- The status and its count are unchanged. The causes add up to it.
- The MO Readiness report has two more columns at the end, Data Issue Cause and Data Issue Next Step, and can be filtered and grouped by cause.
- Procurement Follow-up: **Most waiting orders first** ranks the receipts and the suppliers by the orders that count on them. "Overdue suppliers" on the Overview has the same order.
- Critical materials on the Overview: select a quantity to buy or a late quantity to see how it was calculated.
- No calculation change.

## Material Plan: what is short, when, and what to do
- The table opens with the first short month, the most short balance, the action and one balance per month. Short materials come first.
- Each balance is short, not confirmed or a plain number. "Not confirmed" means that it is enough only if overdue supply without a delivery date arrives.
- Totals of a material open their sum, and the last line of the sum is the number you selected.
- Counts above the table filter it: Short, Not confirmed, Due this week, QC hold and Unknown. They follow the period and the other filters.
- The condition "Uncovered in the period" (earlier "Uncovered quantity") now follows the selected months, also in saved reports that use it. While it is on, the matching quantity has a column.
- **Material Explorer is now part of Material Plan**: "Stock only", its search and both of its workbooks are there. Old links and favorites keep working, and the menu has one entry less.
- The other quantities are in the Columns menu. Earlier column choices for this table are not carried over.
- The Material Plan report has four more columns at the end: First Short Month, Most Short, Recommended Action and Uncovered in Period.
- No calculation change.

## Profile photos and error monitoring
- **Profile photo**: add, change or remove your own in Settings. It shows in the menu, the list of users and the tasks. Super Admins can change any photo. Pictures are made small and square, and hidden details such as the place they were taken are removed.
- **Errors** (Settings → System → View errors, Super Admins): every unexpected failure of the server, the background work and the browsers, once each, with a count, the technical trace and Open or Resolved. Super Admins get a notification for a new error or one that came back. Nothing leaves the server.
- A screen that fails says so and leaves the menu usable.
- Screens load when they are first opened, so the first page has about a quarter less to load. Files and data are sent compressed, at about a third of their size, and "Loading Nexus" shows until the first screen is ready. After an update of the site, an open page renews itself when needed.
- **Faster on a distant or slow connection**: the page asks for the account, the data and the screen at the same time instead of one after the other, the other screens are read in the background, and libraries stay in the browser after an update of the site. Shortage Analysis and Material Plan keep the balances they have calculated.
- No calculation change.

## Redesign — 22 December 2026
- New look in the company's colours, light or dark throughout, with the Inter typeface.
- Menu grouped by kind of work; collapsed, it keeps the names under the icons.
- No top bar: every screen starts at the top edge, with three more table rows in view. Search, notifications, the account and the date of the data are in the menu.
- Search opens in the middle of the screen with Ctrl+K, also while the keyboard is set to Arabic.
- Tables line up with the filters above them, numbers with their headings, and the readiness chart has a legend.
- Overlap Review puts the shared materials first, with the orders beside them.
- Empty screens say what will appear there and how to start.
- Overview: six key figures, an Action center with the next step for each open issue, critical materials, readiness by month, overdue suppliers, local and import exposure. Every number opens its list.
- Details open beside the table on a wide screen, so you can go through a list without losing your place. The open row stays marked.
- Material Plan: every total opens the rows it is made of. Allocated stock and conditional incoming are shown from the start.
- Material Explorer: jump to Summary, Projection, Demand, Incoming or Allocation. Allocation shows which orders take each supply and how much.
- MO Readiness: the blocking materials stand next to the status. The order details list them first, with the reason.
- Shortage Analysis and Procurement Follow-up: purchase orders, orders and suppliers open from the line.
- Data Center: the import is shown in seven steps, and always says whether it is published and which snapshot everyone sees.
- Closing a form returns the focus to where it was opened, so the keyboard keeps its place.
- Phones: filters fold into one button, tables keep their first column, and touch targets are larger.
- Settings: Compact or Comfortable table rows.
- No calculation, database or API change.

## Overlap approval and transfer comparison
- **Overlap Review**: MO and PCON orders of the same sale line and product, with the materials they share. With the new permission "Approve demand overlap" someone names the order that keeps the need, the shared quantity and the proof; all numbers are recalculated as a new revision. Approvals can be removed again, are in the Activity Log and the Report Notes of every Excel file, and are offered for confirmation when newer data arrives (C7).
- **Compare a transfer** in the details of an order that lacks stock: what would change for both orders, and for others, if an earlier order gave it some. Advice only, and it can be handed over as a task (C35, scenario A43).
- Quantities in reasons read the same after a recalculation, without trailing zeros.
- Lists stay fast right after new data or a recalculation, and one answer never mixes numbers from before and after it.

## 1.0.0 — 22 December 2026
First complete version: Data Center, planning engine, planning screens, procurement follow-up, team tasks, thirteen Excel reports, Overview, search, notifications, accounts and activity log, encrypted backups.

New in the final review:
- The application is called Nexus.
- Data Quality lists orders whose Bill of Material names another material or none (C44).
- Settings shows the profile, the version, the state of the services and the last backup, and explains more planning rules.
- An approved overlap can no longer count more than the quantity of the line that supports it (C7).

Corrected in the final review (rule version `2026.12.2`; the numbers of the 16 December export are the same before and after):
- A parent order is no longer Ready when its linked child order has no component rows.
- An excluded material no longer blocks an order through a faulty quantity, and tiny Excel rounding noise is no longer a shortage.
- Text quantities with an unclear comma, such as "12,5", and text dates in month/day order are refused instead of misread.
- The same workbooks can be uploaded again with a corrected Snapshot Date.
- A preview calculated with an older classification can no longer replace a newer one.
- Discarding and publishing the same preview at once can no longer damage the active data.
- Two administrators can no longer remove each other at the same moment.
- Wrong passwords from one address no longer lock the person out everywhere; the change-password screen is limited and logged too.
- A readiness update lost after an exclusion change is caught up within half an hour.
- Backups finish even when files change meanwhile, a failed restore stops at once, and an update no longer leaves the web service pointing at the old address.

## Known limitations
- Data arrives only through Odoo exports; there is no live connection and nothing is written to Odoo.
- Error monitoring needs the application's own database. When the server, a container or the database is down, look at the container logs; a check from outside is described in `DEPLOYMENT.md`, section 8.
- Reports were opened in LibreOffice and openpyxl. Microsoft Excel itself has not been tried.
- Changing an exclusion on plant-size data re-assesses every order in the background, which takes several seconds.
