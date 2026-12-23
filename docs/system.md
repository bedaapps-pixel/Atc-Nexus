# How it works

## The rules

The numbers in brackets are of the specification of 17 December 2026: C and A its rules and scenarios, p its pages. Each rule is one place in `backend/engine`.

| No. | Rule | Example |
|---|---|---|
| R001 | Only orders Confirmed, In Progress or To Close ask (C10) | Six orders of 5, one in each state: 15 |
| R002 | Usable now = on hand less quality hold, once for each material and unit, never below zero (C36, C29) | 100 with 40 held: 60. −2 on hand: 0 |
| R003 | What Odoo reserved and “Free To Use” count for nothing (C15, C16) | 10 on hand, 2 “Free To Use”: 10 can be used |
| R004 | Stock and then deliveries go to the orders by start day, then by order number, never by the hour (C35) | Stock 100 for 60, 30 and 60 on one day: 60, 30, 10 |
| R005 | A delivery counts when it is Ready, from a vendor, with a code, a quantity and a unit (C27) | Draft 10, Ready 5, Ready without a code 20: 5 |
| R006 | It is usable the day after its day; from the 25th on, on the first of the next month (C19) | 21 December: 22 December. 25 December: 1 January |
| R007 | An overdue delivery without a new date covers a need, but promises no day (C45) | 12 needed, 12 overdue: 0 to buy, and the order is a data issue |
| R008 | Deliveries and the stock report's “Incoming” may differ by 0.001 (C43). More deliveries: whoever hangs on one is to check. Fewer: whoever is short, late or waits for an overdue one | Deliveries 10, stock report 9.9995: the same. 9.998: differs |
| R009 | One state for a line: data issue, short, late, covered, ready; the order takes the most severe (p12) | An order with one line in stock and one not covered: short |
| R010 | The balance of a month = the one before + deliveries usable in it − what its orders need. The first month also holds what is older | Pages 15 and 16 |
| R011 | Four measures of what is missing (p11), all given: at the Start of the order, at the end of the month for its own orders, the balance carried on, and what no delivery covers | Stock 2 left of 10, 7 needed, 5 usable two days later: 5, 0, 0, 0 |
| R012 | The day to ask a supplier for is the last one that is usable by the Start, never before today (p14) | Start 5 December: 4 December. Read on the 5th: “as soon as possible” |
| R013 | Every overdue delivery is asked about, also one that no order needs yet (p14) | Stock 10 for 10 needed, 4 overdue: enough, and still “Confirm delivery” |
| R014 | What cannot be known is a dash, never 0 (A40): the balance of a material whose lines cannot be read, the shares of a line whose material has a fault | One order line without a quantity: need —, balance —, and not 0 and 5 |
| R015 | Nothing is rounded before it is shown (C46) | 1.024 + 1.024 is shown as 2.05 |

Decided by the owner: the difference in both directions, six months and up to twelve (19 December); lines that miss something are marked (23 December).

Limits set while building: a quantity over 10¹² or a day outside 2000 to 2099 is refused as a slip; an upload is at most five files of 32 MB.

## The decisions

