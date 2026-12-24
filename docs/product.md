# What Nexus does

For one planner at first (the owner's answer 1, 23 December 2026). It reads the Odoo exports of the plant and says which material runs short, when, and what to do. It writes nothing into Odoo, makes no purchase order, plans no machines or people, and moves no material from one order to another by itself.

The plan the owner said yes to on 23 December 2026 has four pieces. Each line below is a promise of that plan; `tests.md` says how each is tested.

## Piece 1: materials (this one)

| Line | Promise | Done when |
|---|---|---|
| P1 | Upload the four Odoo files, and a fifth when the classification changed | The files are known by what is in them. What cannot be trusted is refused, all of it at once, with the file and the row |
| P2 | A line without a quantity, unit or start is marked and the rest goes on | Its order is a data issue, its material says that something could not be read. A missing column, a day or number badly written, or a hold file without a code stops the upload |
| P3 | Look before publishing | The preview says what changes against the plan in use. It shows what was found in the new files, with their lines. It waits an hour |
| P4 | A bad file never takes the place of the plan in use | After every refusal the same plan is on the pages |
| P5 | Go back to an earlier plan | Ten are kept, and any of them can be used again. Whoever has the right to publish can publish the upload of another; page 5 binds it to its user, which matters only with a second person (piece 4) |
| P6 | The whole calculation, on every line of the files | Pages 15, 16 and 41 of the specification come out to the digit. Every difference from the results of the old Nexus has its reason and its page |
| P7 | The Materials page: what runs short, from which month, what to do | Opens on what runs short, the first short month first, then what most orders wait for. One balance for each month. Six months, up to twelve |
| P8 | Every figure explains itself | The panel of a material adds up: opening, needs, deliveries, balance, and to how many orders a delivery goes. The figures of the list are explained in the panel, not in the list; the row of Odoo's file is named for what was found wrong, not for each figure (**not in piece 1**) |
| P20 | What is not certain says so | A month that is not below zero only because it counts a late delivery without a new date has “if it comes” under its balance. A month that is short with it, or enough without it, does not; “Confirm delivery” names the delivery there |
| P9 | The list in Excel | The rows and the order of the screen, in the columns of page 20, with notes that say of which day and which plan. Text stays text |
| P10 | Sign in with an account of one's own | A temporary password opens only the change of it. A person reads, unless given the right to publish. A closed account is out at once |
| P11 | It says when the data is old | After more than four days, with the way to the upload. The person says of which day the files are; nothing is filled in |
| P12 | Opens fast | Under five seconds with the plant's own files |
| P13 | The owner's wishes for the look | No navy, no bar on top at a desk, no title over the page, search by shortcut, the whole width for the table, light or dark throughout, the name “Nexus” alone |
| P14 | Works on a phone | The month and what to do stand beside the code without moving sideways |
| P16 | Whoever opens it knows what is short without anyone explaining (plan, “What it is for”) | The owner opens it with his own figures and says it. No test can say this for him |
| P17 | The words of the pages in one place, so that Arabic can be added | **In part.** States, actions, faults and findings are in `words.ts`; the sentences stand in the pages. Before the first Arabic page |
| P18 | Two or three drawings of the page before it is built | **Not kept before building.** He saw the page itself with his own figures and three looks, and chose the first, Hadi’s, on 23 December |
| P19 | Pictures with his own figures, then one question: publish? | A preview he can press, private to him, since the figures are the plant's. The question comes after it |
| P15 | Releases itself when a finished piece is merged, without waiting for the owner's yes (the owner's own decision of 24 December, `hadi.md`; how far it is: `release.md`), and can go back | `release.md` |

The words of the pages are English, as in the specification.

## Later pieces

What he asked for or agreed to that is not in piece 1. Whoever plans a piece takes its lines from here; none is dropped without telling him.

2. **Orders and suppliers:** ready, blocked and by what; what to buy, bring forward, confirm; the comparison “if this order gave up its material”; the page Today; a message for the supplier to copy. Also the four changes to the calculation that the owner chose on 23 December, after he has seen the difference.
   - The four changes: a state of its own for “the day of the supplier is not confirmed”, and an order takes the first state that is true of: data, to buy, not confirmed, late; which orders could start if a blocked one gave up its material (a view only); Today counts only late materials that orders wait for; orders whose start is more than 30 days past. How many orders each moves stands in the plan he read, not here.
   - Orders with a fault in their data, split by its cause, each with its next step. Late deliveries sorted by how many orders wait for them, so that he knows whom to call first (22 December).
   - “Is it still coming?” for a delivery more than 60 days late: a question, and no change to the calculation (his answer to question 6).
   - A final order that waits for its semi-finished part counts under the supplier of that part's material (question 4).
   - Before the first page of orders: the state of an order whose parts order has a fault of its own, and of one that is covered and late at once (`review/1-code.md`, 3 and 4). Plans kept until then hold the old states and are worked out again, or say so.
   - The question before an order is shown as blocked by a hold; copy buttons for codes.
   - The seven pages he agreed to, in the order of his day: Data, Materials, Today, Orders, Buying and suppliers, Reports, Follow-up; settings by themselves.
3. **Reports and settings:** three reports first, kept views, excluded materials, the same need written twice, the rules to read, half-month and week. A kept view that holds its filters, not only its columns. A trace from a figure to its line in Odoo's file, and on to the order.
4. **The team:** accounts, rights, activity, tasks and notices, when someone besides the owner uses it. The right to close any task is one of its own (“Task Manager”, 19 December). Notices inside the application only. His photo at his account, and a page of errors that happened: he had to point both out in the old one.

## Compared with the longer document (MASTER_PROMPT)

The project's instructions name it as the place to look before asking him. It was not at hand while piece 1 was built; what it asks for was taken from the list that the old Nexus kept of it (`REQUIREMENTS_MATRIX.md`, on the main branch until the first merge). Not in piece 1, and where it goes: Dashboard, order readiness, shortage analysis, buying (sections 20, 23 to 25): piece 2. Report centre, favourites, exclusions, half-months and weeks (21, 27, 33, 40 to 42 of the rules): piece 3. Roles, team tasks, activity, profile photo, error monitoring, guides for users and administrators (28 to 30, 36, 41): piece 4. Left out on purpose: Redis, Celery and Nginx (36), because one program less can fail and an upload takes seconds.
