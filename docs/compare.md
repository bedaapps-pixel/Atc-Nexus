# Compared with the results of the old Nexus

On the plant's five files of 16 December 2026, line by line: `backend/tools/compare.py`. The files and the old results stay outside this repository, so what differs is described here without codes.

| What | Compared | Different |
|---|---|---|
| Orders: state, ready date, days late, SEC item, group | 9,231 each | 0 |
| Order lines: needed, from stock, overdue, dated, not covered, state | 111,153 each | 0 |
| Months of 1,669 materials: needs, backlog, balance, shortage | 10,014 each | 0 |
| Months: deliveries, dated and overdue | 10,014 each | 6 each, one material |
| To buy; to bring forward; to confirm; to check | 330; 65; 204; 24 | 0 |
| Holds to review | 30 | 1 |

| Difference | The rule that decides |
|---|---|
| One material that the stock file has in another unit than the orders: the old said 0 deliveries, the new says that they are not known | A40: zero and unknown are not the same. Its state, “to check”, is the same in both |
| One hold to review that the old did not list. The material is short, its deliveries and the stock report differ, so there is no advice to buy | Page 14: a hold “with buying … exposure merits review”. What waits is the advice to buy and to hurry, not the look at the hold |

The old results of the files 16 December hold no difficult cases of some rules. Those are held by the scenarios in [tests.md](tests.md).

Found by comparing the last three actions, which the first comparison had left out: the figure at “Review hold” was all that is held, and not what of it would cover the shortage. Put right in T034.
