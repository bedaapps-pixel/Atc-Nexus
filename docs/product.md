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
| P007 | The Materials page: what runs short, from which month, what to do | Planner | R010, R019 | Opens on what runs short, the first short month first, then what most orders wait for. One balance for each month. Six months, up to twelve | built, December 2026 |
| P008 | Every figure explains itself | Planner | R004, R010, R011 | The panel of a material adds up: opening, needs, deliveries, balance, and to how many orders a delivery goes. The figures of the list are explained in the panel, not in the list; the row of Odoo's file is named for what was found wrong, not for each figure (**not in piece 1**) | built, December 2026 |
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

## Piece 2: orders, buying, today

Planned on 24 December 2026; the owner said yes the same day, 17:19 in Riyadh. Drawings: `design.md`. Tasks: `tasks/README.md`. Four releases: Orders; Buying; Today; then Excel, material that changes hands and search.

| No. | A person can | For whom | Rules | Done when | State |
|---|---|---|---|---|---|
| P021 | See each open order under the one step it waits for | Planner | R020, R021, R022 | Ready, to buy, date unconfirmed, arrives late, on its way, to check, no material: each order in exactly one, and the numbers add up to all of them | agreed, 24 December 2026 |
| P022 | Find an order by number, product, sales line, SEC item, component, start, product group, state, what holds it | Planner | R014, R028 | The filters change which rows are seen and no figure in them. Those one answer would free can be shown alone | agreed, 24 December 2026 |
| P023 | Open an order and read what holds it, what to do and until when, also for the parts made for it | Planner | R012, R023, R029, R030 | Each component adds up: from stock, late, dated, missing. Where no day can be promised it says why | agreed, 24 December 2026 |
| P024 | See which orders could start if a blocked order let its material go | Planner | R025 | Only a view: the plan before and after is the same | agreed, 24 December 2026 |
| P025 | Compare: what happens to both orders, and to every other, if one gives material to the other | Planner | R026 | Scenario A43 of the specification, to the digit | agreed, 24 December 2026 |
| P026 | See whom to call first, what to ask, and copy the message | Planner, purchasing | R023, R024, R027, R029, R031 | First whoever lets the most orders start. The message names each purchase order, quantity and day. Every late delivery is asked about, those that orders wait for first | agreed, 24 December 2026 |
| P027 | See what nobody has ordered, how much and by when, and copy the request | Purchasing | R012, R030 | The same quantity as on the Materials page | agreed, 24 December 2026 |
| P028 | See which stock on quality hold would help orders | Planner | R002, R019 | The hold is asked about before buying, and never counted | agreed, 24 December 2026 |
| P029 | Say why a ready order has not started, for one or many at once | Whoever may publish | R028, R032 | The reason stays over later uploads. Two people at once lose nothing | agreed, 24 December 2026 |
| P030 | Take each new list as an Excel file | Everyone | R014, R015 | The rows and the order of the screen, with the day of the files, the plan and the filter | agreed, 24 December 2026 |
| P031 | Find an order, a sales line, a purchase order, a supplier or a SEC item with Ctrl K, and go from material to order to supplier and back | Everyone | | Three steps there and three back, each as it was left | agreed, 24 December 2026 |
| P032 | Go on with the plans that are there | Planner | R020 | Plans published before get their steps by themselves, without a new upload | agreed, 24 December 2026 |
| P033 | Work with it at the size of the plant | Everyone | | Every page opens in under five seconds with 9,000 orders, on a desk and on a phone, light and dark | agreed, 24 December 2026 |
| P035 | Read on Materials what the comparison with the specification found missing: older need under its own month, the orders a delivery goes to with their quantities, transfer and row, the first start affected | Planner | R004, R007 | Scenario A42, to the digit; no figure of the page changes | agreed, 24 December 2026 |
| P036 | See in a chart how many orders are ready and what the others are, by product group, and open the orders of a bar | Everyone | R009, R018 | The five states of page 12 and “no material lines” add up to the open orders of the period; the group changes the chart and its export alone (p17) | agreed, 24 December 2026, as the book has it |
| P037 | Have files with an earlier day refused, and see the day plainly before publishing | Whoever may publish | none of its own | The same files too; the message says what to do when the day in use is wrong (p5) | agreed, 24 December 2026, as the book has it |
| P034 | Open Today and know where to begin | Planner | R024, R027, R028 | Someone who did not build it says in five seconds what to do first and why | agreed, 24 December 2026 |

