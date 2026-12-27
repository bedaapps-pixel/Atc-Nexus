# How it works

## The rules

The numbers in brackets are of the specification of 17 December 2026: C and A its rules and scenarios, p its pages. Each rule stands in one place, nearly all of them in `backend/engine`; where another part does it, the rule says so. A reader who did not write this page held it against the code on 23 December. “State” begins with `agreed`, `assumed` or `replaced`, and `hadi-gate` reads it: a rule that was agreed and changes waits for the owner. The three without a number come from the longer document (`MASTER_PROMPT`).

| No. | Rule | Example | State |
|---|---|---|---|
| R001 | Only orders Confirmed, In Progress or To Close ask (C10) | Six orders of 5, one in each state: 15 | agreed, 17 December 2026 |
| R002 | Usable now = on hand less quality hold, once for each material and unit, never below zero (C36, C29). A hold without a unit or a quantity makes it unknown | 100 with 40 held: 60. −2 on hand: 0 | agreed, 17 December 2026 |
| R003 | What Odoo reserved and “Free To Use” count for nothing (C15, C16) | 10 on hand, 2 “Free To Use”: 10 can be used | agreed, 17 December 2026 |
| R004 | Stock and then deliveries go to the orders by start day, then by order number, never by the hour (C35). Overdue deliveries are given out before those with a day to come | Stock 100 for 60, 30 and 60 on one day: 60, 30, 10 | agreed, 17 December 2026 |
| R005 | A delivery counts when it is Ready, from a vendor, with a code, a quantity, a day, and the unit of the stock file (C27). One that does not count is still shown at its material, with the reason | Draft 10, Ready 5, Ready without a code 20: 5 | agreed, 17 December 2026 |
| R006 | It is usable the day after its day; from the 25th on, on the first of the next month (C19) | 21 December: 22 December. 25 December: 1 January | agreed, 17 December 2026 |
| R007 | A delivery is overdue when its day is before the day of the files. Without a new date it covers a need, but promises no day (C45) | 12 needed, 12 overdue: 0 to buy, and the order is a data issue | agreed, 17 December 2026 |
| R008 | Deliveries and the stock report's “Incoming” may differ by 0.001 (C43). More deliveries: whoever hangs on one is to check. Fewer: whoever is short, late or waits for an overdue one. While they differ, nothing is said about buying or bringing forward | Deliveries 10, stock report 9.9995: the same. 9.998: differs | agreed, 19 December 2026 |
| R009 | One state for a line: data issue, short, late, covered, ready; the order takes the most severe (p12) | An order with one line in stock and one not covered: short | agreed, 17 December 2026 |
| R010 | The balance of a month = the one before + deliveries usable in it − what its orders need. The first month also holds what is older | Pages 15 and 16 | agreed, 17 December 2026 |
| R011 | Four measures of what is missing (p11), side by side in the panel of a material, the last two also in the Excel file: at the Start of the order, at the end of the month for its own orders, the balance carried on, and what no delivery covers. The first is a dash for an order that started before the day of the files | Stock 2 left of 10, 7 needed, 5 usable two days later: 5, 0, 0, 0 | agreed, 17 December 2026 |
| R012 | The day to ask a supplier for is the last one that is usable by the Start, never before today (p14) | Start 5 December: 4 December. Read on the 5th: “as soon as possible” | agreed, 17 December 2026 |
| R013 | Every overdue delivery of a material that open orders ask for is asked about, also when they have enough without it (p14). Not while the material has a fault: then its data comes first | Stock 10 for 10 needed, 4 overdue: enough, and still “Confirm delivery” | agreed, 17 December 2026 |
| R014 | What cannot be known is a dash, in Excel “unknown”, never 0 (A40): the balance of a material none of whose lines can be read, the shares of a line whose material has a fault (`planning/store.py`) | One order line without a quantity: need —, balance —, and not 0 and 5 | agreed, 17 December 2026 |
| R015 | Nothing is rounded before it is shown (C46): `quantity.ts` on the page, `excel.py` in the file | 1.024 + 1.024 is shown as 2.05 | agreed, 17 December 2026 |
| R016 | Only materials of the categories Raw Material and Consumables are planned (`engine/rules.py`) | A line of another category does not ask | agreed, longer document, section 11 |
| R017 | Nothing is given out of a material that is not in the stock file, has no quantity or no unit there, is asked for in another unit (nothing is converted), or has an order whose number cannot be read or two orders with the same day and number: it is a data issue, for all its orders | Stock 50 and two orders of 5 with one number and one day: both get nothing, both say why | agreed, longer document, sections 11, 14 and 17 |
| R018 | An order that waits for the parts of another order takes the state of that one, when it is more severe | A panel whose frame has a short material: the panel is short | agreed, longer document, section 18 |
| R019 | The states of a material: runs short; or, if it does not, waits for an overdue delivery; or waits for a delivery with a day; or enough. “To check” stands beside the first ones when figures do not agree, and alone when nothing is known. “Review hold” names what the held stock would cover (p14) | Short of 30 with 40 held: a hold of 30 to review | agreed, 17 December 2026 |
| R020 | Who has to answer next is worked out inside (to check, to buy, date unconfirmed, arrives late, on its way, ready, no material: the first that is true) and is shown nowhere as a state; the states are those of page 12, in its order (C39, C45) | One material not covered and one that hangs wholly on an overdue delivery: the page says Data Issue, and names the shortage beside it (A46) | agreed, 24 December 2026, as the book has it |
| R021 | An order whose parts order has no components or no start is a data issue too (C11, p13) | A panel whose frame order is empty: to check, and not ready | as the book has it; told to the owner with the plan |
| R022 | An order is late when its last material can be used only after its own Start, also when it is a material of its parts order (p12: the latest day of all included components) | Start 5 December, the frame starts on the 10th and its last material can be used on the 9th: 4 days late, and the two starts do not fit. Nothing is to be brought forward: for the frame it is in time. If the frame is late for its own Start and the panel is not, the panel arrives late with 0 days (R018). An order whose Start has passed and that stock covers today is ready, not late | as the book has it; told to the owner with the plan |
| R023 | An order is held by its own components and by those of the orders that make its parts; it counts under the supplier of each (p13) | The steel of the frame is late: the panel waits for the supplier of the steel | agreed, 23 December 2026 (question 4) |
| R024 | One answer frees an order when nothing else holds it: one supplier or one material to buy | Two late deliveries of one supplier: one call. Of two suppliers: no single call. After a fault is put right nobody knows yet what the order waits for, so a fault is never said to free one. Deliveries that can be used on one day are given out by their row in the file: which supplier an order hangs on can follow from that, never its step | agreed, 24 December 2026, with the plan of piece 2 |
| R025 | Letting go is a view (C35: advice, both sides shown, nothing changed): the order and its parts orders stand last in the queue for the stock they hold, everything else by R004, and the orders that become ready are named | 10 held by a blocked order, a later one needs 10: it could start | agreed, 24 December 2026, with the plan of piece 2 |
| R026 | A move is a view: a quantity from the stock share of one order to another, both and all others worked out again (C35, A43). Nothing is stored and Odoo is not told | Copper 100 moves to the later order: that one is ready, the first lacks 100 copper and still 50 steel | agreed, 24 December 2026, with the plan of piece 2 |
| R027 | Every late delivery is asked about and counted. Those that orders wait for stand first, and the page says how many they are (p14, p18). Also while the material has a fault; the last sentence of R013 speaks of the page Materials. Late is only what is still open: a line of 0 whose day has passed is not asked about, not counted and in no message, and stays in sight at its material; a quantity that nobody knows is not 0 | 9 late, 6 of them waited for: 9 to ask about, the 6 first | agreed, 24 December 2026: as the book has it |
| R028 | An order whose Start is more than 30 days before the day of the files is asked about: still needed? Its share of the material stays as it is | Files of 20 December, Start 19 November: asked. 20 November: not | agreed, 24 December 2026, with the plan of piece 2 |
| R029 | A delivery more than 60 days late is asked about: is it still coming? The calculation counts it as before | 61 days: asked. 60: not | agreed, 23 December 2026 (question 6) |
| R030 | The day something has to arrive that is still to be bought is found as in R012 | Start 5 January: 4 January. Start 1 January: 31 December, usable on the 1st. Start 28 December: 24 December, since what comes from the 25th on is usable on 1 January | agreed, 24 December 2026, with the plan of piece 2 |
| R031 | A supplier from Saudi Arabia is local, from another named country import, else not known; blanks at the ends and capitals do not matter (p14) | “ saudi arabia ”: local. “-”: not known | agreed, 17 December 2026 |
| R032 | A reason stays with the number of its order over later uploads. Whoever may publish writes it; the other sees who wrote what and when (p21, p22) | “Waits for a machine”, written on Monday, stands there after Thursday's upload | agreed, 24 December 2026, with the plan of piece 2 |
| R033 | While the figures of a material differ, an order that R008 touches, or that is late or not covered with this material, is to check, and neither the order nor Buying nor Today says buy or bring forward. A late delivery is still asked about. What nothing covers stays in sight (C43, A46, p14). An order that is late only by R022, because its parts order starts later, counts as late here too: no day is promised to it on such figures | Delivery 10, stock report 8; A needs 10, B 5: both to check, and not “buy 5”. Delivery 10 in time, report 12: on its way | agreed, 24 December 2026, with the plan of piece 2 |
| R034 | A quantity or a unit that is missing in one of the files stops the upload (p8). A missing Start holds its own order only (C1), and a row without a code is left out whole (C27, C28, I04) | A component line without a quantity: refused, with file, row, material and order | agreed, 24 December 2026, as the book has it |
| R035 | Critical materials stand by the number of orders they affect, each order once, most first; among equals the earliest need first, then the code (p17) | A affects 9 orders, B 12, C 9 with an earlier need than A: B, C, A | agreed, 24 December 2026, as the book has it |
| R036 | Late suppliers stand by the number of their late receipt lines, most first; among equals the oldest line first, then the name (p17) | 5 lines, the oldest 10 days; 3 lines, the oldest 90 days: the one with 5 first | agreed, 24 December 2026, as the book has it |

