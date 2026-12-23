# How it works

## The rules

The numbers in brackets are of the specification of 17 December 2026: C and A its rules and scenarios, p its pages. Each rule is one place in `backend/engine`.

| Rule | Example |
|---|---|
| Only orders Confirmed, In Progress or To Close ask (C10) | Six orders of 5, one in each state: 15 |
| Usable now = on hand less quality hold, once for each material and unit, never below zero (C36, C29) | 100 with 40 held: 60. −2 on hand: 0 |
| What Odoo reserved and “Free To Use” count for nothing (C15, C16) | |
| Stock and then deliveries go to the orders by start day, then by order number, never by the hour (C35) | Stock 100 for 60, 30 and 60 on one day: 60, 30, 10 |
| A delivery counts when it is Ready, from a vendor, with a code, a quantity and a unit (C27) | |
| It is usable the day after its day; from the 25th on, on the first of the next month (C19) | 21 December: 22 December. 25 December: 1 January |
| An overdue delivery without a new date covers a need, but promises no day (C45) | 12 needed, 12 overdue: 0 to buy, and the order is a data issue |
| Deliveries and the stock report's “Incoming” may differ by 0.001 (C43). More deliveries: whoever hangs on one is to check. Fewer: whoever is short, late or waits for an overdue one | |
| One state for a line: data issue, short, late, covered, ready; the order takes the most severe (p12) | |
| The balance of a month = the one before + deliveries usable in it − what its orders need. The first month also holds what is older | Pages 15 and 16 |
| Nothing is rounded before it is shown (C46) | 1.024 + 1.024 is shown as 2.05 |

Decided by the owner: the difference in both directions, six months and up to twelve (19 December); lines that miss something are marked (23 December).

Limits set while building: a quantity over 10¹² or a day outside 2000 to 2099 is refused as a slip; an upload is at most five files of 32 MB.

## The parts

`engine/` is the calculation: plain Python that knows no database and no page. `planning/` keeps the results and answers the pages. `frontend/` shows them. A worker takes an upload from a queue in the database, one at a time; there is no Redis and no Celery (a change from 19 December, in the plan).

One upload is a *batch*: its files, its findings and every result, written in one go and never changed. `Site` holds which one is in use and its *revision*. Every answer names its revision; a request for another one is refused, and the page reads again.

## What protects it

- Everything needs a sign-in but the sign-in itself and the health answer. Changing the plan needs the right to publish.
- The session is kept as a digest: a copy of the database signs nobody in. It lasts eight hours. Too many wrong passwords wait a quarter of an hour.
- The container runs without rights of its own, with a disk it cannot write; only the application is on the network of the proxy.
- Files are read in memory, by what is in them; formulas and errors in cells are refused; text in the Excel file is written as text.
- Backups are encrypted. Without the key nobody opens one, the owner included.
