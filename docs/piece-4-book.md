# Pages 19, 21 and 22, line by line

Written on 24 December 2026 with the plan of the eight reports and the team. The words are ours; the book itself is private. “Is there” means that the application does it today.

## Page 19: reports

| What the page asks | Where |
|---|---|
| Keep the eight shipped outputs, complete the views that are missing, all from one calculation | T110 to T113; R048 |
| Use a ready-made choice where it meets the need | QC hold impact and Verify supply are views of Procurement meeting, not reports nine and ten: T113 |
| shortages: material and unit, the months of p20, actions, first affected date | T110 |
| mo: active order with product, sales line, SEC, group, Start, readiness, day it can start, blocked lines, source | T089, in the frame of T110. “Source” is the row of the orders file |
| requirements: component, need, stock used, gap at Start, uncovered, PO, status, source; no row twice | T111; R050 |
| projection: material, unit, month; stock of the day, backlog, demand, deliveries, what was given out by timing, gap, closing | T112; R051 |
| procurement: action line with PO, supplier, origin, item, both quantities, dates, need, days, affected orders | T113 |
| overdue: lines past their day; first date, open, what is counted of it, age | T089, in the frame of T110 |
| expedite: dated lines that come too late, the part to bring forward, target day | T113 |
| purchase: what is left to buy by material and unit; no supplier until there is an order | T089, in the frame of T110 |
| Explorer: Material Requirements and Forecast | Is there as Material Explorer; its rows by month: T112 |
| Reports: Monthly Shortages, Procurement Meeting, QC Hold Impact | T110, T113 |
| Procurement: Expedite Delivery, Overdue Incoming, Purchase Review, Verify Supply | On the page Procurement today (T055, T062, T063); as reports T089, T113 |
| The two views on quality hold and on totals that differ are accepted by themselves | T113, T115: by a person, a line each in `tests.md` |
| Columns, order, groups and filters kept for each person and report | T088, T114; R047 |
| Opens on the newest approved plan | T088, T114 |
| A preview, and which version the file was made from | T114: the table is the preview. File and activity name the plan: T110 |
| No designer for any report one likes | **Left out, because the page leaves it out** |

## Page 21: identity, rights, record

| What the page asks | Where |
|---|---|
| Named local accounts, nobody signs up by themselves | Is there; making them in the application: T118 |
| The first Super Admin is made on the machine | Is there: `manage.py account`; from T118 on it leaves a line in the activity |
| A temporary password is changed at the first sign-in; one's own change; a reset by an administrator | The first two are there; the reset T118 |
| Closing without losing tasks or history | T118; R056 |
| The server decides at each request | T117; R054 |
| Look and analyse: all three roles | T117 |
| Take part in tasks: all three | T117, T121 |
| Excel: Super Admin and Engineer; Viewer if given | T117, T116 for whoever has an account today (R057) |
| Review and publish: Super Admin; Engineer if given | T117, after the owner's yes (R066) |
| Exclusions: Super Admin; Engineer if given | T117 with T084, after the owner's yes (R066) |
| Bring back a plan; accounts and settings; activity: Super Admin alone | T117, T118, T120 |
| Change the rules of the calculation: nobody | R049; there is no address for it |
| Profile: full name, user name, role, open or closed, last sign-in, rights by name | T118, T119 |
| Position, department, e-mail, photo (only proposed there) | T118, T119; all may stay empty |
| The last administrator is protected | T118; R055 |
| Having a task makes nobody an administrator | T121; R058 |
| Only digests of passwords and sessions | Is there; T118 keeps it |
| Sessions end at a reset, a closing, a sign-out | Sign-out and one's own new password are there; the others T118 |
| Eight hours | Is there |
| Limits on tries, private storage, changes only from the page itself | Is there (`system.md`, “What protects it”); limits for accounts T118, for errors T125 |
| No secrets in records, files, packages of a release | Is there for files and releases; activity T120, errors T125 |
| Actor, time, action, result, target for sign-in, accounts, rights, uploads, going back, exclusions, settings, files | T120; R062. Uploads, going back and files are written today, without a result |
| The record outlives going back | Is there, and held by the database from T116 on |
| The pilot has one flag for publishing; build the whole table | T117 |

Added by us to the table of rights, since Nexus has something there that the page does not name: writing reasons, taking off what is written twice, managing every task (p22 names the manager and not how one becomes it).

## Page 22: team tasks and settings

| What the page asks | Where |
|---|---|
| Independent of the calculation; a task never changes a delivery, a stock, a day | T121; R061, D022 |
| Create: any member, a title, words if one likes, one person; who and when are kept | T121, T122 |
| Everyone sees team tasks and writes, signed and with the time; no clock begins again | T121; R058, R060 |
| Reassign: by the person or the manager, to somebody else; the turn before is closed and written down; the same person again changes nothing | T121; R060 |
| Complete: by the person or the manager; both clocks stop; the manager may act on every task | T121; R058, R059 |
| Bringing back a plan leaves tasks, people, words and history | T116, T121; R061 |
| Two at once: a version is compared, and the page says that it was renewed | T121, T122 |
| Days of the calendar in Riyadh, and the example with four dates | T121; R059, the example as a test |
| My tasks, Team tasks, Completed, with title, person, days, last update, state | T122 |
| One task: who gave it, words, the whole signed history, handovers, day of completion | T122 |
| The fixed rules only to be read | T091; R049 |
| Appearance and kept reports are personal | Is there; T088 |
| Shared settings and exclusions need a right; changes are written down | T084, T117, T120 |
| Agree on the name of the manager before it goes out | **Asked of the owner** (question 2 of the plan). Until he answers, only he can |
| Try handing over before an account is closed | T118 does both in one step; T127 tries it |

## Beside the book

From what the owner asked for earlier (`product.md`, Later pieces): the photo (T118), errors that happened (T125), guides (T126), the right “Task Manager” by itself (`tasks_all`, T117), notices inside the application (T124). From us, small: a day a task is wanted by, and what the task is about, with what the plan said of it then and says now (T121).

## Left out, and why

| What | Why |
|---|---|
| E-mail, messages to a telephone, anything sent out of Nexus | It was agreed that Nexus sends nothing. It would need a service, a cost and a yes |
| Signing up by oneself; a password by e-mail when it is forgotten | p21 rules out the first; the second would send something. A Super Admin gives a new one |
| A designer for reports | p19 rules it out |
| Changing the rules of the calculation | p21: nobody |
| Roles put together on a page | Three roles and single rights are what p21 has; D023 |
| Opening a completed task again, deleting a task, changing what was written | The page knows none of the three, and the clocks and the history would no longer be true. A new task can be given, a second line written |
| Several people on one task | p22: one current owner |
| A task that completes itself when the plan no longer shows the trouble | Nothing is approved by the program by itself. The task says what changed; a person completes it |
| Reading the activity for everyone | p21: Super Admin alone |
