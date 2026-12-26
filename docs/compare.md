# Compared with the results of the old Nexus

On the plant's own five files, line by line: `backend/tools/compare.py`. The files, the old results and every count of them stay outside this repository. Everything the old results hold is compared, 41 kinds of figures: the orders with their state and dates, each line of an order, the figures of each material, each month, what to buy, to bring forward, to confirm and to check, the holds and the deliveries that come too late.

No difference without a reason. The kinds that remained, and the rule that decides:

| Difference | The rule that decides |
|---|---|
| A material with a fault: the old said 0 on hold, the new says that it is not known | A40: zero and unknown are not the same |
| A material that stands in the stock file in another unit than in the orders: its deliveries were 0, and are now not known. Its state, “to check”, is the same in both | A40 |
| A hold to review that the old did not list: the material is short, and its deliveries and the stock report differ, so there is no advice to buy | Page 14. What waits is the advice to buy and to hurry, not the look at the hold |
| Days to ask for that had passed already on the day of the files. The old named them, the new says “as soon as possible” | Page 14 |
| Order lines that only the new one has, every one of quantity zero | Page 17: a zero line is kept and shown, and asks for nothing |

Not compared, because the old results do not hold it in the same form: the words of the reasons.

Two differences were found only when the comparison was widened, and put right (T036): the order that is short and also waits for a date, and the overdue delivery that no order needs.

Those files hold no difficult cases of some rules. Those are held by the scenarios in [tests.md](tests.md).
