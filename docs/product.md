# What Nexus does

For one planner at first (the owner's answer 1, 23 December 2026). It reads the Odoo exports of the plant and says which material runs short, when, and what to do. It writes nothing into Odoo, makes no purchase order, plans no machines or people, and moves no material from one order to another by itself.

The plan the owner said yes to on 23 December 2026 has four pieces. Each line below is a promise of that plan; `tests.md` says how each is tested.

## Piece 1: materials

In the papers of piece 1 these lines are called P1 to P20 (reviews, checks, tests): P7 there is P007 here.

| No. | A person can | For whom | Rules | Done when | State |
|---|---|---|---|---|---|
| P001 | Upload the four Odoo files, and a fifth when the classification changed | Planner |  | The files are known by what is in them. What cannot be trusted is refused, all of it at once, with the file and the row | built, December 2026 |
| P002 | Files with something missing are refused, and what the book lets through is marked | Planner | R014, R017, R034 | A missing column, quantity or unit, a day or number badly written, or a hold file without a code stops the upload. An order without a start, or a component without a code, is a data issue and the rest goes on | agreed, 24 December 2026, as the book has it |
| P003 | Look before publishing | Planner |  | The preview says what changes against the plan in use. It shows what was found in the new files, with their lines. It waits an hour | built, December 2026 |
| P004 | A bad file never takes the place of the plan in use | Planner |  | After every refusal the same plan is on the pages | built, December 2026 |
| P005 | Go back to an earlier plan | Whoever may publish |  | Ten are kept, and any of them can be used again. Whoever has the right to publish can publish the upload of another; page 5 binds it to its user, which matters only with a second person (piece 4) | built, December 2026 |
| P006 | The whole calculation, on every line of the files | Planner | R001 to R019 | Pages 15, 16 and 41 of the specification come out to the digit. Every difference from the results of the old Nexus has its reason and its page | built, December 2026 |
| P007 | The Material Explorer: what runs short, and from which month | Planner | R010, R019 | Opens on what runs short, the first short month first, then what most orders wait for. Code and description stay in sight; each month has demand, incoming and balance (p17). What is in stock and nobody asks for can be found, marked “Not requested”. Six months, up to twelve | built, December 2026, as the Materials page; T072 brings it to page 17 |
| P008 | Every figure explains itself | Planner | R004, R010, R011 | The panel of a material adds up: opening, needs, deliveries, balance, and to how many orders a delivery goes. A press on a demand, an incoming or a balance opens what makes it; a delivery names its row in Odoo's file. The row of each need in the orders file is not named (**p18 asks for it, no task has it yet**) | built, December 2026; T072 adds to it |
| P020 | What is not certain says so | Planner | R007 | A month that is not below zero only because it counts a late delivery without a new date has “if it comes” under its balance. A month that is short with it, or enough without it, does not; “Confirm delivery” names the delivery there | built, December 2026 |
| P009 | The list in Excel | Planner | R015 | The rows and the order of the screen, in the columns of page 20, with notes that say of which day and which plan. Text stays text | built, December 2026 |
| P010 | Sign in with an account of one's own | Everyone |  | A temporary password opens only the change of it. A person reads, unless given the right to publish. A closed account is out at once | built, December 2026 |
| P011 | It says when the data is old | Planner |  | After more than four days, with the way to the upload. The person says of which day the files are; nothing is filled in | built, December 2026 |
| P012 | Opens fast | Planner |  | Under five seconds with the plant's own files | built, December 2026 |
| P013 | The owner's wishes for the look | Planner |  | No navy, no bar on top at a desk, no title over the page, search by shortcut, the whole width for the table, light or dark throughout, the name “Nexus” alone | built, December 2026 |
| P014 | Works on a phone | Planner |  | The month and what to do stand beside the code without moving sideways | built, December 2026 |
| P016 | Whoever opens it knows what is short without anyone explaining (plan, “What it is for”) | The owner |  | The owner opens it with his own figures and says it. No test can say this for him | built, December 2026 |
| P017 | The words of the pages in one place, so that Arabic can be added | The owner |  | **In part.** States, actions, faults and findings are in `words.ts`; the sentences stand in the pages. Before the first Arabic page | in part |
| P018 | Two or three drawings of the page before it is built | The owner |  | **Not kept before building.** He saw the page itself with his own figures and three looks, and chose the first, Hadi’s, on 23 December | not kept |
| P019 | Pictures with his own figures, then one question: publish? | The owner |  | A preview he can press, private to him, since the figures are the plant's. The question comes after it | built, December 2026 |
| P015 | Releases itself when a finished piece is merged (since 24 December without waiting for the owner, `hadi.md`), and can go back | The owner |  | `release.md` | built, December 2026 |

The words of the pages are English, as in the specification.

## Piece 2: MO Readiness, Procurement, Overview, materials

Planned on 24 December 2026; the owner said yes the same day, 17:19 in Riyadh. At 19:56 he said to follow the book in everything, and to take back what he had changed. So the pages have the names, the states and the views of the book, and no page shows a step. The lines below say it as it is since then. Drawings: `design.md`. Tasks: `tasks/README.md`. Releases: 1 MO Readiness; 2 Procurement; 3 Overview; one of its own for the materials (Material Explorer, Material Plan, Shortage Analysis); 4 Excel, material that changes hands and search.

| No. | A person can | For whom | Rules | Done when | State |
|---|---|---|---|---|---|
| P021 | See each open order in its state | Planner | R009, R018, R021, R022 | Data Issue, Uncovered Shortage, Late Material, Covered by Incoming, Ready Now, and beside them “No material lines”: each order in exactly one, and the numbers add up to all of them. Inside Data Issue a count and a filter say how many wait for a delivery date (p12, p17) | agreed, 24 December 2026, as the book has it |
| P022 | Find an order by SEC item, number, product, sales line or component, and filter by month of the start, product group, state in Odoo, readiness and what holds it | Planner | R004, R014, R028 | The filters change which rows are seen and no figure in them. Every view stands by start, then by number | agreed, 24 December 2026, as the book has it |
| P023 | Open an order and read what holds it, what to do and until when, also for the parts made for it | Planner | R012, R023, R029, R030 | What holds the order stands first; the rest opens with “Show all materials”. Each component adds up: from stock, late, dated, missing. Where no day can be promised it says why. A known shortage stays in sight under a Data Issue (A46) | agreed, 24 December 2026, as the book has it |
| P024 | See which orders could start if a blocked order let its material go | Planner | R025 | Only a view: the plan before and after is the same | agreed, 24 December 2026 |
| P025 | Compare: what happens to both orders, and to every other, if one gives material to the other | Planner | R026 | Scenario A43 of the specification, to the digit | agreed, 24 December 2026 |
| P026 | See in Procurement, By Supplier, what to ask each supplier, and copy the message | Planner, purchasing | R023, R024, R027, R029, R031, R036 | The supplier with the most late lines first, then the oldest. One row is one action on one delivery line, with the quantity it touches and the day to ask for (p14, p18). The message names each purchase order, quantity and day. Every late delivery is asked about, also one no order needs | agreed, 24 December 2026, as the book has it |
| P027 | See in Procurement, By Material, every action one material needs: buy, bring forward, ask for a date, ask quality, compare the totals; and copy the request to buy | Purchasing | R012, R019, R030 | What nobody has ordered stands under the supplier “Unassigned”, with the quantity Shortage Analysis has | agreed, 24 December 2026, as the book has it |
| P028 | See which stock on quality hold would help, and where two totals differ | Planner | R002, R008, R019 | QC hold review: the deficit at the end of the chosen month, what is held, what it would cover, what stays missing. The hold is never counted. Verify Supply: both totals and the difference, and no advice to buy (p14) | agreed, 24 December 2026, as the book has it |
| P029 | Say why a ready order has not started, for one or many at once | Whoever may publish | R028, R032 | The reason stays over later uploads. Two people at once lose nothing | agreed, 24 December 2026 |
| P030 | Take each new list as an Excel file | Everyone | R014, R015 | The rows and the order of the screen, with the day of the files, the plan and the filter | agreed, 24 December 2026 |
| P031 | Find an order, a sales line, a purchase order, a supplier or a SEC item with Ctrl K, and go from material to order to supplier and back | Everyone | | Three steps there and three back, each as it was left | agreed, 24 December 2026 |
| P032 | Go on with the plans that are there | Planner | R020 | Plans published before get their steps by themselves, without a new upload | agreed, 24 December 2026 |
| P033 | Work with it at the size of the plant | Everyone | | Every page opens in under five seconds with 9,000 orders, on a desk and on a phone, light and dark | agreed, 24 December 2026 |
| P035 | Read in the Material Explorer what the comparison with the specification found missing: older need under its own month, the orders a delivery goes to with their quantities, transfer and row, the first start affected | Planner | R004, R007 | Scenario A42, to the digit; no figure of the page changes | agreed, 24 December 2026 |
| P036 | See in a chart how many orders are ready and what the others are, by product group, and open the orders of a bar | Everyone | R009, R018 | The five states of page 12 and “no material lines” add up to the open orders of the period; a bar opens exactly its orders; the group changes the chart and its export alone (p17) | agreed, 24 December 2026, as the book has it |
| P037 | Have files with an earlier day refused, and see the day plainly before publishing | Whoever may publish | none of its own | The same files too; the message says what to do when the day in use is wrong (p5) | agreed, 24 December 2026, as the book has it |
| P034 | Open Overview and know how the plant stands and where to begin | Planner | R009, R019, R035, R036 | Each card says what it counts and opens exactly those rows. The most critical materials and the suppliers with the most late lines stand first. Someone who did not build it says in five seconds what to do first and why (p17) | agreed, 24 December 2026, as the book has it |
| P038 | Follow one material month by month in the Material Plan | Planner | R006, R007, R010, R011 | For each month: demand, allocated stock, incoming, the gap of that month alone, closing balance. For each delivery what is open apart from what orders take. A late delivery stays in sight when nothing dated comes (p11, p18) | agreed, 24 December 2026, as the book has it |
| P039 | See in the Shortage Analysis every material that needs something, on one line | Planner, purchasing | R010, R019, R035 | One row for each code and unit, with the quantity of each action, the earliest affected start and the orders, each once. A product group or a SEC item chooses the rows; the page says that the quantities are those of the whole plant (p18). The Excel file is that of page 20 | agreed, 24 December 2026, as the book has it |

The tasks look after the promises both ways: each line has a task that names it, and T071 holds the whole against them.

## Piece 3: periods, left out, written twice, reports

Planned on 24 December 2026; to be built after piece 2, as the specification has it (the owner, the same day). Drawings: `design.md`. Tasks T080 to T096. Four releases: periods; materials left out; written twice; reports with kept views and the rules.

| No. | A person can | For whom | Rules | Done when | State |
|---|---|---|---|---|---|
| P040 | See the balance of a material by half month and by week | Planner | R040 | The last balance of a month is the same in all three (I09) | agreed, 23 December 2026 |
| P041 | Choose the first month and how many | Planner | R041 | From a later month on, what was left or missing is carried in; no figure changes (p11, p20) | agreed, 23 December 2026 |
| P042 | Leave materials out of all of Nexus, for everybody, by code, the beginning of a code or category; every order that changes is named before the press | Whoever may publish | R042, R044 | It says who, when and why; a new code is not left out by itself (A48) | agreed, 25 December 2026 |
| P043 | See how many materials an order leaves out, find what they are in the one list, and bring them back | Everyone; taking back: whoever may publish | R042, R043 | No other page, report, file or search names one; every quantity is the same before and after (A49, I06) | agreed, 25 December 2026 |
| P044 | See which needs may be written in an order and in a reservation | Planner | R045 | A pair changes no figure (A13) | agreed, 24 December 2026, as the book has it |
| P045 | Take off what is proven to be written twice, after seeing what it changes | Whoever may publish: the owner alone today | R046 | 10 and 6 with 4 proven: 12 (A14) | agreed, 24 December 2026 |
| P046 | Undo it, and see on each figure that something was taken off | As P045 | R046 | Every figure as before, line by line | agreed, 24 December 2026: the page of the plan of piece 3 that got the yes says “you can take it back” |
| P047 | Keep a view by name, and find it on another computer | Everyone, each their own | R047 | It opens on the newest plan (p19) | agreed, 23 December 2026 |
| P048 | Send one of the first three reports: to buy, late from suppliers, readiness of orders (since T110: Purchase review, Overdue incoming, MO readiness) | Everyone | R048 | Each figure is the one of its page. The other reports of page 19 follow after piece 3 (P051) | agreed, 23 December 2026; since 24 December the first three of all |
| P049 | Group and filter a report, and get in Excel what stands on the page | Everyone | R048 | The same rows, columns and order | agreed, 23 December 2026 |
| P050 | Read the fixed rules and what the words mean | Everyone | R049 | The figures come from the calculation itself | agreed, 23 December 2026 |

## Piece 4 and the eight reports

On 24 December 2026, 18:52 in Riyadh, the owner said: “رجّع الاتنين” (bring both back). So the team with tasks and with rights for each person (p21, p22), and all eight reports of page 19, are in the plan again. They come after piece 3. No code is written before he has seen a plan and a drawing. A new account, and a right for a named person, each wait for a yes of their own.

| No. | A person can | For whom | Rules | Done when | State |
|---|---|---|---|---|---|
| P051 | Take each of the eight reports of page 19, and see the effect of the quality hold and the totals that differ | Everyone | R048, R050 to R052 | Each figure is the one of its page. Every need of an order says which share comes from stock and which from which delivery (p19) | agreed, 24 December 2026, as the book has it; plan and drawing made, to be shown |
| P052 | Have an account of one's own with the rights one needs, and no more | Everyone; giving rights: the owner | R053 to R057, R066 | Reading, publishing, exporting, leaving out, going back, closing tasks and accounts are rights of their own (p21). Nobody gets a right without the owner's yes for that person | agreed, 24 December 2026, as the book has it; plan and drawing made, to be shown |
| P053 | Give a colleague a task about an order, a material or a supplier, and see what is open | Everyone | R058 to R061, R064 | A task has one person, a day and a state, and leads back to what it is about. Closing another's task is a right of its own (p22) | agreed, 24 December 2026, as the book has it; plan and drawing made, to be shown |
| P054 | See who did what, and be told inside the application what concerns oneself | Who did what: a Super Admin (p21). Being told: everyone | R062, R063 | An upload, a going back, a left out material and a changed right each leave a line that nobody can change (p21, p22) | agreed, 24 December 2026, as the book has it; plan and drawing made, to be shown |
| P055 | Find the number a colleague was told when Nexus failed, with what failed and how often | Super Admin | R065 | No figure of the plant, no name and nothing typed stands in it | proposed |
| P056 | Look up how the common tasks are done, and how Nexus is looked after | Everyone; the second part a Super Admin | none | Somebody new does three tasks with the guide alone | proposed |
| P057 | Have one's photo, position and department at one's account | Everyone, each their own | none | A photo is small, and only who is signed in sees it | proposed |
| P058 | Do what is needed for an order, a material or a supplier from where the pointer is, go through several pages by one press, and choose what stands there | Everyone, each their own | none | It gives nothing that has no other way and no right, and writes nothing by itself | proposed |
| P060 | See on the first page whose answer frees the orders, try what several answers would free, and see week by week what is due, what can start, what comes and what runs out | Planner | R024, R040, R067 to R070 | Every name and every figure opens exactly the orders it counts; a product group changes the orders and no quantity | agreed, 25 December 2026: both views in one page, in place of the Overview of before |
| P070 | Be shown at the first sign-in where the day begins, what an order waits for, whom to call, how old the figures are and where help is | Everyone | none | It comes once by itself, ends at any moment with the person where they were, and opens again from the menu of the account | agreed, 25 December 2026, on pictures |
| P071 | Find lists and menu as one set them, at every computer | Everyone, each their own | none | What is set at one computer stands at another after the next sign-in. It is no figure of the plan, and nobody else sees it | agreed, 25 December 2026 |
| P072 | Have larger letters and more room between the rows | Everyone, each their own | none | Three sizes and two spacings, seen at once. In the largest no figure is cut on any page. Letters on paper stay as they were | agreed, 25 December 2026, on pictures |
| P073 | Rest the pointer on any figure, state, bar or name and be told what it is, where it comes from and what belongs to it, without leaving the page | Everyone | none new: it says R010 to R070 where they stand | The card has the figures of the page and works none out by a rule of its own; it covers nothing that is read; by mouse, keyboard and finger; whoever does not want it switches it off | agreed, 25 December 2026 |
| P074 | Be told the story of a page: what it asks, what happens on it now, what that means, and what there is to decide | Everyone | those of each page | Nine pages are nine chapters of one tale, from the files to the reports. Every figure in it is one that the page itself shows, and every decision opens the place where it is taken | agreed, 25 December 2026, on pictures of MO Readiness |
| P076 | Tick several rows of a list at once: see what they add up to, take a file of these alone, give one task for all of them | Everyone; the file and the task by their rights | R014 | Kilograms and pieces are never added, an unknown quantity is said and is in no sum, and in Procurement each action is added by itself | agreed, 25 December 2026, on pictures |
| P080 | See an order drawn: who gives what, for which material and which part, and where it is stuck | Planner, buyer | R024, R040 | Every material of the order is there once, with the figures of its panel; what is lit is what the panel says holds it; a press says what to do | agreed, 25 December 2026, on pictures |
| P081 | Hold two orders, two materials or two suppliers against each other | Planner, buyer, manager | R024, R040 | Every figure is the one of its own page; quantities in two units are not held against each other; what both suppliers free together counts only orders that wait for these two and nobody else | agreed, 25 December 2026, on pictures |
| P082 | See each order over the dates: its Start, when what it waits for comes, and what has no day yet | Planner, manager | R004, R022 | The orders of the list, in its order; every delivery with a day is there once; days late are those of the list | agreed, 25 December 2026, on pictures |
| P083 | See in one look which materials run short and from which week on | Planner, buyer | R040, R042, R070 | Every square is a balance the list has too; the number over a week is that of the first page | agreed, 25 December 2026, on pictures |

Tasks: T110 to T115 (P051), T116 to T127 (P052 to P057), T129 (P060). They came out of T104 and T105. Every line of pages 19, 21 and 22, and what is left out and why: `piece-4-book.md`. P054 said “Everyone” for who did what; p21 gives it to the Super Admin alone, and so does the plan. What happened to a task everyone sees, in the task.

## Later pieces

What he asked for or agreed to that is not in piece 1. Whoever plans a piece takes its lines from here; none is dropped without telling him.

3. **Reports and settings:** three reports first and the others of page 19 right after piece 3 (P051), kept views, excluded materials, the same need written twice, the rules to read, half-month and week, a range of months of one's own (p17, p20: a later first month begins with the balance before it). A kept view that holds its filters, not only its columns. A trace from a figure to its line in Odoo's file, and on to the order: a delivery has it (T072), a need does not yet (p18).
4. **The team** (P052 to P054): accounts, rights, activity, tasks and notices. The right to close any task is one of its own (“Task Manager”, 19 December). Notices inside the application only. His photo at his account, and a page of errors that happened: he had to point both out in the old one.

## Compared with the longer document (MASTER_PROMPT)

The project's instructions name it as the place to look before asking him. It was not at hand while piece 1 was built; what it asks for was taken from the list that the old Nexus kept of it (`REQUIREMENTS_MATRIX.md`, on the main branch until the first merge). Not in piece 1, and where it goes: Overview, MO Readiness, Shortage Analysis, Procurement (sections 20, 23 to 25): piece 2. Report centre, favourites, exclusions, half-months and weeks (21, 27, 33, 40 to 42 of the rules): piece 3. Roles, team tasks, activity, profile photo, error monitoring, guides for users and administrators (28 to 30, 36, 41): piece 4. Left out on purpose: Redis, Celery and Nginx (36), because one program less can fail and an upload takes seconds.