In R033 “to check” says who has to act next, inside (R020), and not what state the order has: one with a line that nothing covers stays Uncovered Shortage, and only the advice to buy and to expedite is withheld (p14).

### The rules of piece 3

| No. | Rule | Example | State |
|---|---|---|---|
| R040 | Half months are 1 to 15 and 16 to the end; weeks 1 to 7, 8 to 14, 15 to 21, 22 to the end. The need stands on its Start, a delivery on the day it can be used. A late delivery stands in no half month or week: it is added once after the last one of the month of the files (C20, C24, p11). The charts cut a month into its days in the same way, so its last day ends at the balance of the month (A146) | Usable 51, needed 51 in December, 18 late: 0 at the end of the last week, 18 after “no date yet” | agreed, 17 December 2026 |
| R041 | A range that begins later carries in the balance before it, also below 0. Nothing is given out again (p11, p20) | December ends at −5,880.41: January begins with it | agreed, 17 December 2026 |
| R042 | An excluded material raises no alert, holds no order and asks for no purchase, and it is on no page, report, chart, Excel file or search, nor in any count of materials, as if it were not there. Only the list in Settings, the activity and the refusal of a file for a fault of its own name it. Its need, stock, deliveries, shares and balances are worked out and kept as before (C42), so that all of it is there when it is brought back | Only the excluded bolt is short: Ready Now, “1 material excluded” without its name, 24 materials where there were 25, and a search for the bolt finds nothing | agreed, 25 December 2026 |
| R043 | An order says how many of its materials are excluded, and never which. One whose materials all are is “No material lines” (p12) | 2 of 2 excluded | agreed, 25 December 2026 |
| R044 | The list holds full codes that somebody ticked, one list for all. Every order that will stand in another state is named before the press, whenever it starts, and the press counts for that plan alone, as it was judged then. A new code is never added by itself (C41) | FB-1700 comes with the next files: it counts, and the page says it begins like two that are left out | agreed, 17 December 2026 |
| R045 | An open MO and an open PCON with the same sales line and the same product may be one need. Both count in full until it is proven (C7, p13) | 10 and 10: 20 (A13) | agreed, 24 December 2026, as the book has it |
| R046 | A deduction names its upload, the row that keeps, the row that is reduced, a quantity above 0 and the proof. Same code and unit; no row with itself, no chain, no two for the same rows; together no more than either row has. It is taken off before stock is given out, and belongs to that upload alone (p13, p23). An order whose needs are all taken off is “No material lines”, with the reason “written twice with” and the other order | 10 and 6, 4 proven: 12 (A14) | agreed, 24 December 2026, as the book has it; approved by whoever may publish, the owner alone today |
| R047 | A kept view holds columns, order, filters, groups and periods, never rows or a plan. It is personal (p19) | “For the Sunday call”, made on Monday, shows Thursday's plan | agreed, 17 December 2026 |
| R048 | A report has no figure of its own: each is read where its page reads it (C5) | To buy 46 PC on Buying and in the report | agreed, 17 December 2026 |
| R049 | The fixed rules can be read and not changed (p21, p22) | The 25th comes from the calculation | agreed, 17 December 2026 |

Piece 3 begins with three of the eight reports of page 19. On 24 December 2026, 18:52 in Riyadh, the owner took back that it ends there: the others come after piece 3 (T104). Until then what they hold stands on the pages Material Explorer, Material Plan, Shortage Analysis, MO Readiness and Procurement, with their Excel files. Since T110 the reports are a folder, `backend/planning/reports/`: `frame.py` holds what each has to say of itself, a file for each report holds its declaration, and a further one is one more entry in `REPORTS` of `__init__.py`, with figures that a page already has (R048). One with more rows than a browser takes, Requirements, gives them out 200 at a time, and the server searches, filters, sorts and counts them; its file is written row by row, one at a time (T111). The list of all stands at `/reports`, each at `/reports/{id}` (T114). QC hold impact and Verify supply are ready-made views of Procurement meeting: they have columns of their own and are not counted among the eight (p19).

### The rules of the eight reports and the team

Planned on 24 December 2026 (T110 to T127), agreed by the owner on 25 December 2026. A right for a person by name, and a new account, need the owner's yes each time.

| No. | Rule | Example | State |
|---|---|---|---|
| R050 | Requirements has one row for each component line of an order, in its own order and once. What stock, late and dated deliveries give and what nothing covers add up to the need. Its deliveries stand in the row by name, and each by itself on a sheet of its own (p19) | Needs 40: stock 12, late 8, dated 15, uncovered 5. Two deliveries: still one row | agreed, 25 December 2026 |
| R051 | Projection has one row for a material, a unit and a month. Stock of the day of the files stands in every row and is never added up over months. What is late is added once, in the first month (C24, p19, p20) | On hand 900 in six rows is 900 and not 5,400 | agreed, 25 December 2026 |
| R052 | What a release of held stock would cover is worked out for one month end: the smaller of what is held and what is short then. Chosen by the person, else the month end that runs lowest. The held stock is counted nowhere as supply (C36, p14) | Held 7, short 34 at the end of May: covers 7, stays 27 | agreed, 25 December 2026 |
| R053 | What a person may do comes from the role (Super Admin, Engineer, Viewer) and from rights given to that person by name; a right the role can never have cannot be given (p21) | A Viewer can be given Excel files, never publishing | agreed, 25 December 2026 |
| R054 | The server looks at the rights each time something is asked for. A right taken away ends with the next press; a new password, a closed account or a lowered role ends the sessions (p21) | Closed at 10:00, the page left open says at the next press that one has to sign in | agreed, 25 December 2026 |
| R055 | The last open Super Admin can be neither closed nor lowered (p21) | Two close each other in the same second: one stays | agreed, 25 December 2026 |
| R056 | An account is closed and never deleted. Its open tasks go to somebody else in the same step (p21, p22) | Three open tasks: the account closes when it is said who takes them | agreed, 25 December 2026 |
| R057 | No release makes an account or gives a right. Whoever has an account keeps what it could do before, with one exception towards less: only the first open account that could publish becomes a Super Admin. Every other one becomes an Engineer who uploads and publishes, a closed one a Viewer | Today everyone may take Excel files: each account of today keeps that, by name. The second of two who publish goes on publishing, and sees no accounts and no activity | agreed, 25 December 2026 |
| R058 | Everyone may give a task, read all and write on all. The person who has a task, and whoever manages every task, may hand it over, complete it and change its words. Having a task gives no other right (p21, p22) | Whoever gave it cannot complete it while a colleague has it | agreed, 25 December 2026 |
| R059 | A task has two clocks, in days of the calendar in Riyadh: in all since it was given, and with the person who has it since they got it. Both stop on the day it is completed (p22) | Given on the 10th, handed over on the 13th, completed on the 16th: 6 and 3, and on the 17th still 6 and 3 | agreed, 25 December 2026 |
| R060 | Only handing over to another person begins the second clock again. A comment, a change of the words or saving the same person does not (p22) | A comment on the 11th: nothing begins again | agreed, 25 December 2026 |
| R061 | A task changes no figure, no delivery and no order. It belongs to no plan, stays through every upload and every going back, and is never completed by itself (p5, p22, I07) | The order is ready since today's files: the task says so and stays open | agreed, 25 December 2026 |
| R062 | Who did what, when, about what and with which result is written down, also what was refused. Nobody can change or delete a line; only a Super Admin reads them (p21) | “Refused: wrong password” is a line; the password is in none | agreed, 25 December 2026 |
| R063 | A notice goes to whom it concerns, inside Nexus only, and never about what one did oneself, but for what a new plan says of what one follows (R072). It goes after 90 days | Handed over by A from B to C: B and C are told, A is not | agreed, 25 December 2026 |
| R064 | What was written on a task cannot be changed or deleted, also not by whoever wrote it (p22, full signed history) | A mistake is put right with a second line | agreed, 25 December 2026 |
| R065 | A fault of Nexus itself is kept with its place, kind and count, without a figure of the plant, a name or anything typed | “E-1042, the file of a report could not be written, 3 times” | agreed, 25 December 2026 |
| R066 | Writing reasons, leaving materials out, taking off what is written twice, publishing and managing every task are rights of their own, as the table below has them since the owner's yes to it (R032, R042, R046) | An Engineer writes reasons, and publishes only when that was given by name | agreed, 25 December 2026 |
| R067 | Who could free an order: of a set of answers, all of them come and nothing else holds the order. An order with something to put right in the files is freed by no answer. It is R024, asked of several answers at once | 12 orders wait for A alone and 7 for B alone, 3 for both: A frees 12, A and B free 22 | agreed, 25 December 2026 |
| R068 | By the end of each week: how many orders are due (their Start is not after that day) and how many of the orders with material lines can start by then (the day MO Readiness gives). Before the week of the files one line stands for all that is older. What is there on the day of the files counts as able from the first week on, also in the one before it: what lay in stock on an older day is not known. Weeks are those of R040 | Start on 9 January, last material on 20 January: due from the week that ends on 14 January, able from the one that ends on 21 January | agreed, 25 December 2026 |
| R069 | Ready Now over the plans that are kept: each counted as many months from its own day of files on. Back from the one in use stands the plan over which it was published, and so on: one that was taken back is not among them, also after the next is published; a range that begins later has none. One that is not yet judged with the list of excluded materials of now (R042) is left out until it is | Six months: 74 orders in the plan of 1 December, 86 in that of 15 December | agreed, 25 December 2026 |
| R070 | A material is below zero at the end of a week when Material Explorer says that it runs short in these months and its balance of that week (R040) is below zero. It is new when it was not at the end of the week before | −4 at the end of 7 January and 3 at the end of 31 December: new | agreed, 25 December 2026 |
| R071 | An order or a material is held against the plan that was in use before, while that one is still kept, both judged with the list of excluded materials as it is now. Better or worse is another state: of an order in the order of page 12 (R020), with one that has no raw material beside Ready Now, since neither waits for anything; of a material from the worst: to check, runs short, waits, enough. One that no order asks for stands beside “enough”, so it got worse when an order begins to ask for it and it runs short. Another day of the same state is said in the panel and is no mark. What was not there before is new. No quantity is compared, and nothing is worked out again. The counts under a list are of all its rows that fit the filters over it, whichever view is open, and a press shows as many | Late Material before, Ready Now since the new files: got better. 40 missing before and 60 now, still Uncovered: no mark | agreed, 25 December 2026 |
| R072 | A star belongs to one person, who alone sees it. It holds the number of the order, or the code and unit, so it stays through every plan. A new plan, or going back to one, that changes the state, the start or the day it can start of what somebody follows brings them one notice for all of it, also when they published it themselves. While the plan before is not judged with the list of excluded materials as it is now, the two cannot be compared (R071) and nobody is told. 300 at most | Of 12 that are followed 3 changed: one notice with 3 names | agreed, 25 December 2026 |
| R073 | A note belongs to an order or a material, not to a plan, and everybody who may read sees it. It changes no figure and goes neither to Odoo nor to the assistant. It is written by whoever may write reasons, never changed, and taken back by whoever wrote it or a Super Admin; that it was taken back stays in the activity, without its words. 200 stand at one thing at most. What is gone from the plan keeps its notes to read | “Called the supplier” is there after five more plans | agreed, 25 December 2026 |
| R085 | The shortages of the plans that are kept (the plans and the months of R069). **Short** in a plan: Shortage Analysis had a shortage of it there. Against the plan before it a material is *new* (nothing was missing), *worse*, *the same*, *better*, or *solved* (nothing is missing any more). What is not known stays not known and is never zero; a material that no order of a plan's months asks for has nothing missing there, also when its data has a fault, so it can count as solved. **An exclusion of today counts for all of them:** a material that is excluded now is in none of these plans, whatever the list was then, and comes back in all of them with “Bring back” (R042). Until an older plan is judged with the list of now, how many of its orders were short is not said; in one that cannot be judged again it never is | 8 missing, then 6, then 0: better, then solved | agreed, 25 December 2026 |
| R090 | A slicer over a dashboard leaves rows out before anything is counted. One slicer takes every row that has one of its choices, and several slicers hold together. An order has each supplier it waits for, and the month of its Start, or none. A card whose rows know nothing of a slicer shows all of them and names it | Supplier A: the orders that wait for A, also those that wait for B too; materials below zero: all of them, “Not by supplier” | agreed, 25 December 2026 |
| R091 | A dashboard keeps what its cards ask, never a figure. It is worked out of the plan in use when somebody looks, with the rights of whoever looks. Nobody but its owner changes it, and nobody but the owner says who may look | Shown by A to B, then taken back: B is told that it is not shown any more | agreed, 25 December 2026 |
| R092 | How a report looks to a person is theirs alone and holds no figure: the assistant changes it when they ask, and every figure, chart, colour and bar is worked out of the rows of the report in the plan in use. A number in a rule is one that the person said, 0, or the day of the files. Nothing is deleted for good: Undo takes back a whole request, “Original” is the report as Nexus has it, and what is off the list comes back | “Red above 30 days”: 30 was said, and which rows are red is read from the plan of today | agreed, 26 December 2026 |
| R093 | A person can have the assistant build reports of their own. Such a report holds a question to one table of Nexus and no figure: its rows are those of that page, and what is put together is counted from them, on every plan anew. How a report looks counts for everyone by the press of a Super Admin alone; whoever has it otherwise for themselves keeps that, and it is taken back by a press | “Suppliers to call”: a row for each supplier with late deliveries, counted from the rows of Overdue incoming in the plan of today | agreed, 26 December 2026 |