| No. | Decided | Why | Looked at too | State |
|---|---|---|---|---|
| D001 | Python 3.13 for the calculation, by itself, away from pages and database | It is tried on the worked examples alone, and every page and file reads the same result | The calculation in the database: hard to try | Agreed, 23 December, in the plan |
| D002 | Django 5.2 (long support), PostgreSQL 16 | Agreed on 19 December; the server runs it already. One upload is saved whole or not at all, and that is what a database like this is for | | Agreed |
| D003 | No Redis, no Celery. The queue is the table of uploads, and one worker takes from it | An upload is worked out in under ten seconds. Two programs less that can fail | Redis and Celery, as on 19 December | Agreed, in the plan |
| D004 | The plan in use never changes: an upload is written once, and `Site` points to one of them | Going back is moving the pointer. Two people never read a half of each | Changing the rows in place | Agreed: page 5 |
| D005 | Quantities are exact decimals from the file to the page: `Decimal` and `numeric(40,20)` | 0.1 + 0.2 is 0.3, and nothing is rounded before it is shown (R015) | Floating numbers | Page 17 |
| D006 | React 19 with `hadi-ui` 0.10.2, served by the same program | The library of the owner's other applications. One address, one sign-in, one image | A second server for the pages | Agreed |
| D007 | The session stands in the database as a digest, eight hours; passwords as Django keeps them | A copy of the database signs nobody in | Tokens in the browser: cannot be ended from here | Page 21 |
| D008 | The files stay in the database, beside what was worked out from them | One backup holds all of it, and an old plan can be worked out again | A folder: a second thing to back up and to lose | Assumed; ten plans of about 5 MB |
| D009 | The server fetches a new version; nobody reaches into it | No key exists that opens the server | A key for the release from outside, as the plan said | Built so on 23 December; the owner is told |
| D010 | English pages | The specification is in English | Arabic beside it: later | Agreed, in the plan |

## The parts

Three drawings, from far to near. They are text, and change with the code.

**Who speaks to it.** Nothing goes back into Odoo.

```mermaid
flowchart LR
  odoo[/Odoo/] -- "a person exports four files, a fifth when the classification changed" --> planner([Planner])
  planner -- "uploads, looks, publishes" --> nexus[Nexus]
  nexus -- "what runs short, when, what to do" --> planner
  nexus -- "Excel file" --> planner
  planner -- "asks for a new day, buys" --> supplier([Suppliers, purchasing])
```

**What runs.** Four containers, one of them for a moment only.

```mermaid
flowchart LR
  browser([Browser]) -- https --> traefik[Traefik of the server]
  traefik --> app["app: answers, and serves the pages"]
  app -- "reads the plan in use, writes the upload" --> db[("db: PostgreSQL 16")]
  worker["worker: takes one upload at a time"] -- "files in, results out" --> db
  prepare["prepare: brings the tables up to date, then ends"] --> db
  github[/"GitHub: branch live"/] -- "looked at every minute" --> clock["the server's clock: scripts/follow.sh"]
  clock -- "backs up, builds, starts, puts back" --> app
  clock --> worker
```

**The parts inside**, and who asks whom. The arrows only go down: `engine` knows neither the database nor the pages.

```mermaid
flowchart TB
  pages["frontend/src: pages, panel, words"] -- "/api/…" --> views["views: who asks, may they, is the input right"]
  views --> web["web: errors, address, tries, headers"]
  views --> excel["excel: the file"]
  views --> store
  jobs["jobs: the queue, one upload from start to end, the clean-up"] --> store["store: writes a plan at once, reads what a page shows"]
  jobs --> workbooks["engine/workbooks: reads and refuses the files"]
  jobs --> allocate["engine/allocate: who gets what"]
  excel --> store
  store --> advice["engine/advice: what to do"]
  advice --> months["engine/months: month by month"]
  allocate --> readiness["engine/readiness: the state of a line and an order"]
  months --> rules["engine/rules: each fixed rule once"]
  readiness --> rules
  allocate --> rules
  workbooks --> rules
  store --> db[("tables: models")]
```

```
backend/engine/      the calculation: plain Python, tried on the worked examples
backend/planning/    tables, the queue, the answers to the pages, the Excel file
backend/nexus/       settings, all of them from the environment, and the addresses
backend/tests/       test_acceptance (the calculation), test_server (the road of an upload), make (made-up data)
backend/tools/       compare (against the old results), sample (made-up files)
frontend/src/        App (frame, door, search), pages/, words.ts, api.ts (everything that is asked of the server)
frontend/e2e/        the browser test
scripts/             release, follow, backup, restore, and a try-… for each that proves it
docs/                this
```

## The data

