# Compared with the results of the old Nexus

On the plant's five files of 16 December 2026, line by line: `backend/tools/compare.py`. The files and the old results stay outside this repository, so what differs is described here without codes. Everything the old results hold is compared: 41 kinds of figures.

| What | Compared | Different |
|---|---|---|
| Orders: start, state in Odoo, state, ready date, days late, waits for a date, how many materials are not in stock, SEC item and where it comes from, group | 9,231 each | 0 |
| Order lines: code, unit, start, needed, from stock, overdue, dated, not covered, state | 111,153 each | 0 |
| 1,669 materials: on hand, opening, deliveries, overdue, the control of the stock report | 1,669 each | 0 |
| The same: hold | 1,669 | 2 |
| Months: opening, needs, backlog, balance, shortage | 10,014 each | 0 |
| Months: deliveries dated, overdue, moved to the next month | 10,014 each | 6 each, one material |
| To buy; to bring forward; to confirm; to check | 330; 65; 271; 24 | 0 |
| Holds to review | 30 | 1 |
| Deliveries that come too late: the first order they are late for | 72 | 0 |
| The same: the day to ask for | 72 | 46 |

| Difference | The rule that decides |
|---|---|
| Two materials that have a fault: the old said 0 on hold, the new says that it is not known | A40: zero and unknown are not the same |
| One of them stands in the stock file in another unit than in the orders: its deliveries were 0, and are now not known. Its state, “to check”, is the same in both | A40 |
| One hold to review that the old did not list. The material is short, its deliveries and the stock report differ, so there is no advice to buy | Page 14: a hold “with buying … exposure merits review”. What waits is the advice to buy and to hurry, not the look at the hold |
| 46 days to ask for that had passed already on the day of the files. The old named them, the new says “as soon as possible” | Page 14: “Never present a past target as a future promise” |
| 1,688 order lines that only the new one has, every one of quantity zero | Page 17: a zero line is kept and shown, and asks for nothing |

Not compared, because the old results do not hold it in the same form: the words of the reasons.

Two differences were found only when the comparison was widened, and put right: the order that is short and also waits for a date (33 orders, T036), and the overdue delivery that no order needs (67 materials, T036). Before that, the figure at “Review hold” (T034). The first comparison said “0 differences” and did not name what it had left out.

The files of 16 December hold no difficult cases of some rules. Those are held by the scenarios in [tests.md](tests.md).

## How long it takes (P12)

With the same files, on the computer it was built on: from the upload to the preview 7 to 9 seconds; the list of all materials 0.2 s the first time and 0.01 s after that; one material 0.05 s; the Excel file 0.06 s. On the plant's server: not measured yet.