**What each role may do** (R053). “If given”: to one person by name. The lines marked * are not in the table of p21 and were added because Nexus has something there that the book does not name.

| Right | Name in the code | Super Admin | Engineer | Viewer | The server refuses without it |
|---|---|---|---|---|---|
| Look at every page | `read` | yes | yes | yes | Every address with a figure |
| Take part in tasks | `tasks` | yes | yes | yes | Giving, writing, one's own handing over and completing |
| Take Excel files | `export` | yes | yes | if given | Every address that ends in `.xlsx` |
| Ask the assistant * | `assistant` | yes | if given | if given | Every address of the assistant; its settings ask for `accounts` |
| Write reasons and marks * | `reasons` | yes | yes | no | A reason of an order, the mark that a message was copied |
| Upload and publish | `publish` | yes | if given | no | Sending files, dropping them, publishing |
| Leave materials out | `leave_out` | yes | if given | no | Every change of the list |
| Take off what is written twice * | `deduct` | yes | if given | no | Deciding on a pair, taking off, undoing |
| Manage every task * | `tasks_all` | yes | if given | no | Handing over, completing or changing the task of somebody else (p22: the manager) |
| Go back to an earlier plan | `restore` | yes | no | no | Using a kept plan again |
| Accounts and settings | `accounts` | yes | no | no | Every address of accounts, and how a report looks to everyone (R093) |
| See the activity | `activity` | yes | no | no | Activity, its file, errors |
| Change how Nexus counts | `rules` | no | no | no | There is no such address (R049) |

The table in the code is `RIGHTS` in `backend/team/rights.py`; a test holds the two together. Which address asks for which right stands line by line in T117.

On the pages the table stands under Settings, Who may do what, as the server answers it, and a right is given in the panel of an account under Settings, Accounts. Both are seen only with the right `accounts`, also before the first plan; everybody has My account in the menu of the account (T119, behind the switch `team`).

A Super Admin is `User.is_superuser`, an Engineer `User.engineer`, and whoever is neither is a Viewer. A right of the column “if given” counts when a row of `Grant` says so; a row for a right that the role can never have counts for nothing.

### Where piece 2 leaves the specification

On 24 December 2026, at 19:56 in Riyadh, the owner said to follow the book in everything, and to take back what he had changed. So the four differences of the plan of that morning are gone: the step in place of the state, “to buy” before a data issue, suppliers by how many orders their answer frees, and Buying with three tabs. What each page does now:

| Page of the specification | It says | Piece 2 |
|---|---|---|
| p12, p17, C39, C45, A52 | An order that is covered only by an overdue delivery is a data issue | So it is, and so the pages show it. Inside Data Issue a count and a filter say how many wait for that, in the words of C24: “Overdue Incoming — Delivery Date Unconfirmed” |
| p12, A46 | A data issue stands before a shortage | So it does. The known shortage stays in sight in the panel of the order and in Procurement |
| p17 | Overdue suppliers by number of lines; critical materials by number of orders, then by day | The same (R035, R036). How many orders an answer would free may be read in Procurement; it puts no list in order |
| p17 | The program opens on an overview | It opens on Overview |
| p17 | A range of one's own beside one, three and six months | The same: beside them the person chooses the first and the last month, out of the twelve of the plan (T106). MO Readiness, Procurement and Material Explorer take the range from a link; Material Plan always begins with the month of the files, and says so |
| p18 | Procurement by supplier and by material, with a filter by action | The same two views, with the five actions of p14 |
| p18 | The SEC item is what an order is known by | It stands first and the number small under it wherever orders are listed, on MO Readiness and in every panel, and first in Ctrl K; an order without one says so. The list “Written twice?” keeps the two numbers in columns of their own: they are what it compares |
| p20 | Three columns for each month in the file | The same; what the book does not have, “Missing on a Day”, stands after everything else, one column for each month |
| p25 | Every result leads back to its source row | The row in the orders file stands at every need and every order, as the row in the transfers file at every delivery, on the page and in the file |
| p17, p18 | Material Plan and Shortage Analysis are pages of their own | The same (T101, T102) |

What the book does not have and does not forbid stays: reasons for a ready order (R032), the message to copy, Ctrl K, the questions after 30 and 60 days (R028, R029), letting go and a move as a view (R025, R026). Also from the morning of that day: the green Excel button in one place, the sheets “Data” and “Report Notes”, an older day refused without exception (T073), every late delivery asked about (R027). What is marked twice between MO and PCON is piece 3.

The rules R024, R033 and R048 speak of “step”, “Buying” and “Today”. Their wording is the one that was agreed; read Procurement for Buying and Overview for Today, and R024's last words as said of what is worked out inside.

Decided by the owner: the difference in both directions, six months and up to twelve (19 December); lines that miss something are marked (23 December).

Limits set while building: a quantity over 10¹² or a day outside 2000 to 2099 is refused as a slip; an upload is at most five files of 32 MB.

## The decisions