One upload is a *batch*: its files, its findings and every result, written in one go and never changed. `Site` is one row that says which batch is in use; its *revision* grows with every change. Every answer names its revision; a request for another one is refused, and the page reads again.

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
  NEED ||--o{ TAKE : "gets"
  RECEIPT ||--o{ TAKE : "gives"

  USER {
    int id PK
    string username UK
    bool is_superuser "may publish"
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
    int published_by_id FK
    datetime published_at
    int compared_with "the revision its preview speaks of"
    json summary
    json problems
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
    date start
    string status
    json reasons
    date ready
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
    date scheduled
    date usable
    bool overdue
    bool counted
    string why_not
    decimal qty
    decimal left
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
    int row
  }
```

Two tables stand by themselves: `SignInTry` (name, address, when: kept a day, for the count of wrong passwords) and `Event` (who did what, when: never deleted). Django keeps the sessions in one more.

Why the ties are so:

- **A need belongs to one order and one material.** What an order misses is the sum of its needs; what a material misses is the same sum the other way.
- **A take ties one delivery to one need, with a quantity.** One delivery serves many orders and one order takes from many deliveries, so neither can hold the other. This is what lets a page say which delivery an order waits for, and nothing is given out twice.
- **A receipt may have no material:** it is a delivery that no open order asks for. It is kept, and not counted.
- The ties inside a batch go by its number and the row in the file. The program writes them all at once and never changes them, so **the database itself does not watch these ties**, which would cost most of the time of an upload; that every need adds up and no delivery is used twice is held by tests.
- `months`, `status`, `left` and `summary` can be worked out from the rest. They are stored because a page would otherwise take seconds.

| What | Unique | May be empty | Deleted |
|---|---|---|---|
| Batch | One that is not published, at most (the database holds this) | Who published, when | Refused or failed after a day, a preview after an hour, published after the ten newest; never the one in use |
| Material | Code and unit in a batch | Quantities that the files do not say: empty and not 0 | With its batch |
| Order, need, receipt | The row in its file | Start, quantity, day | With its batch |
| Event | | | Never |

## The road of an upload, and what if it stops

| Step | It stops here, or comes twice |
|---|---|
| 1. The person sends the files; the program writes them and the state `waiting`, in one go | Nothing was written. A second upload while one is worked out is refused by the database |
| 2. The worker takes it: `working` | The worker starts again and takes it up once more; after the second time it is `failed` |
| 3. It reads, works out and writes everything in one go: `ready` | Nothing of it was written |
| 4. The person looks. An hour | It is dropped, and the page says so |
| 5. Publishing: `Site` is locked, the revision compared, the pointer moved | Pressed twice: the second is told that it is gone. Another plan came between: compared again, not published |
| 6. Every open page learns of the new revision within a minute | A page that asks with the old one is told to read again |

## The protections

| What goes wrong | What stops it here |
|---|---|
| Decimals drift | D005 |
| Nobody knows who changed the plan | `Event`: who uploaded, published, went back, took a file out |
| The same files twice | Known by their content |
| Two people publish | A lock, the revision, and one upload at a time |
| A bad file takes the place of the plan | It never becomes `ready` |
| Another system is slow or calls twice | Not needed: Nexus speaks to no other system |
| Money or goods leave before the record | Not needed: it moves nothing |
| The figures drift from Odoo | They are a picture of one day, and every page says which. After four days in the colour of a warning |

## The settings

All from the environment, named in `.env.example`; nobody writes a value into this repository. Limits a person might want to change (four days, an hour, ten plans, the 25th) are in `rules.py` and `jobs.py`: a page for the rules is piece 3.

## What protects it

- Everything needs a sign-in but the sign-in itself and the health answer. Changing the plan needs the right to publish.
- The session is kept as a digest: a copy of the database signs nobody in. It lasts eight hours. Too many wrong passwords wait a quarter of an hour.
- The container runs without rights of its own, with a disk it cannot write; only the application is on the network of the proxy.
- Files are read in memory, by what is in them; formulas and errors in cells are refused; text in the Excel file is written as text.
- Backups are encrypted. Without the key nobody opens one, the owner included.