The tasks look after the promises both ways: each line has a task that names it, and T071 holds the whole against them.

## Piece 3: periods, left out, written twice, reports

Planned on 24 December 2026; to be built after piece 2, as the specification has it (the owner, the same day). Drawings: `design.md`. Tasks T080 to T096. Four releases: periods; materials left out; written twice; reports with kept views and the rules.

| No. | A person can | For whom | Rules | Done when | State |
|---|---|---|---|---|---|
| P040 | See the balance of a material by half month and by week | Planner | R040 | The last balance of a month is the same in all three (I09) | agreed, 23 December 2026 |
| P041 | Choose the first month and how many | Planner | R041 | From a later month on, what was left or missing is carried in; no figure changes (p11, p20) | agreed, 23 December 2026 |
| P042 | Leave materials out of the alerts, for everybody, by code, the beginning of a code or category | Whoever may publish | R042, R044 | It says who, when and why; a new code is not left out by itself (A48) | agreed, 23 December 2026 |
| P043 | See what is left out wherever it changes a judgement, and take it back in | Everyone; taking back: whoever may publish | R042, R043 | Every quantity is the same before, between and after (A49, I06) | agreed, 23 December 2026 |
| P044 | See which needs may be written in an order and in a reservation | Planner | R045 | A pair changes no figure (A13) | agreed, 24 December 2026, as the book has it |
| P045 | Take off what is proven to be written twice, after seeing what it changes | Whoever may publish: the owner alone today | R046 | 10 and 6 with 4 proven: 12 (A14) | agreed, 24 December 2026 |
| P046 | Undo it, and see on each figure that something was taken off | As P045 | R046 | Every figure as before, line by line | assumed |
| P047 | Keep a view by name, and find it on another computer | Everyone, each their own | R047 | It opens on the newest plan (p19) | agreed, 23 December 2026 |
| P048 | Send one of three reports: to buy, late from suppliers, readiness of orders | Everyone | R048 | Each figure is the one of its page | agreed, 23 December 2026 |
| P049 | Group and filter a report, and get in Excel what stands on the page | Everyone | R048 | The same rows, columns and order | agreed, 23 December 2026 |
| P050 | Read the fixed rules and what the words mean | Everyone | R049 | The figures come from the calculation itself | agreed, 23 December 2026 |

## Later pieces

What he asked for or agreed to that is not in piece 1. Whoever plans a piece takes its lines from here; none is dropped without telling him.

3. **Reports and settings:** three reports first, kept views, excluded materials, the same need written twice, the rules to read, half-month and week, a range of months of one's own (p17, p20: a later first month begins with the balance before it). A kept view that holds its filters, not only its columns. A trace from a figure to its line in Odoo's file, and on to the order.
4. **The team:** accounts, rights, activity, tasks and notices, when someone besides the owner uses it. The right to close any task is one of its own (“Task Manager”, 19 December). Notices inside the application only. His photo at his account, and a page of errors that happened: he had to point both out in the old one.

## Compared with the longer document (MASTER_PROMPT)

The project's instructions name it as the place to look before asking him. It was not at hand while piece 1 was built; what it asks for was taken from the list that the old Nexus kept of it (`REQUIREMENTS_MATRIX.md`, on the main branch until the first merge). Not in piece 1, and where it goes: Dashboard, order readiness, shortage analysis, buying (sections 20, 23 to 25): piece 2. Report centre, favourites, exclusions, half-months and weeks (21, 27, 33, 40 to 42 of the rules): piece 3. Roles, team tasks, activity, profile photo, error monitoring, guides for users and administrators (28 to 30, 36, 41): piece 4. Left out on purpose: Redis, Celery and Nginx (36), because one program less can fail and an upload takes seconds.