| No. | Decided | Why | Looked at too | State |
|---|---|---|---|---|
| D001 | Python 3.13 for the calculation, by itself, away from pages and database | It is tried on the worked examples alone, and every page and file reads the same result | The calculation in the database: hard to try | Agreed, 23 December, in the plan |
| D002 | Django 5.2 (long support), PostgreSQL 16 | Agreed on 19 December; the server runs it already. One upload is saved whole or not at all, and that is what a database like this is for | | Agreed |
| D003 | No Redis, no Celery. The queue is the table of uploads, and one worker takes from it | An upload is worked out in under ten seconds. Two programs less that can fail | Redis and Celery, as on 19 December | Agreed, in the plan |
| D004 | The plan in use never changes: once it is published nothing in it is changed, and `Site` points to one of them | Going back is moving the pointer. Two people never read a half of each | Changing the rows in place | Agreed: page 5 |
| D005 | Quantities are exact decimals from the file to the answer of the server: `Decimal` and `numeric(40,20)` | 0.1 + 0.2 is 0.3, and nothing is rounded before it is shown (R015). Only the last figure, worked out and ready, goes to the page or into the Excel file as a floating number | Floating numbers | Page 17 |
| D006 | React 19 with `hadi-ui` 0.21.0, served by the same program | The library of the owner's other applications. One address, one sign-in, one image | A second server for the pages | Agreed |
| D007 | The session stands in the database as a digest, eight hours; passwords as Django keeps them | A copy of the database signs nobody in | Tokens in the browser: cannot be ended from here | Page 21 |
| D008 | The files stay in the database, beside what was worked out from them | One backup holds all of it, and an old plan can be worked out again | A folder: a second thing to back up and to lose | Assumed; ten plans of about 5 MB |
| D009 | The server fetches a new version; nobody reaches into it | No key exists that opens the server | A key for the release from outside, as the plan said | Built so on 23 December; the owner is told |
| D010 | English pages | The specification is in English | Arabic beside it: later | Agreed, in the plan |
| D011 | Who has to answer next (R020) stands in a column of its own, `step`, beside the state of page 12. No page, filter, count or Excel column is made of it | The comparison with the old results stays possible, and the version before this one works with the same tables. Whom to ask can be counted without a page showing it | Taking the column out again: a change of the tables that gives nobody anything | Agreed with the plan of piece 2; shown nowhere since 24 December, 19:56 |
| D012 | What holds an order is written with the plan, as rows (`Wait`) | Three pages, the search and later the reports count the same rows, and open without working anything out | Working it out for each page: slow, and three answers | Agreed with the plan of piece 2 |
| D013 | What if material changed hands is worked out when it is asked, from the materials it touches | For every pair of orders it would be millions of answers, and few are read | Working it out at the upload | Agreed with the plan of piece 2 |
| D014 | Plans published before get their steps from the files kept with them, by the worker, after the release | Nobody uploads again, and D004 holds: no figure of theirs changes but the state that R021, R022 and R033 put right | Leaving them without steps; a step in the migration, during which nobody could work | Agreed with the plan of piece 2 |
| D015 | Reasons and marks belong to no plan | They have to outlive the next upload. They hold no figure and change none | Writing them into the plan: gone with it | Agreed with the plan of piece 2 |
| D016 | The pages go out one by one, each behind a switch until its release | Finished work is not kept waiting, and nobody sees half a page | One release at the end | The owner: as fast as possible, without faults |
| D017 | Other periods are added up when they are asked for, from the stored needs and deliveries | Twelve months by week for every material would be 52 more figures each, and few are read | Storing them with the plan | Assumed, piece 3 |
| D018 | When the list of excluded materials changes, the worker judges the kept plans again; the revision stays and `Site.exclusions` grows; each plan keeps the state it was judged with (`Batch.judged`) | No quantity changes, so nobody's preview is refused; and no page works the judgement out by itself | Judging on every request: slow, and each page could differ | Built, T083 |
| D019 | A deduction marks the plan `due`; the worker works it out again from its own files, and the revision grows in the same transaction as the figures | It changes figures, so whoever has the page or a file of before has to know | A correction laid over the result: two truths | Built, T086 |
| D020 | A deduction ends with its upload; the next one offers it to be confirmed again. So is what nobody saw when the pair was decided, since its material was excluded | The specification ties it to one upload, and the rows may have changed | Carrying it on by itself: a need could vanish unseen | Built, T086 |
| D021 | D004 gets two exceptions: a deduction, and the judgement after a change of the excluded materials. Both are done by one function from the files, the deductions and the list, with `Site` locked while it writes, and what the server keeps in memory is keyed by `Batch.written`, which grows with every writing | A published plan otherwise never changes | A new plan for each change: ten kept plans would soon be ten versions of one day | Built, T083 and T086 |
| D022 | The team is a part of the server of its own, `backend/team/`, with its own steps in the database. It reads the answers of `planning` and never writes there; `engine/` does not know it | p22: a task never alters a figure. What is not there cannot be done by mistake | Everything in `planning`: one import away from a figure | Agreed, piece 4 |
| D023 | Which role has which right is a table in the code; what a person was given is a row in the database; Super Admin stays `is_superuser`, as today | One look shows the whole table, a change of it goes through the checks, and the version before still knows who may publish | Roles that can be put together on a page: nobody could say any more what “Engineer” means | Agreed, piece 4 |
| D024 | The database itself refuses to change or delete a line of the activity and of a task's history | “Nobody can” then also holds against a fault in the program | Trusting that no program line does it | Agreed, piece 4 |
| D025 | Notices come with the question that every open page asks each minute | No new line to the server, nothing leaves the application, no new cost. A minute is soon enough between colleagues | An open line for each page; e-mail, which nobody asked for | Agreed, piece 4 |
| D026 | A photo is cut small in the browser and kept in the database, in a table of its own | No library to open pictures on the server, one backup holds everything, and a list of people does not carry pictures | Files beside the database: a second thing to back up | Agreed, piece 4 |
| D027 | Requirements comes 200 rows at a time, and its file is written row by row, one at a time | Measured: 518 MB held in memory, 31 MB row by row, but 233 MB of `/tmp`. As it was built: 102 MB, nothing in `/tmp` (T111) | All at once, as the other lists: it does not fit beside other people's work | Built within the limits of today: `compose.yaml` is unchanged |
| D028 | A task keeps the name of what it is about (number, code and unit), with what the plan said then | Rows change with every plan, names stay (p23) | A tie to the row: gone after the next plan | Agreed, piece 4 |
| D029 | The assistant is a part and a container of its own; a release neither waits for it nor fails with it | It is the only one that speaks to somebody outside and the only one with that key. What goes wrong with it is nothing against the plan | Asking the provider from the application: its key beside everybody's requests, and threads that wait for minutes | Agreed, 25 December 2026 |
| D030 | The provider never writes a figure or a name: it gets both behind symbols, and Nexus puts them in | A figure that is wrong or made up cannot be shown, and no name of the factory leaves | Checking the figures of an answer afterwards: one that fits by chance passes | Agreed, 25 December 2026 |
| D031 | What the assistant would change is a proposal, carried out by the press of the person from what the server kept | A misread sentence changes nothing | Letting it act by itself | Agreed, 25 December 2026 |
| D032 | PDF files are set by `typst`, with letters that are in the repository | It joins Arabic letters by itself, needs no browser on the server, and is one package | A browser in the image: 300 MB more; a library without Arabic | Built, 25 December 2026 |
| D033 | What changed is read from the two plans that are kept, in one place, `planning/changes.py`; stars and notes stand in `backend/team/`. The page asks for all three beside its list (`/api/marks`), so no answer that was there before is another one | The marks, the notice, the Excel files and the assistant cannot say two things, and the lists stay as fast as they were | Writing the change with the plan: a change of the excluded materials would make it untrue | Built, T150 |
| D040 | What a list says is worked out once for everybody and kept, already compressed, under all it was worked out from | The same list is asked for by everybody all day, and was worked out each time: 0.1 to 0.6 seconds of the server, now under 0.02 | A time after which it is worked out again: until then it would say what is not so any more | Built, 25 December 2026 |

## The parts

Three drawings, from far to near. They are text, and change with the code.

**Who speaks to it.** Nothing goes back into Odoo.

```mermaid
flowchart LR
  reader([Someone who only looks]) -- "looks, takes the Excel file" --> nexus
  odoo[/Odoo/] -- "a person exports four files, a fifth when the classification changed" --> planner([Planner])
  planner -- "uploads, looks, publishes" --> nexus[Nexus]
  nexus -- "what runs short, when, what to do" --> planner
  nexus -- "Excel file" --> planner
  planner -- "asks for a new day, buys" --> supplier([Suppliers, purchasing])
```

**What runs.** Five containers, one of them for a moment only.

```mermaid
flowchart LR
  browser([Browser]) -- https --> traefik[Traefik of the server]
  traefik --> app["app: answers, and serves the pages"]
  app -- "reads the plan in use, writes the upload" --> db[("db: PostgreSQL 16")]
  worker["worker: takes one upload at a time"] -- "files in, results out" --> db
  assistant["assistant: answers questions, makes reports at their hour"] -- "takes a question, writes its answer" --> db
  assistant -- "words, figures behind symbols, no names" --> provider[/"the provider of the model"/]
  prepare["prepare: brings the tables up to date, then ends"] --> db
  github[/"GitHub: branch live"/] -- "looked at every minute" --> clock["the server's clock: scripts/follow.sh"]
  clock -- "builds, starts, puts back" --> app
  clock --> worker
  clock -- "a minute after a release" --> assistant
  clock -- "backup before, and back if it fails" --> db
  night["the server's clock: scripts/backup.sh, 01:45 every night"] -- "reads" --> db
  night -- "encrypted" --> folder[/"backups: a folder on the server"/]
  clock --> folder
```

**The parts inside**, and who asks whom. The arrows only go down: `engine` knows neither the database nor the pages.

