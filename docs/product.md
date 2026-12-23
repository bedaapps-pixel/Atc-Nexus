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
| P8 | Every figure explains itself | The panel of a material adds up: opening, needs, deliveries, balance, and which delivery serves which order |
| P9 | The list in Excel | The rows and the order of the screen, in the columns of page 20, with notes that say of which day and which plan. Text stays text |
| P10 | Sign in with an account of one's own | A temporary password opens only the change of it. A person reads, unless given the right to publish. A closed account is out at once |
| P11 | It says when the data is old | After more than four days |
| P12 | Opens fast | Under five seconds with the plant's own files |
| P13 | The owner's wishes for the look | No navy, no bar on top at a desk, no title over the page, search by shortcut, the whole width for the table, light or dark throughout, the name “Nexus” alone |
| P14 | Works on a phone | The month and what to do stand beside the code without moving sideways |
| P16 | Whoever opens it knows what is short without anyone explaining (plan, “What it is for”) | The owner opens it with his own figures and says it. No test can say this for him |
| P17 | The words of the pages in one place, so that Arabic can be added | **In part.** States, actions, faults and findings are in `words.ts`; the sentences stand in the pages. Before the first Arabic page |
| P18 | Two or three drawings of the page before it is built | **Not kept.** He sees the page itself, with a choice of looks, before he is asked to publish |
| P19 | Pictures with his own figures, then one question: publish? | They are made outside this repository, since the figures are the plant's |
| P15 | Releases itself after the owner's yes, and can go back | `release.md` |

The words of the pages are English, as in the specification.

## Later pieces

2. **Orders and suppliers:** ready, blocked and by what; what to buy, bring forward, confirm; the comparison “if this order gave up its material”; the page Today; a message for the supplier to copy. Also the four changes to the calculation that the owner chose on 23 December, after he has seen the difference.
3. **Reports and settings:** three reports first, kept views, excluded materials, the same need written twice, the rules to read, half-month and week.
4. **The team:** accounts, rights, activity, tasks and notices, when someone besides the owner uses it.