```mermaid
flowchart TB
  pages["frontend/src: pages, panel, words"] -- "/api/…" --> web["web: signed in, may they, the plan still the same, errors, tries"]
  web -- "may they" --> rights["team/rights: what each role may, and what one was given by name"]
  rights --> db
  views --> door["door: whose turn it is to sign in, which browsers are known"]
  door -- "one password at a time" --> db
  web --> views["views: is the input right; upload, publish, go back, drop"]
  web -- "are the steps there" --> steps
  web --> notes["notes: why an order did not start, which message was copied"]
  web --> orders["orders: the list of open orders, and who asks for a component"]
  web --> order["order: one order, what to do and its components"]
  views --> excel["excel: the sheets, notes and checks of every file; the file of a list of materials"]
  web --> lists["lists_excel: the files of MO Readiness, the readiness chart, Procurement and Material Plan"]
  lists --> excel
  lists -- "the rows of the pages" --> orders
  lists -- "the actions" --> buying
  lists -- "the months" --> store
  web --> excluded["excluded: the list of excluded materials, what is found for it, and what a change of it would free"]
  excluded -- "what holds an order without it" --> calc
  excluded -- "a change waits for the worker" --> jobs
  excluded -- "the lines of a material" --> store
  excluded --> steps
  excluded --> excel
  excluded --> db
  web --> pairs["pairs: one need written twice: the list, the look before, the yes and the undo"]
  pairs --> deductions["deductions: what was taken off, by whom and why; what goes over to the next plan"]
  pairs -- "what fits, what would change" --> calc
  pairs -- "a yes waits for the worker" --> steps
  pairs --> excel
  jobs -- "what is taken off" --> deductions
  store -- "written twice with" --> deductions
  deductions --> calc
  deductions --> db
  web --> kept["kept: the kept views of a person, page by page"]
  kept -- "which reports there are" --> reports
  kept --> db
  web --> reports["reports/: the reports, a file for each; no figure of their own"]
  reports -- "the orders" --> orders
  reports -- "the actions" --> buying
  reports -- "the materials and their months" --> store
  reports -- "the file of Shortage Analysis" --> excel
  reports -- "the file" --> lists
  web -- "half months, weeks, a later first month" --> periods["periods: the same ledger cut otherwise, for the page and the file of Material Explorer"]
  periods --> calc
  periods --> store
  web --> rules["rules: the figures of How Nexus counts, from the calculation itself"]
  rules --> calc
  web --> hands["hands: if material changed hands: reads what is touched, writes nothing"]
  hands --> calc
  hands -- "the turn of what holds an order" --> orders
  hands --> db
  web --> finder["finder: what Ctrl K finds beside the materials"]
  finder --> search["search: how every list compares a text"]
  finder -- "what nobody asks for" --> store
  finder --> db
  orders --> search
  store --> search
  views --> store["store: writes the results, reads what a page shows"]
  views -- "are the steps there" --> steps["steps: what each order waits for: writes it, counts it for every page"]
  store --> steps
  web --> buying["buying: Procurement: every action in a row of its own, the suppliers, and the words that are sent"]
  buying -- "counts" --> steps
  buying -- "quantities" --> store
  web --> overview["overview: the cards, how ready the orders are, the critical materials, the late suppliers"]
  overview -- "actions, counts, suppliers" --> buying
  overview -- "counts" --> steps
  overview -- "the months of a material" --> store
  web --> board["board: the two views of the first page: every order as a few numbers, the weeks, what is behind one"]
  board -- "the rows of some orders" --> orders
  board -- "months by week" --> store
  board -- "whose answer" --> steps
  jobs -- "plans without steps" --> steps
  steps --> calc
  steps --> db
  jobs["jobs: the queue, one upload from start to end, the clean-up"] --> store
  excel --> store
  jobs --> calc
  store --> calc
  views -- "reads the heads of the files" --> calc
  excel -- "words of the rules" --> calc
  notes --> db
  orders --> notes
  orders -- "which orders are in the period" --> steps
  orders --> calc
  orders --> db
  order -- "the head of an order" --> orders
  order --> notes
  order --> calc
  order --> db
  store --> db[("tables: models")]
  views -- "upload, pointer to the plan in use" --> db
  jobs -- "states, clean-up" --> db
  web -- "Event, SignInTry" --> db
  subgraph calc["backend/engine: knows neither the database nor the pages"]
    workbooks["workbooks: reads and refuses the files"]
    allocate["allocate: who gets what"]
    twins["pairs: who may be written twice, and what may be taken off"]
    advice["advice: what to do"]
    months["months: month by month"]
    waits["steps: what an order waits for, whose answer frees it"]
    readiness["readiness: the state of a line and an order"]
    model["model: what an order, a need, a delivery is; usable stock"]
    rules["rules: each fixed rule once"]
    advice --> months --> readiness
    allocate --> readiness
    waits --> readiness
    readiness --> model --> rules
    twins --> model
    workbooks --> model
  end
```

```
backend/engine/      the calculation: plain Python, tried on the worked examples
backend/planning/    tables, the queue, the answers to the pages, the Excel files
backend/team/        rights, accounts, pictures (what is a photo), acts (what stands in the activity, and its words), activity (its lines, read), faults (the errors that happened: kept, counted, numbered) and errors (their page), tasks (given, handed over, completed), turns (who has one, since when) and says (what the plan says of what a task is about), notices (each is written here, counted and deleted), bell (their list, and what was read) and changed (which tasks speak of something that another plan says otherwise), dashboards (what each person put on theirs, and who may look at it), and the tables of the team: reads `planning`, never writes there (D022)
backend/ai/          the assistant (`ai.md`): asker (from a question to its answer), provider (the one place that speaks with it), prompt, offered and tools (what it may ask for), tables, query, changes and what_if (what is looked up), ledger and names (figures and names behind symbols), makes and reports (what it makes and proposes), boards (the dashboard by words), steps (what it does on the page), talks (the chats, and what is shared), unnamed (excluded materials in what was said before), handbook (what Nexus says of itself), papers, paper_pdf, paper_excel and looks (the files), regular (reports and alerts at an hour), money, views. `cards` works out the dashboards that people make, without the provider. It reads `planning` and `team`; neither knows it (D029), but for `team/dashboards.py`, which asks whether a card can be asked, and `planning/reports/__init__.py`, which asks how somebody had a report set up (`report_look`, `report_excel`, both without the provider). `report_changes` is what the assistant changes of it
backend/nexus/       settings and addresses
backend/tests/       test_acceptance (the calculation), test_steps (what an order waits for), test_server (the road of an upload), test_steps_store (where the steps are kept), test_notes (reasons and marks), test_orders (the list of orders), test_order (one order), test_hands (material that changes hands), test_hands_answers (the same as the panel asks for it), test_finder (what Ctrl K finds, and how a search compares), test_buying (Procurement), test_overview (Overview), test_board (its two views), test_material_book (Material Explorer, Material Plan, Shortage Analysis and their file), test_lists_excel (the files of the other lists), test_piece3_store (the tables of piece 3), test_left_out (excluded materials: the judgement, every answer and file, the list), test_pairs (one need written twice), whole (all that is said of a plan, to hold two versions against each other), test_kept (kept views), test_reports (the first three reports against their pages), test_reports_all (the frame, and Monthly shortages against the file of its page), test_report_projection, test_report_buying (Projection and the reports for purchasing against their pages), test_report_requirements (each component line once, its parts, the 200 rows at a time and the long file), test_answers (the real answers, kept for the pages), test_limits (what is refused), test_team_tables (the tables of the team, and lines that nobody changes), test_rights (every address with every kind of account), conftest (what differs in the databases of the tests), make (made-up data), test_accounts (accounts, profiles, photos, and the command at the server), test_activity (every kind of line, done and in vain), test_faults (faults of Nexus itself), test_tasks (tasks, their two clocks, and that no figure changes), test_notices (who is told what, and when it goes), test_team_answers (the real answers about the team, kept for the pages), test_ai (what leaves Nexus, what is shown, who may ask and how much), test_ai_makes (files, reports, alerts, tasks and views), test_ai_answers (the real answers of the assistant, kept for the pages)
backend/tools/       compare (against the old results), sample (made-up files)
frontend/src/        App (frame, door, search), pages/ (each loaded when it is opened), parts.tsx and hooks.ts (what they share), words/, api/ (what is asked of the server, a file for each page), addresses.ts (every link, and where an address of before leads), switches.ts (what is not released yet), made/ (made-up answers, never in a build)
frontend/vendor/     hadi-ui, as it was taken in
frontend/e2e/        the browser test
scripts/             release, follow, assistant, backup, restore, lock; try-release, try-gap, try-backup, try-worker, try-assistant, try-limits and try-back prove them
                     together, which-checks and touches-release: how the checks run them, which ones a push needs,
                     and when try-gap
scripts/server/      install: what is done once on the server; ai-key: the key of the assistant
.github/workflows/   the checks; on the main branch they move `live` when all are green
docs/                this
```

## The data

One upload is a *batch*: its files, and what was found in them and worked out from them. The files are written when they arrive, the results later by the worker, all in one go; a preview that must be compared again gets new results in place of the old. After publishing no figure of it changes; only what each order waits for is filled in when it is not there, the state of an order is put right by R021, R022 and R033 (D014), and a deduction or a change of the excluded materials is worked in (D021). `Site` is one row that says which batch is in use; its *revision* grows with every change. The pages send the revision they were read at with each question about the plan; when it is another one by now, the answer is a refusal, and the page reads again.

```mermaid
erDiagram
  USER ||--o{ BATCH : "uploads"
  USER |o--o{ BATCH : "publishes"
  SITE |o--o| BATCH : "has in use"
  BATCH ||--|{ SOURCE_FILE : "was made from"
  BATCH ||--o{ FINDING : "says what was found"
  BATCH ||--o{ ORDER : "holds"
  BATCH ||--o{ MATERIAL : "holds"
  BATCH ||--o{ RECEIPT : "holds"
  ORDER ||--o{ NEED : "asks with"
  MATERIAL ||--o{ NEED : "is asked for by"
  MATERIAL |o--o{ RECEIPT : "is brought by"
  MATERIAL ||--o{ TAKE : "is given out in"
  NEED ||--o{ TAKE : "gets"
  RECEIPT ||--o{ TAKE : "gives"

  USER {
    int id PK
    string username UK
    bool is_superuser "a Super Admin"
    bool engineer "an Engineer; neither of the two: a Viewer"
    bool must_change "a temporary password"
    bool is_active
  }
  SITE {
    int id PK "always 1"
    int active_id FK "empty before the first plan"
    int revision
    datetime worker_seen
  }
  BATCH {
    int id PK
    string state "waiting, working, refused, failed, ready, published"
    date cutoff "the day of the files"
    int uploaded_by_id FK
    int published_by_id FK "may be empty"
    datetime published_at "may be empty"
    datetime ready_at "the hour of a preview counts from here; may be empty"
    int tries "how often the worker took it up"
    int compared_with "the revision its preview speaks of; may be empty"
    json summary
    json problems
    int rules "version of the calculation; 0 = no steps yet, -1 = cannot be done again"
    int begun "how often filling in the steps was begun and not finished"
  }
  SOURCE_FILE {
    int id PK
    int batch_id FK
    string role
    string digest "knows the same file again"
    bytes data
    bool kept "the classification of the plan before"
  }
  MATERIAL {
    int batch_id PK
    int n PK
    string code
    string uom "one code in two units is two rows"
    string fault "why its cover is not known"
    decimal on_hand
    decimal held
    decimal opening
    json months "twelve, worked out"
  }
  ORDER {
    int batch_id PK
    int n PK "its row in the file"
    string ref
    date start "may be empty"
    string status
    json reasons
    date ready
    string step "empty until worked out"
    string alone "the one answer that frees it; may be empty"
    int held "how many answers it waits for"
  }
  NEED {
    int batch_id PK
    int n PK "its row in the file"
    int material_n FK
    int order_n FK
    int place "its turn"
    decimal qty
    decimal from_stock
    decimal from_overdue
    decimal from_dated
    decimal late
    decimal uncovered
    string status
  }
  RECEIPT {
    int batch_id PK
    int n PK "its row in the file"
    int material_n FK "empty when no order asks for it"
    date scheduled "may be empty"
    date usable "may be empty"
    bool overdue
    bool counted
    string why_not
    decimal qty
    decimal left
    string category "as the receipts file says it; empty in plans before 25 December 2026"
  }
  TAKE {
    int batch_id PK
    int n PK
    int material_n FK
    int need_n FK
    int receipt_n FK
    decimal qty
  }
  FINDING {
    int batch_id PK
    int n PK
    string kind
    string role "which file"
    int row "may be empty"
  }
```

**What each order waits for** (T052). Written with the plan; a plan that was published before there was any gets it later, from its own files.

```mermaid
erDiagram
  BATCH ||--o{ PART : "knows"
  ORDER ||--o{ PART : "is parent or child in"
  BATCH ||--o{ WAIT : "holds"
  ORDER ||--o{ WAIT : "waits with"
  NEED |o--o{ WAIT : "is why"
  RECEIPT |o--o{ WAIT : "is asked about in"
  MATERIAL |o--o{ WAIT : "is missing in"
  BATCH ||--o{ IDLE : "knows"
  USER ||--o{ NOTE : "writes"
  PART {
    int batch_id PK
    int n PK
    int parent_n FK
    int child_n FK
  }
  WAIT {
    int batch_id PK
    int n PK
    int order_n FK
    int via_n FK "the order whose component it is"
    int need_n FK "may be empty"
    string kind "check, start, buy, confirm, advance"
    string key "who has to answer"
    int material_n FK "may be empty"
    int receipt_n FK "may be empty"
    string supplier
    decimal qty "may be empty"
  }
  IDLE {
    int batch_id PK
    int n PK
    string code
    string uom
    string name
    decimal on_hand "may be empty"
    decimal held "may be empty"
  }
  NOTE {
    int id PK
    string kind "reason, message; one of each"
    string about "number of the order, or the supplier"
    string choice
    string words
    int by_id FK
    datetime at
    int version
  }
```

`Idle` keeps what is in stock and no open order asks for in that unit. `Part`, `Wait` and `Idle` go with their batch; the database does not hold these three ties, so that the version before this one, which does not know the tables, can still delete a plan. The clean-up takes away what it leaves behind. New columns have their default in the database, so that it can still write a plan. `Note` belongs to no batch and is never deleted; there is one for each kind and order or supplier. `planning/notes.py` writes them (T057): `choice` is `waits`, `started`, `postponed`, `not_needed`, `other` or `back`, and `back` means that the reason was taken back. `about` of a message is the key of who answers, as in `Wait`: `supplier:…`, or `po:…` and `transfer:…` where the file names no supplier.

**From the waits to a page.** The orders of a period are `in_period(batch, months)` in `planning/steps.py`, for every page: those that start before its end, and those without a start. Every page counts with `answers(batch, months)` beside it: for each key who waits (and who of them with a component of their own, not only of a part), whom it frees, which deliveries are to be asked about and for which of them somebody waits. Each late delivery that counts is in it, also when nobody waits for it, when its material has a fault, or when no order asks for it (R027).

**A plan without steps.** `Batch.rules` is the version of the calculation. The worker looks for published plans whose version is older, or that have an order without a step, when no upload waits: the one in use first, one plan in one transaction, 6 to 7 seconds each at the size of the plant. `/api/revision` says `steps`: `ready`, `pending` or `never`; it is left out while there is no plan. The figures of the plan have to come out the same: material, order and shares are compared in the database, and if one differs no step is written. Such a plan, and one whose files cannot be read, gets −1 (`never`) and is not tried again. After a stop in the middle it is tried again, three times in all.

**Excluded materials.** `Excluded` is the list, `Site.exclusions` its version; it grows with every change, and a change names the version it read (409 `changed` with the list of now). The files are given out as before; `engine/readiness.py`, `steps.py` and `advice.py` then judge without the codes of the list. A new upload and every published plan go through one function, `jobs._written`: it reads the list, works the plan out from its files, and writes with `Site` locked; when the list changed in between it writes nothing and begins again. The one in use comes first, 7 to 9 seconds at the size of the plant; an upload that waits goes before the others. `store.save` writes a new plan, `store.judge` only what a judgement changes. A plan that cannot be judged again keeps what it says and gets −1 in `judged`.

What is excluded is taken out where it is read, in one way: `Material`, `Receipt`, `Finding` and `Idle` have a second manager, `shown`, beside `objects`, and `store.lines` gives the materials of a page where `store.every_line` gives all, for the list alone. Whatever a person sees reads `shown`; whoever writes, judges or changes the list reads `objects`. Tasks about such a material or a delivery of it leave every list and count and come back with it (`team/left_out.py`); they are not closed. `backend/tests/test_nowhere.py` asks every address and every file for it before and after, and refuses an address that nobody has told it about. Before a change `excluded.freed` names every order of the plan whose state would be another one, by the calculation itself (`engine.hands.without`); it waits while that plan is still being judged, and `exclude` refuses the press for a plan that was published or written since (`stale`). `Finding.uom` is the unit in which the code of a line counts, so that a fault goes with the material of its line alone; empty in what an older version wrote. What was taken off as written twice, of a material that is excluded when somebody decides about the pair, stays in `Pair.again` with the mark `unseen` and its own proof, and is offered again when the material is back.

`/api/revision` says `judging` (`ready`, `pending`, `never`, and `due` after a deduction) and `written`. The revision stays, so a page sends beside it which writing it shows, in the header `Nexus-Written`; when that is another one by now the answer is 409 `stale`, and the page reads all of itself again. So no page and no file holds the old state beside the new one. A call without the header is not held to it. `/api/data` says beside them `judgedWith`, the state of the list the plan was judged with: a page tells of a new judgement only when that is another one.

**What is worked out once** (`planning/once.py`, D040). The answers of the lists (the first page, Material Explorer, Material Plan, MO Readiness, Shortage Analysis, Procurement and the list of the reports) are kept in each process, 12 MB at most, under the address, the day, `Site.revision`, `Site.exclusions` and the writing of the plan, and under what else the view names: notes, names of people, what is written twice, which plans are published. So nothing has to be thrown away after a change: another state is another answer. A view under `once` gets no user, so nothing of one person may stand in its answer. It names every table it reads besides those of the plan; one that reads another is answered and never kept, and the log says so (`nexus.once`). The right is asked for at every request, before. The answer has a mark (`ETag`): a window that has it already hears 304 and fetches nothing. Whoever writes rows of a published plan raises `Batch.written`, as before.

**The first question of a page.** `/api/start` says in one answer who is there, the plans and the kept views, to each what they could ask for by themselves; `index.html` asks for it while the program is still on its way. A page is fetched ahead, its program and its list, when the pointer rests on its link or a finger touches it; on a fast line the lists of the menu come in a quiet moment, and on a slow one a list comes only when its link is pressed (`frontend/src/ahead.ts`). A list that is still on its way holds nobody up: `readBefore` gives only what has arrived. The kept views that came with the beginning are read again after two minutes, when a link is about to be pressed.

**The list of the orders on the line.** What holds an order is said of hundreds of orders in the same words. With `packed=1` each thing is sent once, in `things`, and an order has the places there with its own quantity after each; `wholeOrders` in `frontend/src/api/orders.ts` makes the rows of it once. Without it the rows come whole, as pages from before a release ask for them.

**A list that is moved** (`frontend/src/calm.ts`). The table of the library draws the rows near the sight and some in reserve, and goes through all of them at each step of a scroll. `useCalm` tells it of a step only when the reserve runs short on the side it goes to (240 pixels are kept), after 450 pixels, sideways, at both ends and at the rest; whoever needs each step listens at the document. The heights of the rows are the library’s own since 0.21.0: it keeps the height that it saw of each, and takes the others for the usual one of those, so nothing jumps when others are drawn (`e2e/moves.spec.ts`). `frontend/src/rows.ts` stands in place of `@tanstack/react-virtual` (an alias in `vite.config.ts`) for two things: the table hears of a move once, and not again 150 ms after its end, when it would draw the same rows once more; and Home reaches the first row. While the wheel moves a list fast, a pane that nobody sees keeps the mouse from the rows that run away under it. What stands in a cell is made once for each row as long as the columns are the same (`cellsOnce`), so a cell reads its row and what its columns are made from, and nothing else.

**One need written twice.** A pair is an open MO and an open PCON with one sales line and one product (`engine/pairs.py`); it is found when the page asks and stored only when somebody decides. It changes no figure. A person types what is written twice and how they know it, and sees what would change (`pairs.look`, from the materials that are touched, D013). The yes needs the right to publish. It locks `Site`, writes the `Deduction` and marks the plan `due`; no figure changes yet. The worker takes that plan next and works it out by `jobs._written`, which reads the deductions beside the list and compares both again before it writes. `Need.qty` is what counts and `Need.off` what was taken off: together they are the file. The revision grows in the same transaction when the plan is the one in use, 11 to 14 seconds after the yes at the size of the plant. Meanwhile `/api/revision` says `judging` `due`, the pages say it too, and every other decision is refused (409 `working`). An undo goes the same way; its rows go when the figures are written. If the plan cannot be worked out, the decision is taken back, the figures stay, and the pair says so (`Pair.work`). A published plan starts with every need in full: “two real needs” goes over to it, a deduction is offered to be confirmed again (`Pair.again`), and both only when the two orders say the same as before. What is offered stays until somebody decides, also through further uploads, and everybody sees it. An order of which a part was taken off and the rest is excluded is “No material lines” with both reasons.

**What piece 3 adds** (built with T082, and `NEED.off`, `PAIR.work` and `PAIR.again` with T086; only added; `Material`, `Receipt`, `Finding` and `Idle` also got `excluded`, as it was when the plan was judged):

```mermaid
erDiagram
  SITE {
    int exclusions "grows with every change of the list"
  }
  BATCH {
    int written "grows each time its rows are written"
    int judged "the state of the list its rows were worked out with"
    bool due "a deduction is not in the figures yet"
  }
  ORDER {
    int left_out "how many of its materials are excluded; empty: written by a version that knows no list"
  }
  NEED {
    decimal off "taken off because it is written twice; qty is what is left"
  }
  EXCLUDED {
    int id PK
    string code UK "with the unit"
    string uom
    string why
    int by_id FK
    datetime at
    int version
  }
  BATCH ||--o{ PAIR : "may hold one need twice in"
  PAIR ||--o{ DEDUCTION : "is proven by"
  PAIR {
    int id PK
    int batch_id FK
    string so_line
    string product
    string order_ref "the MO"
    string reservation_ref "the PCON"
    string decision "look, both, off"
    string work "due: not in the figures yet; fail: taken back"
    json again "what was taken off in the plan before, to be confirmed"
    int by_id FK
    datetime at
    int version
  }
  DEDUCTION {
    int id PK
    int batch_id FK
    int pair_id FK
    int keep_n "the row that keeps"
    int reduce_n "the row that is reduced"
    decimal qty "above 0"
    string proof
    int by_id FK
    datetime at
  }
  USER ||--o{ KEPT_VIEW : "keeps"
  KEPT_VIEW {
    int id PK
    int user_id FK
    string page
    string name
    json state "columns, order, filters, groups, periods; never rows"
    bool opens "one for each user and page"
    int version
    datetime at
  }
```

`Pair` and `Deduction` go with their plan and are not emptied when it is worked out again. `Excluded` and `KeptView` belong to no plan. That a person has a name only once on a page, and that one view at most opens it, is held by a lock on the row of the person while a view is written (`planning/kept.py`). What a view may hold of a page's address stands in `PAGES` there and in `frontend/src/kept.ts`; a test holds the two together.

**What piece 4 adds** (built with T116; only added). `User` got `engineer` (no, when nothing is said), `Event` got `kind`, `ref` and `result` (“done”, when nothing is said), each with its default in the database: the version before writes its accounts and lines without them. `Profile.version` is the version of the whole account: it grows with every change of the name, the role, the rights, the password or whether it is open.

```mermaid
erDiagram
  USER ||--o{ GRANT : "was given"
  USER ||--o| PROFILE : "has"
  USER ||--o| PHOTO : "has"
  USER ||--o{ TURN : "had the task"
  USER ||--o{ NOTICE : "is told"
  TASK ||--|{ TURN : "went through"
  TASK ||--|{ TASK_LINE : "has as history"
  TASK ||--o{ NOTICE : "speaks of"
  GRANT {
    int user_id FK "one for each person and right"
    string right
    int by_id FK "empty: the account could do that before there were rights"
    datetime at
  }
  PROFILE {
    int user_id PK
    string position
    string department
    string email "Nexus sends nothing to it"
    int version
  }
  PHOTO {
    int user_id PK
    bytes picture "256 by 256, at most 100 KB"
    string kind
    datetime at
  }
  TASK {
    int id PK
    uuid key UK "one press, one task"
    string title
    string words
    string about_kind "order, material, supplier, delivery, report, or empty"
    string about "its own name, no row of a plan"
    json then "what the plan said when it was given"
    int by_id FK
    datetime at
    date due "may be empty"
    datetime done_at "with who, or both empty"
    int done_by_id FK
    datetime touched_at
    int version
  }
  TURN {
    int id PK
    int task_id FK
    int person_id FK
    int given_by_id FK
    datetime since
    datetime until "empty for one at most of each task"
  }
  TASK_LINE {
    int id PK
    int task_id FK
    string kind "made, said, handed, changed, done"
    int by_id FK
    datetime at
    string words
  }
  NOTICE {
    int id PK
    int to_id FK
    string kind
    int task_id FK "may be empty"
    json detail
    datetime at
    datetime seen_at
  }
  FAULT {
    int id PK "the number the person is told"
    string place
    string kind
    string version
    datetime first
    datetime last
    int count
    datetime seen_at
    int seen_by_id FK
  }
```

None of them has a tie to `Batch`: a plan that is published, brought back or deleted cannot reach them (I07). An account is never deleted, so no tie to a person can break.

**Lines that stay** (D024). A trigger of the database refuses to change or to delete a row of `Event` and of `TaskLine`, and to empty the two tables, whoever asks; the program sees an `IntegrityError`. So a line is written once and whole: nothing is filled in later. The key of the database can still take the trigger or a whole table away, as `restore.sh` does before it puts a backup in; no address and no command of Nexus does. In the databases of the tests alone emptying is let through (`tests/conftest.py`).

**What was so before is written down** (R057). The step `team/0002` gives every account that is not a Super Admin the row `export`, closed ones too, since until then everybody who was signed in could take the Excel files. It runs once. The step `team/0005` keeps the first open Super Admin and makes the others Engineers who publish (R057); it writes each into the activity as done “at the server”. An account that is made, or lowered from Super Admin, by the version before after a going back has no such row: somebody gives it by name.

| What | Unique | Deleted |
|---|---|---|
| Grant | Person and right | When it is taken away; the activity keeps both |
| Profile, photo | Person | A photo when the person takes it away |
| Task, turn, line | One open turn for a task; one task for a key; done with a day and a person, or neither | Never |
| Notice | | After 90 days |
| Fault | Place, kind and version | A year after it last happened |
| Event | | Never |
| Ring | Person | Never; “as it was at first” empties it |
| Follow | Person, kind and key | When the star is taken off |
| Remark | Its key, so that one that was sent twice stands once | Never: one that is taken back is no longer shown |
| Setting | Person and name | When it is set back |

**The ring of a person** (`Ring`, `planning/ring.py`) is one row beside the account: which seven actions stand in the ring of a page, and up to three macros of up to six pages. It holds names and addresses of Nexus and no figure of the plan, so a new plan does not touch it. A step leads only to a page of Nexus: the server refuses any other address. A change is sent with the version it was made on, and one that is out of date is refused (409) with what stands there now; when that is the very ring that was sent, its answer was lost on the way before, and the page counts it as kept. The version before does not know the table, and nothing hangs on it.

**What a person set for themselves** (`Setting`, `team/own.py`) is one row for each thing: the columns and widths of a list, the size of a table, the size of the letters, which tour was seen. `GET /api/me` brings all of them with the person, and `POST /api/me/own` keeps those that changed, or forgets them with `null`. The pages ask `frontend/src/own.ts`, which is the store of the library's `useStored`, so whatever is kept with that hook is kept here. The last word counts and there is no version: only the person writes it. At most 120 things of 20,000 letters each; no figure of the plan. The version before does not know the table, and keeps in the browser what it kept before.

**The story of a page** (`Story.tsx`, `StoryCard.tsx`, `src/stories`) asks the server for nothing new: it reads the addresses its page reads, through the same store of answers, and keeps nothing. Its card and the tour's stand on one window, `Lit.tsx`.

Two more tables stand by themselves: `SignInTry` (name, address or known browser, when: for the count of wrong passwords; gone after a day, or at once after the right one) and `Event` (who did what, when: never deleted). Django keeps the sessions in one more, and beside it its own: `django_migrations`, which a release reads to know whether the tables changed, and groups and rights, which Nexus does not use.

Why the ties are so:

- **A need belongs to one order and one material.** What an order misses is in its needs, and in those of the orders that make parts for it (R018); what a material misses is the sum of the needs for it.
- **A take ties one delivery to one need, with a quantity.** One delivery serves many orders and one order takes from many deliveries, so neither can hold the other. It shows that nothing is given out twice. The page says of a delivery how many orders it goes to, and of an order the day of the last one it waits for; the table could answer which one, no page does yet.
- **A receipt may have no material:** no open order asks for it, or it has no code, or another unit. It is kept with its reason. `counted` says something else: whether R005 lets it count.
- The ties inside a batch go by its number and the row in the file. The program writes them all at once, so **the database itself does not watch these ties**, which would cost most of the time of an upload; that every need adds up and no delivery is used twice is held by tests.
- `months`, `status`, `left` and `summary` can be worked out again from the files. They are stored because a page would otherwise take seconds.

| What | Unique | May be empty | Deleted |
|---|---|---|---|
| Batch | One that is not published, at most (the database holds this) | Who published, when | Refused or failed after a day, a preview after an hour, published after the ten newest, never the one in use nor the one that was in use before it. Any that is not published: also when a person drops it, or anyone sends a new upload. A preview is dropped and published only by who uploaded it (p5) |
| Material | Code and unit in a batch | Quantities that the files do not say: empty and not 0 | With its batch |
| Order, need, receipt | The row in its file | Start, quantity, day | With its batch |
| Part, wait, idle | The row in its batch | What a wait is about, when it is no material or no delivery | With its batch; after a deletion by the version before, at the next clean-up |
| Note | One for each kind and order or supplier | | Never |
| Kept view | Its name, for a person and a page (by a lock) | | When the person deletes it |
| Event | | | Never |

## The road of an upload, and what if it stops

| Step | It stops here, or comes twice |
|---|---|
| 1. The person sends the files; the program writes them and the state `waiting`, in one go | Nothing was written. While one is worked out a second is refused by the database. A preview that still waits is thrown away for the new one, whoever sent it, so nobody who is away blocks the plant, and `Event` does not say so. When it is somebody else's, the page has said so first: if it came after the page was read, the new files are refused once and the person is told whose wait. Files of an earlier day than the plan in use are refused, whatever is in them, and the answer names the way back when the day in use is the wrong one (p5) |
| 2. The worker takes it: `working` | The worker starts again and takes it up once more; after the second time it is `failed` |
| 3. It reads, works out and writes everything in one go: `ready` | Nothing of it was written. The files are wrong: `refused`, with all reasons at once, also those of the other files when one cannot be opened. The fault is ours: `failed`. The plan in use stays in both. After it is written the worker has PostgreSQL look at the new rows (`bulk.count`); stops it before that, the plan is ready all the same, and its pages are slow until PostgreSQL has looked by itself, a minute or so |
| 4. The person who sent them looks (p5). The others hear whose files wait, of which day and until when, and nothing of what is in them. An hour | It is dropped, and the page says so |
| 5. Publishing: `Site` is locked, the revision compared, the pointer moved | Pressed twice: the second is told that the plan changed, and nothing is done twice. Another plan came between: the first press is told so, and the preview is compared again by itself before anything can be published. If its day is earlier than that of the other plan, it is refused |
| 6. Every open page that is in sight learns of the new revision within a minute, another when it is looked at again | A page that asks with the old one is told to read again |
| Filling in the steps of an older plan, when nobody uploads | Nothing of it was written, and the plan is as before. It is tried again, three times in all; then the plan says that it has none. An upload that comes meanwhile waits for one plan at most. Two workers never take the same one, and nobody who publishes or goes back waits for it. A plan that is being filled in is not cleaned up until the next time |

## The protections

| What goes wrong | What stops it here |
|---|---|
| Decimals drift | D005 |
| Nobody knows who changed the plan | `Event`: who uploaded, published, went back, dropped an upload, took the Excel file, wrote a reason or copied a message (each with what stood there before). Accounts and rights stand there too, also those made with the command at the server, and what was refused, with why (T118, T120). A Super Admin reads them in Settings, Activity, a hundred at a time, and takes them as a file. Nobody changes or deletes a line: the database refuses it (D024) |
| A new colleague does not know which button | The Guide (T126), in the menu of the account: the common tasks step by step, only those the account may do. A step has no name of a button in it by hand: it takes the constant that the button has (`words/guide.ts`), so a renamed button renames the guide, and a test looks for each on its page. What to do on the server: `running.md` |
| The same files twice | The same files for the same day as the plan in use are known by their content and refused. With a later day they are a new plan, with an earlier one they are refused as all files are (p5). A wrong day is put right by using a kept plan again whose day is not after the right one, then sending the files with the right day, and the classification with them when that plan has another one: the page says so until the next plan is published. When that plan was made from the same files for the right day, using it again is all |
| Two people publish | A lock, the revision, one upload at a time, and a preview that only who uploaded it can publish or drop (p5): anybody else is refused by the server, not only by the page |
| Two people decide about one pair | The version of the pair, the lock on `Site`, and one decision at a time: the second is shown what the first one did, and nothing is taken off twice |
| One person changes a kept view in two windows | The version: the second is told, and sees the views as they are now |
| Two people write a reason to one order (piece 2) | Each writes against the version they read; the second is shown the first one's |
| A bad file takes the place of the plan | It never becomes `ready` |
| Another system is slow or calls twice | Only the assistant speaks to one, from a container of its own (D029): when it is slow or away, everything else goes on. “Ask” pressed twice is one question, by the key of the press |
| Two people hand over one task | Each names the version they read, and the task is locked before it is compared: the second is told who was quicker and shown the task as it is now. A comment moves no version, so it stops nobody (T121) |
| A panel waits for its tasks, or fails with them | They are asked for beside it and drawn in a place of their own; when they do not come a line says so there and nowhere else (`TasksAbout.tsx`, T123). A delivery is asked about only when its “Tasks” is opened |
| A page of tasks stands open while others work | It hears within a minute that something was written (`touched`), says so, and reads again; what is being typed stays (T122) |
| “Give a task” or “Write” is pressed twice | The key of the press stands at the task and at the comment, once in the whole table: the second press finds what the first one made (T121). The page sends the same key again after a connection that was lost (`press.ts`, T122) |
| A notice is lost, or speaks of what never happened | It is written in the transaction of what it speaks of, so both are there or neither (T124) |
| The question of each minute grows slow with the notices | An index of the unread ones alone (`notice_unread`): with 10,000 notices it reads the unread and nothing else (T124) |
| A plan is published while many tasks are open | `team/changed.py` asks for all tasks at once, by the kind of thing, while `Site` is locked; without an open task about a thing it asks nothing of the plan (T124) |
| A task lies with somebody who cannot sign in | Whoever gets a task is locked and looked at before it is written, and closing an account locks the same row: of the two that meet, the second sees the first (T121) |
| A task changes a figure | `team/tasks.py`, `turns.py` and `says.py` import nothing of `engine` and write into no table of a plan; a test holds that, and another every answer and file before and after (D022, R061) |
| Someone is shown a button they may not press, or types the address | The server looks at the right at every address and every time; an address without a right named, or with an unknown one, stops the start (T117). The page leaves out what the person may not do, and asks again who they are when it is refused |
| Nobody is left who can give rights | R055: `one_super_admin_stays` in `team/rights.py`, with the rows locked before they are counted. `manage.py account` and every change in `team/accounts.py` go through it, one after the other, and look again whether who asks still may |
| Two people change one account | The version of the account (`Profile.version`, 0 before its first change): the second is shown what the first did (T118) |
| A temporary password is read by somebody else later | It is shown once, in the panel that asked for it, and is gone when that closes: neither the address nor the browser keeps it (T119) |
| “New account” is pressed twice | The temporary password is made of the key of the press and the secret of the server, so the second press finds the account of the first and is told the same one; it is kept nowhere (T118) |
| A stolen session of a Super Admin fills the list of accounts | 30 accounts and passwords in an hour at most; a password of one's own is changed only with the one that one has (T118) |
| A colleague leaves with open tasks | R056: the account closes only together with the handing over, in one step (T121). The command at the server closes nobody who has open tasks: whoever hands them over signs it, and nobody is signed in there |
| A password in the activity or in an error | People type it into the wrong box: a name that nobody has is written as “an unknown name” (T120). Of a fault only the place in the program and the name of its kind are kept, never what it says, nor what was asked or typed (T125) |
| Nexus fails and nobody knows | The person is told a number, a Super Admin finds it in Settings, Errors, with where, what and how often (T125). When even that cannot be written, the person gets the ordinary answer without a number |
| A page that breaks fills the list of errors | Ten in an hour from one session, 1 KB each, only while signed in; what has not the shape of a page, a kind and a place is left out (T125) |
| Money or goods leave before the record | Not needed: it moves nothing |
| The figures drift from Odoo | They are a picture of one day, and every page says which. After four days in the colour of a warning |

## The settings

What differs from server to server comes from the environment: the address, the keys, the port, the network of the proxy, where backups go, how much room a release wants. Those a person must fill in stand in `.env.example`; the others have a value that works, and stand in `compose.yaml`, `backend/nexus/settings.py` and the scripts that read them. Nobody writes a secret into this repository.

What is the same everywhere stands in the code: four days and the 25th in `engine/rules.py`, an hour and ten plans in `planning/jobs.py` (which plan was in use before is read by `plan_changes()`: a change that was refused is a line of the activity, and none of the plan), the tries in `planning/web.py`, five files, eight hours and ten letters in `nexus/settings.py`. A page for the rules is piece 3.

## What protects it

- No figure is given without a sign-in. Open without one: the empty pages, signing in and out, “who am I”, and the health answer. Everything else asks for a right of the table, by name, and the server looks it up at each request: nothing of it is kept in the session, so it ends with the next press (R053, R054).
- The session is kept as a digest: a copy of the database signs nobody in. It lasts eight hours. Five wrong passwords for one name wait a quarter of an hour; after twenty from one address each name has one try there, and whoever has no wrong one of their own still gets in.
- Ten tries for one name in ten minutes, from everywhere together, and the next one waits. **Nobody is locked out by others for it:** a browser in which this person has signed in before has its own five tries and its own turn. It is known by a mark that only the right password gives (`planning/door.py`), which holds half a year, for this person and this password, and signs nobody in. Up to ten people have one in the same browser. A browser that is new, or the first one after a new password, waits for as long as somebody goes on guessing: `account NAME --let-in` on the server opens the door for it (`release.md`).
- Passwords are looked at one after the other, whoever asks, and those of known browsers beside them in a turn of their own. Who comes when the places to wait are taken, or has waited a quarter of a minute, is told to try again in a moment: on the machine where it was built about 25 known people can sign in in the same second, and 16 with browsers that are new. One person has two of these places in each of the two processes. The application has two processors at most (`compose.yaml`), and one address has 100 requests a second after the first 500 (`compose.traefik.yaml`).
- A request says how large it is, and is refused before it is read when that is too much: 4 KB to sign in, 512 KB for the rows of an Excel file of orders, actions or months, 128 KB elsewhere, five files of 32 MB for an upload, and those only after it is known who sends them and that they may. `/tmp` holds 200 MB, one upload of the largest files, and nothing stays there. Forty requests that stop half way keep nobody waiting; more than that Traefik holds back (`compose.traefik.yaml`).
- The containers of the application run without rights of their own, with a disk they cannot write; that of the database must write. Only the application is on the network of the proxy.
- A new password, a closing and a lowered role end the sessions of that person in the same step, and a session of before does not come back when the account is opened again (R054). A temporary password stands in the answer that made it and nowhere else.
- A photo is a PNG, JPEG or WebP of 256 by 256 and 100 KB at most, by what is in it. Only the parts that draw it are kept (`team/pictures.py`): where it was taken goes, and a picture with anything behind it is refused. It is given out as a picture and with a rule that lets nothing in it run, only to whoever is signed in.
- What is refused is written down with the code of the refusal and never with its words, 60 lines in an hour at most for one person and act, and the last says that more are not written.
- Files are read in memory, by what is in them; formulas and errors in cells are refused; text in the Excel file is written as text.
- One line of a list by its name (`/api/materials?key=`, `/api/buying/call?key=`) is given by the same right as the list, and a name that is not there gives an empty list, not an error.
- Backups are encrypted. Without the key nobody opens one, the owner included.
