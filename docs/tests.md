# The test sheet of piece 1

What stands here is what the builder ran. Those who did not build it wrote `check-1-figures.md` and `check-1-pages.md`: every promise and scenario, what was expected and what was seen. What they found is T035 to T041; the state after the repairs is in `docs/review`.

## Start a trial copy from nothing

With Docker, Python 3.13 and made-up data only. Nothing of the plant is needed.

```
scripts/try.sh                                   http://localhost:8010, ann / Try-Nexus-2030
pip install -r backend/requirements-dev.txt
cd backend && python -m tools.sample /tmp/samples  five made-up Odoo files of today
```

Sign in, choose a password, upload the files, publish. `python -m tools.sample FOLDER 2030-01-15` makes the files of another day. `scripts/try.sh stop` takes the copy and its data away.

Without Docker: PostgreSQL 16 with a user, password and database `nexus`, then in `backend` with `NEXUS_DEBUG=1`: `python manage.py migrate`, `… account ann --super-admin`, `… runserver`, `… work` beside it; and in `frontend` `npm ci && npm run dev`.

## What runs by itself

| Where | What | How to run it |
|---|---|---|
| `backend/tests/test_acceptance.py` | The calculation and the reading of the files | `python -m pytest` in `backend` |
| `backend/tests/test_server.py` | Sign-in, upload, publishing, Excel, refusals, against PostgreSQL | the same |
| `backend/tests/test_steps.py`, `test_steps_store.py` | What an order waits for; where that is kept, also for the plans that are there, with two workers and a stop in the middle | the same |
| `backend/tests/test_buying.py` | Procurement: each action on each delivery line, what to buy, what quality holds: the figures of the book, and the same as Materials on many made-up plans | the same |
| `backend/tests/test_overview.py` | Overview: the cards, the states, the critical materials, the late suppliers, the orders and the shortages of each month: the same as Procurement, Materials and MO Readiness on many made-up plans | the same |
| `backend/tests/test_board.py`, `frontend/src/board.test.ts` | The two views of the first page (T129): every order once, its week, its state and whose answer it waits for, against MO Readiness and against what R024 frees; the deliveries and the balances of each week against Material Explorer; the plans that are kept. The second: what is counted from it in the browser, by hand on a few orders | the same; the second with `npx vitest run src/board.test.ts` in `frontend` |
| `backend/tests/test_order.py` (`test_t131`), `frontend/src/order-map.test.ts`, `side-by-side.test.ts`, `pages/map.test.tsx`, `pages/compare.test.tsx`, `frontend/e2e/map.spec.ts` | The map of an order and two side by side (T131), on the real answers and on every made-up order: each line once with its figures, what is lit is what holds the order, no piece over another and no line behind a piece, a ring of parts ends; what two suppliers free alone is the figure of the server, from both sides the same; in a browser at 1440, 1280 and 390, light and dark, in wide letters, by keyboard and by finger | `npm run check`; `npx playwright test map` |
| `backend/tests/test_arrivals.py`, `frontend/src/dates.test.ts`, `pages/dates-views.test.tsx`, `frontend/e2e/dates.spec.ts` | Rows over dates (T140, T141), on the real answers: the rows of the list in its order, days late as the list has them, red as often as the first page counts; in a browser from 1920 to 360, light and dark, in the largest letters, by wheel, keyboard and finger, the way back, and on paper with every row | `npm run check`; `npx playwright test dates` |
| `backend/tests/test_plans.py`, `frontend/src/plans.test.ts`, `pages/plans.test.tsx`, `frontend/e2e/plans.spec.ts` | The plans that are kept (T142): every figure against `store.lines` on forty made-up plans, a plan that was taken back, an exclusion, what cannot be judged again, the file; the slider, the list of each plan, the panel; in a browser on a desk and a phone, light and dark | `npm run check`; `npx playwright test plans` |
| `frontend/src/pages/screen.test.tsx`, `frontend/e2e/screen.spec.ts` | The large screen (T143): turning, held, set up, by keys, its figures and months against those of the pages, coming back by itself after a fault at the beginning and later; in a browser as a television, a projector, a wide screen and a phone, dark and light, also with thousands of orders and long names: nothing cut, nothing over another | `npm run check`; `npx playwright test screen` |
| `backend/tests/test_dashboards.py`, `test_dashboard_cards.py`, `test_dashboard_answers.py`, `frontend/src/dashboard.test.ts`, `cards.test.ts`, `keeping.test.tsx` | My dashboard (T132): what is kept and refused, two windows at once, who may look; each ready card against its page over thirty made-up plans, each slicer against the rows it leaves; every way of arranging leaves full rows; what one look may cost; what Undo takes back; a link stands only where its page lists the very rows | the same; the last three with `npx vitest run src/dashboard.test.ts src/cards.test.ts src/keeping.test.tsx` in `frontend`; the half months, weeks and days of a month against the Start of each order, and their sum against the month (A167) |
| `backend/tests/test_lists_excel.py`, `frontend/e2e/xlsx.spec.ts` | The Excel files of MO Readiness, the readiness chart, Procurement and Material Plan: every cell against the answer of the page, the words of the pages, the figures of the book, a filter that changes no figure; and as a browser saves them | the same; the second as `nexus.spec.ts`, after it |
| `backend/tests/test_answers.py`, `frontend/src/made/answers.test.ts` | The types and the made-up answers of the pages are those of the server. The first keeps the real answers to one made-up plan, with every state, kind and cause, in `frontend/src/made/answers.ts`; `tsc` reads it as the types of `src/api`; the second holds the made-up plant against it. After a wanted change of an answer: `WRITE_ANSWERS=1 python -m pytest tests/test_answers.py` | `python -m pytest` in `backend`, then `npm run check` in `frontend` |
| `frontend/src/news.test.tsx`, `frontend/e2e/news.spec.ts`, `backend/tests/test_says_news.py` | “What’s new” (T151): to whom it comes and when, that it comes once, what an account may not use; in a browser on a desk and a phone, light and dark, in the largest letters; and that a release without an entry is refused | `npm run check`; `npx playwright test news`; `python -m pytest tests/test_says_news.py` |
| `backend/tests/test_edges.py`, `test_review.py` | Each rule on both sides of its limit; what the readers of review 1 found, each as a case | the same |
| `backend/tests/test_team_tables.py`, `conftest.py` | The tables of the team (T116): what the database itself refuses, also straight there; that the version before can write; what is written down of today's accounts; that going back, dropping and the clean-up leave every row | the same |
| `backend/tests/test_rights.py`, `frontend/src/rights.test.tsx` | Every address with every kind of account, asked without the page (T117, I08); the table of `system.md` against the code; an address without a right stops the start; a right that is taken away; the last Super Admin, also in two connections at once. And what each page offers, right by right | the same; `npm run check` |
| `backend/tests/test_accounts.py` | Accounts (T118): made, changed, closed, opened, each done and refused with its line; two people at once, one press twice, two Super Admins who close each other; sessions that end; photos with something behind them; that no answer and no line holds a password; the command at the server | the same |
| `frontend/src/pages/accounts.test.tsx`, `frontend/e2e/accounts.spec.ts` | The pages Accounts, Who may do what and My account (T119): the password shown once and gone with the panel; what a person gets and loses before it is saved; the last Super Admin; two people at one account; closing with its open tasks, also one that came meanwhile; who does not see them; before the first plan; the names of the rights against the server. In a browser: an account from beginning to end by keyboard, a photo that is cut, and all of it at 1440, 1280 and 390, light and dark | `npm run check`; `npx playwright test accounts.spec.ts` in `frontend`, without Nexus |
| `backend/tests/test_activity.py`, `frontend/src/pages/activity.test.tsx`, `frontend/e2e/activity.spec.ts` | The activity (T120): each kind that page 21 names done once and once in vain, and both lines found; no password, quantity or words of a comment in one; paging while new lines come; 100,000 lines within a second; the file; who may read it. The page on the real answers, and in a browser at 1440, 1280 and 390 together with Errors | the same; `npm run check`; `npx playwright test activity.spec.ts` in `frontend`, without Nexus |
| `backend/tests/test_faults.py`, `frontend/src/pages/faults.test.tsx` | Errors that happened (T125): in an address, in the worker and in a page, each with the number the person is told; a thousand times is one line; two at once; nothing of what the fault says; the line that cannot be written; looked at, and looked at too late | the same; `npm run check` |
| `backend/tests/test_tasks.py`, `frontend/src/made/room.test.ts` | Tasks (T121): the clock of page 22 and midnight in Riyadh; who may and who may not, with the line of the refusal; the history; one press twice, two who hand over at once, a task given while the account closes; closing with its tasks (R056); the five kinds of things and what the plan says of them; going back (I07); every answer and file before and after; ten thousand tasks. The second: the made-up team of the pages behaves as the server does | the same; `npm run check` |
| `frontend/src/newest.test.tsx` | A page that was opened before a release (A168): an answer of a later version, a step it cannot do, an answer that cannot be drawn; when it is loaded again by itself, and all that keeps it from it | `npx vitest run src/newest.test.tsx` in `frontend`, without Nexus |
| `frontend/src/calm.test.tsx`, `frontend/src/rows.test.tsx`, `frontend/e2e/moves.spec.ts` | A long list that is moved (A175): rows that count with the height they were seen with, also after a zoom; how often its table draws, that there is never room without rows, up and down; that the rows stay where they are once the list stands; a press and a tick as the list comes to rest, with the mouse and with a finger; that the opening mark does not go on moving unseen | `npm run check`; `npx playwright test moves.spec.ts` in `frontend`, without Nexus |
| `frontend/src/pages/tasks.test.tsx`, `frontend/e2e/tasks.spec.ts` | The Tasks page (T122): the three views and what stands in the address; one task with its history; giving, writing, handing over, completing, and a press that comes twice; two windows; a page that is left open; who may not; switched off. In a browser at 1440, 1280 and 390, with `a task from hand to hand` by keyboard | `npm run check`; `npx playwright test tasks.spec.ts` in `frontend`, without Nexus |
| `frontend/src/pages/about.test.tsx`, `frontend/e2e/tasks.spec.ts` | A task from where the question arises (T123): from an order, a material, a supplier, what to buy, a delivery and a report, each with the right thing, there at once, and leading back; a panel that does not wait for its tasks and stands without them; who may not; switched off. In a browser `a task from an order` by keyboard, and each place at 1440, 1280 and 390, light and dark | `npm run check`; `npx playwright test tasks.spec.ts` in `frontend`, without Nexus |
| `backend/tests/test_notices.py`, `frontend/src/bell.test.tsx`, `frontend/e2e/notices.spec.ts` | Notices (T124): each case tells each person concerned once, and never whoever did it; a plan with three tasks of which one speaks of an order that is now ready; going back; read on one device and seen on the other; 10,000 notices and the question of the minute; gone after 90 days, and nothing else with them. The bell and the list, by keyboard too, at 1440, 1280 and 390; switched off | `python -m pytest tests/test_notices.py` in `backend`; `npm run check`; `npx playwright test notices.spec.ts` in `frontend`, without Nexus |
| `backend/tests/test_reports_whole.py` | The eight reports together against their pages (T115): for 1, 6 and 12 months, with materials left out and needs taken off, with a filter by product, country and supplier, and at the size of the plant | the same |
| `backend/tests/test_team_answers.py` | The real answers about the team, kept for the pages in `frontend/src/made/team.ts`, as `test_answers.py` keeps those of the plan: `WRITE_ANSWERS=1 python -m pytest tests/test_team_answers.py` | the same |
| `backend/tests/test_limits.py` | What is too large, cut off or cannot be read, and the wrong passwords of others: from one address, from many, and many at once | the same |
| `backend/tests/test_ai.py`, `test_ai_makes.py`, `test_ai_answers.py` | The assistant, with a provider that says what a test tells it to: no name leaves; no answer with a figure of its own is shown; who may ask, and how much; what it makes against the figures of the pages; that a proposal changes nothing before the press. The last keeps the real answers for the pages, as `test_answers.py` does | the same |
| `backend/tests/test_ai_boards.py` | My dashboard by words: a card is there at once and only on the page of whoever asked, what the page could not show is refused, no name goes out, and what is told of the ready cards is what the page has | the same |
| `backend/tests/test_ai_questions.py` | The list of questions for the real model (`backend/tools/answers.py`): 142 with their truth from the tables or the handbook, 32 of them traps, 35 of all about the page Reports; that saying nothing, or a wrong figure, does not pass; that a right change of a report passes and another one does not; that it runs in no other database than its own | the same |
| `backend/tests/test_ai_handbook.py`, `frontend/src/handbook.test.ts` | What the assistant knows of Nexus itself: that it is what the pages say today, that no page, report or file of words is missing, that whatever it is told can be shown again, that each person hears only of what the account may do, that a word is found by its name first, and that what Nexus does not say is said to be unknown | the same; `npm run check` in `frontend` |
| `frontend/src/ask.test.tsx`, `ask-settings.test.tsx` | The panel, its answers, its proposals and its settings, and how it opens from the action ring, on those answers; that Overview keeps to the room beside it stands in `e2e/overview.spec.ts` | `npm run check` in `frontend` |
| `frontend/src/pages.test.tsx` | The pages, with answers made up | `npm run check` in `frontend` |
| `frontend/src/pages/materials-book.test.tsx` | Material Explorer as page 17 has it, on the real answers of `src/made/materials.ts`: columns, older demand, 0 and dash, the names of page 14, copying, what nobody asks for, what each figure opens and that it adds up | the same |
| `backend/tests/test_periods.py`, `test_board.py`, `frontend/src/sight.test.ts`, `frontend/src/nearer.test.tsx`, `frontend/e2e/nearer.spec.ts` | Into the time of a chart (A146): the days, weeks and half months of a month against the month itself, on many made-up plans; the orders of each day against MO Readiness; the steps in and out, and what an address says of them; a small notch, one long turn, a page that is scrolled over it. In a browser by a real wheel, two fingers and the keyboard, on paper, at 1440, 1280, 390 and 360, light and dark | `python -m pytest`; `npm run check`; `npx playwright test nearer.spec.ts` in `frontend`, without Nexus |
| `frontend/src/pages/plan.test.tsx` | Material Plan (p18), on the same answers: closing from its parts, gap beside it, credited apart from open, a late delivery alone, what is older, dashes where nobody knows, the list as in Material Explorer, the way here and back | the same |
| `frontend/src/Plot.test.tsx`, `frontend/src/pages/balance-chart.test.tsx`, `frontend/e2e/balance-chart.spec.ts` | The chart of a material: the figures of the server for every made-up material, none where one is not known, a month and a week that open their sum, on both pages; in a browser at 1440, 1280, 390 and 360, light and dark, with 9,999,999.99 in wide letters, by keyboard, Back, weeks under a finger, on paper | `npm run check`; `npx playwright test balance-chart` |
| `frontend/src/parts.test.tsx` | What is not released is not seen; the menu, the addresses of before and the page it opens on; which plan a page shows (T103); a list in every state; `shown` against the table; the shared parts | the same |
| `frontend/e2e/nexus.spec.ts` | The whole, in a browser: 1440 wide, light and dark, a phone, readable by WCAG 2.2 AA, no head of a table is cut; no figure that a test opens is cut by its cell or its panel, broken over two lines, or cut by the edge of a list or half under the first column without the fade that says so, also in a browser whose scroll bars take room. Not looked at: the counts on the tabs of a phone, and figures that run into each other | the job `whole` of the checks |
| `frontend/e2e/full.spec.ts` | The edges of a list stand still while it is moved sideways, and it stays where it is left; the fade is painted at both edges and gone at the ends. Each list fills the window at 1440, 1280 and on a phone and comes back by Escape and by the button, with its search, order, place, ticks and panel; what Escape closes first; Back; a list that is read or could not be read meanwhile; on paper as before | `npx playwright test full.spec.ts` in `frontend`, without Nexus |
| `frontend/e2e/clear.spec.ts` | The width of a panel and of the assistant: pulled, by the keys, its limits, kept for each page, back by two presses. Next and previous on five pages, over forty rows, at both ends, pressed fast, with words that are not saved. The columns of Procurement hidden, moved, pulled, kept and set back; a day on one line. The end of a list of 240 rows is reached at three sizes and stands still. On a phone the ring lies over nothing | `npx playwright test clear.spec.ts` in `frontend`, without Nexus |
| `frontend/e2e/fills.spec.ts` | What each of 22 pages holds comes to its far edge at 1440, 1920 and 2560, and nothing goes over it | `npx playwright test fills.spec.ts` in `frontend`, without Nexus |
| `frontend/src/tells/tells.test.tsx`, `frontend/e2e/tells.spec.ts` | The cards over figures and names: each kind of thing has its own, light and dark, with axe; its figures are those of the row under the pointer; a name alone is asked once; by mouse, finger and keyboard; what shuts it; that a finger presses nothing through it; the switch | `npx playwright test tells.spec.ts` in `frontend`, without Nexus |
| `frontend/src/Entrance.test.tsx`, `frontend/e2e/entrance.spec.ts` | The page before the menu: signing in while its picture comes, without it and after the computer took it back; the picture runs through a real compiler, moves, and stands still where less movement is asked for and on a computer that is too slow for it. Where the processor would have to draw it, the mark stands there | `npx playwright test entrance.spec.ts` in `frontend`, without Nexus |
| `frontend/e2e/materials.spec.ts` | Row 15 of piece 2 but for the paper: two columns stand still and three whole months are in sight at 1440, with −9,999,999 everywhere, in our letters and in wider ones; no figure cut with 3, 6 and 12 months at 1280 and 1440, with a panel and without; each figure opens what makes it, by mouse and by keyboard. It serves the page itself with the answers of `src/made` | `npx playwright test materials.spec.ts` in `frontend`, without Nexus |
| `frontend/e2e/links.spec.ts` | The pages as one: each figure of Overview against what the server counts behind it; and what is pressed on the pages leads to as many rows as it says, and Back returns to the page as it was left. It asks the running Nexus, and is left out where these pages are off | the job `every-page` of the checks |
| `frontend/e2e/plan.spec.ts` | Material Plan: no figure cut at 1440, 1280 and 390, light and dark, with −9,999,999.99 everywhere and in wider letters; the page does not move sideways; axe; the keyboard; the way from Material Explorer and back | the same as the one above |
| `frontend/e2e/letters.spec.ts` | In the letters of Windows, nothing in a cell is cut: in every list, also by week and half month, in Reports, “Written twice?” and Settings, at 1440 and 1280 beside a scroll bar and on a phone with touch; and in every panel and Material Plan of every material, at 1440 and on that phone. Of the orders some thirty are opened, from the first to the last | the same as the one above |
| `frontend/e2e/data.spec.ts` | Data while files wait to be published: whoever works from the keyboard keeps their place when the upload goes, whoever dropped it, and nobody is called back who had left; on phones of 360, 390 and 412 with touch every heading and figure is whole | the same |
| `frontend/e2e/preview.spec.ts` | Data while the preview of somebody else waits (p5): whose it is and until when, nothing to publish or drop, and the way to upload | the same |
| `backend/tests/test_rules_page.py`, `frontend/src/pages/rules.test.tsx`, `frontend/e2e/rules.spec.ts` | “How Nexus counts” (T091): its figures and examples are those of the calculation and change with it; every state, step and action with the word and colour of the other pages; nothing on it can be changed; how it stands at 1440, 1280 and 390, light and dark | the same |
| `frontend/e2e/parts.spec.ts` | Rows 2, 3 and 18 of piece 2: the frame, the line with the day of the files and the plan, the menu, and the shared parts at 1440, 1280 and 390, light and dark, by keyboard, late numbers, Back, what is off. It serves the pages itself with the answers of `src/made` | `npx playwright test parts.spec.ts` in `frontend`, without Nexus |
| `frontend/src/pages/overview.test.tsx`, `frontend/src/pages/range.test.tsx`, `backend/tests/test_range.py`, `frontend/e2e/overview.spec.ts` | Rows 10 and 14 of piece 2: each figure of Overview against the rows its address opens, each name of the flow and each week against the list of orders it opens (T129), what the page says in every state, and how it stands at 1440, 1280 and 390, light and dark, by keyboard and on the way back. The last test of the second asks the running Nexus, and is left out where Overview is off | `npx playwright test overview.spec.ts` in `frontend` |
| `frontend/src/pages/dashboard.test.tsx`, `frontend/e2e/dashboard.spec.ts` | My dashboard (T132): put in, arranged from the menu and by hand, sliced, shown, copied, refused and tried again; how it stands at 1440, 1280 and 390, light and dark | `npx playwright test dashboard.spec.ts` in `frontend`; two charts gone into by a real wheel, which do not move under it (A167) |
| `backend/tests/test_ai_talks.py`, `frontend/src/talks.test.tsx`, `frontend/e2e/ask.spec.ts` | The chats of Ask AI: whose they are, what is shared and with whom, what goes after 30 days, a chat that is left while it is answered; in a browser from 1440 to 390, light and dark: nothing cut, nothing of the page over the whole window, a chat deleted only after a second press | the same; `npx playwright test e2e/ask.spec.ts` |
| `backend/tests/test_hands_answers.py`, `frontend/src/pages/hands.test.tsx`, `frontend/e2e/hands.spec.ts` | Row 11 of piece 2: A43 and C35 on the answers of the server, that no row of the database changes, each reason why a move is refused; the panel on those answers; in a browser at 1440, 1280 and 390, light and dark, by keyboard, nothing cut in wider letters, nothing but reading | `npx playwright test hands.spec.ts` in `frontend`, without Nexus |
| `backend/tests/test_finder.py`, `frontend/src/search.test.ts`, `frontend/src/pages/links.test.tsx`, `frontend/e2e/find.spec.ts` | Row 13 of piece 2 from the material on: what Ctrl K finds and where it leads, that the server and the pages compare in one way, material, orders, order, supplier and back three times with filter, place and row | `npx playwright test find.spec.ts` in `frontend`, without Nexus |
| `backend/tests/test_piece3_store.py`, `test_left_out.py` | The tables of piece 3; excluded materials: the judgement against a slow and simple one and against a plan without the material, on random plans; an empty list changes nothing; every answer and Excel file; two people, two workers and two processes at once | the same |
| `frontend/src/pages/settings.test.tsx`, `frontend/e2e/settings.spec.ts` | Settings with its list and its form, by keyboard and on a phone; what the other pages say of an excluded material; the page reads again when its plan is judged again | `npm run check`; `npx playwright test settings` |
| `backend/tests/test_pairs.py`, `whole.py`, `frontend/src/pages/pairs.test.tsx`, `frontend/e2e/pairs.spec.ts` | One need written twice (T085 to T087): what is found and offered; the calculation against a slow and simple one on random plans; nothing decided, nothing changed; the look before against the new figures; two people, new files, a changed list, another plan and back, undo, each while the worker is at it; the page and its panel in every state, by keyboard and on a phone | `python -m pytest tests/test_pairs.py` in `backend`; `npm run check`; `npx playwright test pairs` |
| `backend/tests/test_kept.py`, `test_reports.py`, `test_reports_all.py`, `test_report_projection.py`, `test_report_buying.py`, `test_report_requirements.py` | Kept views: who sees them, two windows, one that opens the page, names and limits. The reports: every figure against the answer of its page, on many made-up plans, with materials left out, needs taken off and months that begin later, and on the plant-sized sample, there also the time; the files | `python -m pytest` in `backend` |
| `frontend/src/kept.test.tsx`, `frontend/src/pages/reports.test.tsx`, `frontend/e2e/reports.spec.ts` | A view on each page, what is gone in it, its other name, a link before a view, the take-over from the browser; the list of the reports, each one, their ready-made views, Requirements in parts, months, month end, groups, filters and file; in a browser at 1440, 1280 and 390, light and dark, in wider letters, by keyboard | `npm run check`; `npx playwright test reports` |
| `frontend/src/stays.test.tsx`, `frontend/e2e/stays.spec.ts` | A page is found as it was left: filters, search, order, place, ticks in the heads; from the menu, the ring and after a reload; a link with choices of its own, a look at one order, the page's own entry in the menu, somebody else at the same tab. How many filters are on, on each page, and the press that takes them off; at 1920, 1440, 1280, 768 and 390, light and dark | `npm run check`; `npx playwright test stays` |
| `frontend/src/pages/guide.test.tsx`, `frontend/e2e/guide.spec.ts` | The guide (T126): every button and page that a step names stands on its page, for whoever may press it; no name is written into a step by hand; what each role sees of it; the colours against the words of the pages; nothing cut at 1440, 1280 and 390, light and dark, the keyboard and Back | `npm run check`; the second in a browser |
| `python -m tools.sample FOLDER DATE plant` | Made-up files of about the plant's size: 1,700 materials, 9,300 orders, 113,000 lines, 1,500 deliveries. Codes, names and units are made up and as long as the plant's or longer, and the figures have as many digits: seven at most, with two decimals on some. The mix is not the plant's: one category, one state of the orders, no line of quantity zero, and nearly all findings of one kind | in `backend`; every change is tried on them in the job `whole` |
| `backend/tests/test_sample.py` | That those files have these sizes, and that a day always gives the same files | `python -m pytest` in `backend` |
| `backend/tests/test_which_checks.py` | Which checks a push plays, and that no release goes out without all of them: a check left out, failed or stopped, a run of a stranger, other code, GitHub without an answer | `python -m pytest` in `backend` |
| `backend/tests/test_first_day.py` | That the command back to the Nexus before this one refuses and touches nothing | the same |
| `scripts/try-gap.sh` | That a release leaves nobody without an answer: real containers behind a Traefik, asked all the time | by itself; in the checks the job `gap`, only when the change can touch the server or a release (`scripts/touches-release.sh`) |
| `scripts/try-release.sh`, `try-worker.sh`, `try-backup.sh`, `try-limits.sh` | Releases that go wrong, a dead worker, a backup that brings all back, requests that are too large or stop half way | `scripts/…`, the last three after `try.sh` |
| `scripts/try-assistant.sh` | The container of the assistant: it starts without a key, makes a PDF from what is in the image, is the only one that is told the key, and a key that is not taken changes nothing | `scripts/…`, after `try.sh` |
| `scripts/try-back.sh` | Row 1 of piece 2, without a person: the version of `live` with published plans, then this one, back, and this one again, on one database; the same with an excluded material, and with a need that was taken off because it is written twice, which the version before does not know. An account that only reads takes an Excel file in each of the versions, and no line of the activity is lost or can be changed. Held side by side are the quantities that both versions give | `scripts/try-back.sh`, by itself |
| `backend/tools/compare.py` | The plant's own files against the results of the old Nexus | by hand, where those files are allowed to be |

## The scenarios of the specification

| | State | Where |
|---|---|---|
| A1 | Test | `test_a1_a9_original_shortage_stays_after_a_later_receipt` |
| A2 | Test | `test_a2_a20_a23_hold_is_taken_off_once_and_odoo_reservations_do_not_count`, `test_a2_a_reservation_of_odoo_gives_no_place_in_the_queue` |
| A3 | Test | `test_a3_a16_a17_only_open_orders_ask` |
| A4 | Test | `test_a4_a33_the_open_remainder_is_used_as_it_is` |
| A5 | Test | `test_a5_a12_a24_a25_same_day_goes_by_number_not_by_row_hour_or_prefix` |
| A6 | Test | `test_a6_a54_the_day_after_the_schedule` |
| A7 | Test | `test_a7_the_order_waits_for_its_last_material` |
| A8 | Test | `test_a8_nothing_is_made_up` |
| A9 | Test | `test_a1_a9_original_shortage_stays_after_a_later_receipt`, `test_a9_a_filtered_list_gives_the_figures_of_the_whole_plan` |
| A10 | Test | `test_a10_a45_files_that_are_refused_leave_the_plan_alone` |
| A11 | Test | `test_a11_a_reservation_is_an_order_like_any_other` |
| A12 | Test | `test_a5_a12_a24_a25_same_day_goes_by_number_not_by_row_hour_or_prefix` |
| A13 | Test | `test_a13_equal_lines_are_two_needs` |
| A14 | Test | `test_t086_a13_a14_10_and_6_with_4_proven_and_with_all_6`, `test_t086_a14_from_the_yes_to_every_page` |
| A15 | Test | `test_a15_what_was_consumed_already_does_not_lower_the_need_of_an_order_to_close` |
| A16 | Test | `test_a3_a16_a17_only_open_orders_ask` |
| A17 | Test | `test_a3_a16_a17_only_open_orders_ask` |
| A18 | Test | `test_a18_no_component_lines_is_a_fault_in_the_data` |
| A19 | Test | `test_a19_all_of_it_held` |
| A20 | Test | `test_a2_a20_a23_hold_is_taken_off_once_and_odoo_reservations_do_not_count` |
| A21 | Test | `test_a21_the_category_of_the_component_decides` |
| A22 | Test | `test_a22_free_to_use_has_no_effect`, `test_a22_the_ignored_field_absent_empty_or_different_in_either_file_changes_nothing` |
| A23 | Test | `test_a2_a20_a23_hold_is_taken_off_once_and_odoo_reservations_do_not_count`, `test_a23_neither_the_order_of_the_rows_nor_a_reservation_moves_what_is_given` |
| A24 | Test | `test_a5_a12_a24_a25_same_day_goes_by_number_not_by_row_hour_or_prefix` |
| A25 | Test | `test_a5_a12_a24_a25_same_day_goes_by_number_not_by_row_hour_or_prefix` |
| A26 | Test | `test_a26_a27_a28_a29_when_a_receipt_can_be_used` |
| A27 | Test | `test_a26_a27_a28_a29_when_a_receipt_can_be_used` |
| A28 | Test | `test_a26_a27_a28_a29_when_a_receipt_can_be_used` |
| A29 | Test | `test_a26_a27_a28_a29_when_a_receipt_can_be_used` |
| A30 | Test | `test_a30_a31_a32_a52_overdue_counts_once_and_promises_no_day` |
| A31 | Test | `test_a30_a31_a32_a52_overdue_counts_once_and_promises_no_day` |
| A32 | Test | `test_a30_a31_a32_a52_overdue_counts_once_and_promises_no_day` |
| A33 | Test | `test_a4_a33_the_open_remainder_is_used_as_it_is` |
| A34 | Test | `test_a34_a35_what_counts_as_incoming` |
| A35 | Test | `test_a34_a35_what_counts_as_incoming`, `test_a35_a_line_without_a_code_never_takes_the_code_of_the_one_beside_it_also_when_overdue` |
| A36 | Test | `test_a36_a_stock_row_without_a_code_is_kept_and_not_used` |
| A37 | Test | `test_a37_stock_below_zero_is_zero_supply` |
| A38 | Test | `test_a38_the_parts_order_counts_under_its_parent` |
| A39 | Test | `test_a39_the_parts_of_a_semi_finished_order_are_materials_like_any_other` |
| A40 | Test | `test_a40_zero_and_unknown_are_not_the_same`; in an upload a missing quantity is refused (p8), `test_t100_…` |
| A41 | Test | `test_a41_backlog_is_served_first_and_shown_once` |
| A42 | Test | `test_a42_an_old_shortage_is_carried_and_not_added_again` |
| A43 | Test | `test_t051_a43_copper_moves_to_the_later_order`, `test_t065_a43_both_sides_are_shown_to_the_digit_and_nothing_changes` |
| A44 | Test | `test_a44_a_longer_view_changes_nothing_before_it` |
| A45 | Test | `test_a45_the_cutoff_is_the_date_that_was_typed`, `test_a45_a_file_that_is_missing_or_wrong_stops_everything`, `test_a10_a45_files_that_are_refused_leave_the_plan_alone` |
| A46 | Test | `test_a46_bad_data_stands_first_and_the_shortage_is_kept` |
| A47 | Test | `test_t083_a47_what_else_is_short_stays` |
| A48 | Test | `test_t084_a48_only_what_is_ticked_and_a_new_code_that_begins_like_it_is_named` |
| A49 | Test | `test_t083_a49_one_excluded_code_short_the_order_is_ready_and_nobody_is_asked`, `test_t083_a49_the_judgement_against_a_slow_and_simple_one` |
| A50 | Test | `test_a50_the_control_column_never_adds_supply`, `test_a50_fewer_receipts_than_the_control_touches_only_who_is_short` |
| A51 | Test | `test_a51_the_bom_columns_are_only_compared` |
| A52 | Test | `test_a30_a31_a32_a52_overdue_counts_once_and_promises_no_day` |
| A53 | Test | `test_a53_nothing_is_rounded_before_the_end` |
| A54 | Test | `test_a6_a54_the_day_after_the_schedule` |
| I01 | Test | `test_i01_the_order_of_the_rows_changes_no_order_and_equal_days_follow_the_file` |
| I02 | Test | `test_i02_two_people_cannot_publish_over_each_other` |
| I03 | Test | `test_i03_ten_publications_are_kept_and_an_older_one_can_be_used_again` |
| I04 | Test | `test_i04_a_line_that_cannot_be_read_leaves_the_others_and_clears_when_it_is_put_right` |
| I05 | Test | The materials file: A9, T016. By product, country and supplier: `test_i05_filtered_by_group_country_and_supplier_each_row_keeps_its_figures`. In the reports: `test_t089_i05_a_filter_takes_rows_away_and_changes_no_figure` |
| I06 | Test | `test_t083_a49_one_excluded_code_short_the_order_is_ready_and_nobody_is_asked`: every quantity before, between and after; `test_t083_with_an_empty_list_every_figure_is_as_it_was_before_there_was_one` |
| I07 | Not in this piece | Piece 4: tasks |
| I08 | Test | `test_i08_nothing_is_open_without_a_sign_in`, `test_i08_an_account_without_the_right_cannot_change_the_plan`, `test_t084_i08_who_only_reads_sees_the_list_and_the_server_refuses_the_rest` |
| I09 | Test | `test_t080_i09_the_last_balance_of_a_month_is_the_same_in_all_three_for_the_sample` |
| I10 | In part | Narrow browser, keyboard and panel: `nexus.spec.ts`. Real Excel: **not run**, the owner is asked to open one file |

Also the worked examples of pages 15, 16 and 41: `test_page_15_cable_by_month`, `test_page_16_one_receipt_serves_orders_at_different_times`, `test_page_41_from_the_files_to_the_answer`, `test_page_41_from_the_upload_to_the_page_and_the_excel_file`.

## Every page, by hand

P is the line in `product.md`.

| Where | What to do | What must be seen | P |
|---|---|---|---|
| Sign-in | A wrong name; a wrong password | One and the same sentence for both | P10 |
| Sign-in | Five wrong passwords for one name | “Too many tries”, a quarter of an hour | P10 |
| Sign-in | Ten wrong passwords for one name from several places, then the right one: in a new browser, and in one that was used before | The new one waits until ten minutes after the last of them, the other comes in | P10 |
| First sign-in | The new password equal to the old one; two that differ; a short one | Each is refused with its reason | P10 |
| Account, in the menu | Light, Dark, As the computer | The whole page follows; it stays after a reload | P13 |
| | The same on a phone, out of the menu at the top | Each can be pressed | P14 |
| | Search; Change my password; Sign out | The search; the form; the sign-in, and nothing of the plan is left with Back | P10 |
| Ctrl K | Part of a code, words of a name in any order, a page | The material or page; Enter opens it | P7 |
| Material Explorer | Runs short, Waits for a delivery, To check, All, Not requested | The counts are the rows; what each view means stands at the foot | P7 |
| | Search box: a code, two words, something that is not there | Rows at once; “No material fits” with a way back | P7 |
| | All actions: Check data, Confirm delivery, Bring forward, Buy, Review hold | Only rows with it, and it stands first in the row | P7 |
| | All categories; 3, 6, 9, 12 months | The address changes, a reload keeps it. A longer period changes no month before it | P7 |
| | A column: sort, filter, wider, hide, move | After a reload all of it is there; in a new tab widths and the order of the columns stay, sorting and filter are gone, unless kept as a view | P7 |
| | Go to another page from the menu, and come back | The filters, the order and the place are as they were; “Clear” beside the filters says how many are on, and one press takes them off | |
| | Views: keep this one, choose it on another computer, let it open the page, delete it | The same columns, order, filters and period, on the plan in use; a link with choices in it is not changed by it (R047) | |
| Reports | The list; each report; a kept view from the list, then Export; Requirements: the next part, a row opened, its file | The figures are those of Procurement and MO Readiness (R048); the file has the rows, columns and order of the page | |
| | Export | The file has the rows, the order and the count of the screen; the sheet `Report Notes` says of which day, plan and filter | P9 |
| | The code of a material; arrow keys, Enter, Ctrl C | The panel; the cell is copied | P7 |
| | − 100 % +; the button beside it | The table alone changes; it takes the whole width | P13 |
| Material Explorer | A material that is enough only with a late delivery | “if it comes” under the balance of those months, in the list and in the panel | P20 |
| Panel of a material | Read it from top to bottom | Opening + deliveries − needs is the balance, for each month. What an action says is the sum of its steps | P8 |
| | The four figures that open a sum; the orders; the deliveries; the cross; Back | Each closes and opens; Back closes the panel once | P8 |
| Every page | The line at the right of the top | “Files of 16 Dec 2026 · plan 12”: the day of the files and the revision (p17) | P11 |
| | Files of 5 days ago | The line in the colour of a warning, with “5 days old” and, but for Data, “Upload” beside it | P11 |
| | Drop the files, take one out, choose a day | The button waits for four files and a day | P1 |
| | Check the files; go to Material Explorer at once | A message there when it is done, and a 1 at Data | P3 |
| | Preview: the day; Drop the upload; Publish the plan of that day | The day of the new files with its weekday and how long ago, beside the day of the plan in use; the button says the same day. Dropping asks first, and “Keep it” or Escape deletes nothing. The plan in use stays; the new one is on the pages at once | P3, P4 |
| | What was found: open each line, before publishing and after | The rows of the file, with their numbers. Before publishing: those of the new files, beside the count of the plan in use | P2, P3 |
| | Correct a refused file under its own name, choose it once more | It takes the place of the old one | P1 |
| | Other plans: Use this plan, cancel, confirm | The plan of that day, and everything of now is still in the list | P5 |
| Two windows | Publish in one | The other says that somebody changed the plan, and shows the new one | P4 |
| Phone | Material Explorer, a material, the search, an upload | Nothing moves sideways but the table; code, the month it runs short and the description are in sight, and what to do stands first in the panel | P14 |

## What must be refused

| What | What it says |
|---|---|
| Three files, six files, no day | The button waits and says why; the server refuses it too. A second file with the same name takes the place of the first |
| Not an Excel file, a damaged one, one with a formula, with #N/A, with two sheets, larger than 32 MB | The file by its name, and the row of the formula or the #N/A; what is wrong in the other files beside it |
| A column that is missing; a file that is none of the five; two of one kind; one of the four missing | The column, the file or the kind |
| A day or number badly written, below zero, too large to be true; a row before the first order; an order there twice | The file, the row and what stands there. Up to 40 at once |
| A quantity or a unit that is missing beside a code, in any of the four files (p8) | The file, the row, the column, the material and its order or transfer. Up to 40 problems at once |
| A hold line without a code, or whose code is not in the stock; stock and hold that look alike | The row, or both files |
| A day of the files after today | One sentence |
| A day of the files before the plan in use, also for the files of that plan, on upload and on publishing (p5) | Both days, which kept plan to use again if the day in use is wrong, and the classification when that plan has another one. If no kept plan is old enough: from which day on can be published |
| The files that are in use already | “These files are the plan in use already.” |
| A second upload while one is worked out | “Another upload is being worked out.” |
| Publishing after the hour, or after someone else published | It is told, and compared again in the second case, by itself |
| Any change by an account that only reads | 403, also without the page |
| An account with a name that is taken, a right the role can never have, the thirty-first in an hour | One sentence, and nobody is made |
| Closing or lowering the last Super Admin; one's own account a new temporary password | Why, and nothing is changed |
| A photo that is none, or has something behind it, or is not 256 by 256, or over 100 KB | One sentence |
| Anything without a sign-in | 401 |

## Not tested, or not by a machine

| What | Why | When |
|---|---|---|
| On the plant's server: a release that comes by itself, a restart, how fast it opens there | The new Nexus is there since 24 December, and none has come by itself yet (`release.md`) | With the first merge after it |
| The check `live` | It could ask nobody before `NEXUS_DOMAIN` was set in the repository on 24 December | With the first merge after it |
| A file in Excel itself | There is no Excel here. Another program reads it back | The owner opens one |
| That he knows what is short without anyone explaining | Only he can say it | With the preview |
| The answers of the assistant with the real model: how often they are right, how long they take, what they cost | There is no key yet. The questions are ready: `scripts/server/try-answers.sh` asks them at the server, in a database of its own with a made-up plant, for 8 dollars at most | When the owner has put the key in, on made-up data, and before anybody is let in |
| I07 | It belongs to piece 4 | With its piece |

## The gates before a merge

Run on 24 December 2026, with Hadi 0.15.1 and again with 0.16.0, on a copy of this repository with the gate on its main version, and a stand-in for GitHub's answers. Nothing was merged here. On GitHub itself only the run on the branch that brings the gate in was seen, green; the first pull request after its merge is the first real judgement.

| Tried | Seen |
|---|---|
| Code without a piece in `docs/line/` | Refused, `merge` too |
| A piece whose tests and review are open | Refused, both named |
| Code changed after its review | Refused |
| Every station closed | Passed, and `merge` merged it into the copy's main version |
| Papers only | Passed |
| The gate taken out | Waits for the owner; a yes written through Claude does not count, one by his hand does |
| A changed figure in the example of an agreed rule | Refused until it is said with `decide` and the owner's yes stands beside it |
| Code pushed straight to `main` | Not held back: the run on `main` is red afterwards |

# The test sheet of piece 2

Written with the plan; the last column is filled by whoever walks the row on the temporary copy. The tests that run by themselves are named in each task.

| Row | Who, where | Does | Must see | Seen, by whom, when |
|---|---|---|---|---|
| 1 | Release, on the copy | A published plan on the version of `main`, then this one, then back; on the old one an upload, a publication, a dropped upload, the clean-up; then this one again | Steps there within a minute; before that the pages say so; a waiting preview can be published; the old version works in full; no row without its plan is left | |
| 2 | Planner, 1280 and 390 | Opens every page of piece 1 with the switches off | Nothing is new, nothing moved | |
| 3 | Planner, keyboard only | Filters, copies a code, opens and closes a panel | Each has its ring and its name; Escape closes; the place in the list stays | A program that built none of it, in Chromium on made-up files, 25 December 2026: every stop has its name and shows where it is, a ring or, at the grip between two columns, a green line; code copied, Escape closed the panel and the row had the focus again |
| 4 | Planner | MO Readiness: each view, each filter, 3 and 12 months | The views are the five states of page 12 and No material lines, and together they are All. The number on the view is the number of rows; a filter changes no figure; every view stands by start, then number. No page names a step | A program that built none of it, in Chromium on made-up files, 25 December 2026: tabs add up to All for 3 and 12 months, each has as many rows as it says, by start; every choice of the start and the search tried, the other filters not by hand; no page says step |
| 5 | Planner and a second one | Both write a reason to the same order; one writes to 12 at once | The second sees the first one's; “12 orders” is said before; nothing half written | A program that built none of it, in Chromium on made-up files, 25 December 2026: the second was shown the first reason, by whom and when, before anything was written; twelve were announced as twelve, with the one that had a reason, and all twelve were written |
| 6 | Planner | Opens an order with a parts order, goes to it and back; opens one that lacks something and hangs on a late delivery | Everything that holds it is named, with whose component it is; back returns. The second is a Data Issue and names its shortage (A46) | A program that built none of it, in Chromium on made-up files, 25 December 2026: three orders in a row: the steel named with the part it is for, back returned; the other is a Data Issue and names what is to be bought |
| 7 | Planner | Procurement, By Supplier: copies the message of a supplier into a mail | Every delivery, right days, no order number and no other supplier | A program that built none of it, in Chromium on made-up files, 25 December 2026: message read in the clipboard, not put into a mail: right days, no order number, no other supplier; a line whose totals differ is not in it |
| 8 | Someone who only reads | The same pages | Sees all, has no button that writes; the server refuses it as well | A program that built none of it, in Chromium on made-up files, 25 December 2026: eleven pages, no button that writes, no box to tick; six addresses of the server answered 403 |
| 9 | Purchasing | Procurement, By Material: the first five to buy, one on quality hold, one whose totals differ | The quantity is the same on Material Explorer and Shortage Analysis; the hold says what it would cover and what stays missing; where the totals differ nothing advises to buy | A program that built none of it, in Chromium on made-up files, 25 December 2026: quantities the same on the three pages, three to buy and two on hold; 9 short, 7 on hold, 2 stay; where the totals differ only Verify Supply |
| 10 | Someone who did not build it | Overview, five seconds; then each card | Says what to do first and why. Each card opens exactly what it counts | A program that built none of it, in Chromium on made-up files, 25 December 2026: said within five seconds: 2,895 of 4,819 can start, 943 lack something nobody ordered, begin with the first critical material, then the first overdue supplier. Which of the two first, no word says. Six cards and the bars open what they count |
| 11 | Planner | Lets a blocked order go; compares two orders | Names the orders that could start; the plan is unchanged after closing | A program that built none of it, in Chromium on made-up files, 25 December 2026: on the plan of the plant size: two orders named that could start, two orders compared; orders and materials the same after closing, nothing but reading asked |
| 12 | A person with Excel on Windows | Opens the three new files | No repair notice, days are days, codes keep their zeros | |
| 14 | Planner | Overview, the readiness chart (since T129 the flow, and the bars on a phone): a product group, each bar, the export | Each bar opens as many orders as it says; the rest of the page does not move with the group | A program that built none of it, in Chromium on made-up files, 25 December 2026: five bars of a group opened as many orders as they say, the cards stood still, the file has the same counts by state |
| 13 | Planner | Overview, material, order, purchase order, and back | Each page as it was left (p24) | A program that built none of it, in Chromium on made-up files, 25 December 2026: Overview, Z-1590, an order, its supplier, and back three times: address, words and place the same |
| 15 | Planner, 1440 with the menu open | Material Explorer: moves the list sideways, presses a Demand, an Incoming and a Balance, looks up a material nobody asks for | Code and description stay; the figures of the first three months are whole; the panel adds up to the figure pressed; “Not requested” (p17, A42) | A program that built none of it, in Chromium on made-up files, 25 December 2026: code and description stood still; December to February whole with the menu open; a demand and an incoming added up; a balance too: 6 + 0 − 2.72 = 3.29, the last digit by rounding; Not requested had the two that no order asks for |
| 16 | Planner | Material Plan of three materials, one with a late delivery and nothing dated | Demand, stock, incoming, gap and closing add up on paper; the late delivery is in sight; open and credited stand apart (p11, p18) | A program that built none of it, in Chromium on made-up files, 25 December 2026: four materials, two with nothing but a late delivery: added up, the late one in sight, open and credited apart |
| 17 | Planner | Shortage Analysis: a product group, a SEC item, an action, the file | Fewer rows, the same quantities, and the line “Plant-wide quantities”; each quantity is the one of Procurement; the file has the columns of page 20 | A program that built none of it, in Chromium on made-up files, 25 December 2026: fewer rows, the same quantities, the line Plant-wide quantities; quantities of Procurement; the file saved and read |
| 18 | Planner | Signs in; goes through the menu | Opens on Overview; the order of the menu; every page has the day of the files and the plan (p17) | A program that built none of it, in Chromium on made-up files, 25 December 2026: opened on Overview, nine pages in the order of the book, each with the day and the plan |

## The scenarios for piece 2

| | Task | |
|---|---|---|
| A7, A11, A12, A18, A30, A32, A38, A46, A50, A52 | T050 | The state of page 12 has its tests; now also what holds the order, and who has to answer next (inside, R020) |
| A43, C35 | T051, T065 | `test_hands.py`: `test_t051_a43_…`; on the answers `test_t065_a43_…`, `test_t065_c35_…` |
| C3, C5, A10, I01, I02, I03 | T052 | On what is kept, `test_steps_store.py`: `test_t052_a_new_upload_has_its_steps_page_41_c3`, `test_c5_…`, `test_a10_…`, `test_i01_…`, `test_i02_…`, `test_i03_p5_…` |
| I02 | T053, T058 | For the new answers and files |
| A41, A42 | T072 | Shown on Material Explorer |
| C32, C33, C34, A42 | T101 | On Material Plan |
| C5, A9, p18, p20 | T102 | On Shortage Analysis and in its file |
| C39, C45, A46 on the pages | T053, T054, T060, T061 | The order is a Data Issue, its shortage stays in sight; no answer and no page has a step |
| A9, A17, A18, A39, A40 | T053 | In the list of orders |
| A8, A13, A38, A40, A46 | T054 | In one order |
| A19, A28, A30, A31, A32, A34, A35, A50, A52, A54, page 41 | T055 | In Procurement, `test_buying.py`; the names are those from before 24 December, 19:56, and stay where the figure stays: page 15, 16 and 41 `test_t055_page_…`, C43 and A50 `test_t055_c43_…`, `test_t055_a50_…`, A19 `test_t055_a19_…`, C36 `test_t055_c36_…`, C19 `test_t055_the_day_what_is_to_be_bought_…`, the others begin with their number: `test_a30_a31_c23_c24_c45_…`, `test_a32_…`, `test_a34_a35_c26_c27_…`, `test_a52_…`, `test_c21_c22_a28_…`, `test_c25_…`, `test_c47_a54_…` |
| C5, C39, A9, A46 | T056 | In the answer of Overview, `test_overview.py` (names as above); the order of p17 for materials (R035) and suppliers (R036): `test_c5_many_made_up_plans_agree_…`, `test_t056_c39_…`, `test_a9_…`, `test_a46_…`; page 14 `test_t056_every_late_delivery_…`, page 17 `test_t056_readiness_…` |
| A22, A40, A53, I05 by product, country, supplier | T058 | In the files; the reports of piece 3 again |
| I10 | T059 to T064 | Narrow browser, keyboard, panel, copying. Real Excel: row 12 |
| A14 | T086 | Piece 3, below |
| I09 | piece 3 | |
| I07 | T121, T127 | Tasks, accounts and rights outlive a going back |

## The scenarios for piece 3

| Scenario | Task | Where |
|---|---|---|
| C20, A26, A27, A44, I09 | T080, T081 | The ledger, the page and the file |
| C20, A44 on Overview | T106 | `test_range.py`: every figure against the lists of the same range |
| A47, A48, A49, I06 | T083, T084 | The judgement and the list |
| A13, A14, C7 | T085, T086 | Pairs and deductions, `test_pairs.py` (`test_t085_…`, `test_t086_…`) |
| I05 by product, country, supplier; A9, A40, A53, C5, C42, C46, p18, p20 | T089 | The reports, `test_reports.py`: `test_t089_i05_…`, `test_t089_a9_a40_…`, C5 and A53 `test_t089_c5_…` (each figure as its page has it, unrounded), C42 `test_t089_c42_…`, p18 `test_t089_p18_…`, p20 `test_t089_p20_…` |
| C4, p25 | T055, T061 | The row of a need in the orders file: `test_c4_p18_every_component_…` in `test_order.py`, `test_c4_the_file_leads_back_…` in `test_lists_excel.py`, and “C4” in `order-panel`, `materials-book` and `plan.test.tsx` |
| p5 | T012 | A preview belongs to who uploaded it: `test_p5_…` in `test_review.py`, with two people in the same moment; “p5” in `pages.test.tsx`; `frontend/e2e/preview.spec.ts` |
| p14, p18, C24 | T055 | A line of 0 past its day is not late: `test_p14_…`, `test_p18_…` and `test_c4_a_quantity_…` in `test_buying.py`; that nobody asks for one in `plan` and `materials-book.test.tsx` |
| p18 | T061, T065, T087 | The SEC item first: `test_p18_…` in `test_buying.py`, `test_hands_answers.py`, `test_pairs.py`; “p18” in the tests of the panels and of the search |
| p20 | T081 | Three columns for each period: `test_p20_each_period_…` in `test_periods.py` |
| p19, kept views | T088, T090 | Two computers, one name: `test_kept.py`, `test_t088_…`; the browser test `a kept report` |

A look at a deduction, a change of the list and a publication at the same moment: T083 and T086 hold them against each other. By hand, before its release: the balance of one material by week added up on paper; one material left out and taken back in, with MO Readiness and Procurement before and after; one pair taken off and undone; each report opened in Excel by a person.

## The scenarios for the eight reports and the team

| Scenario | Task | Where |
|---|---|---|
| C5, C46 for all eight; I05 by product, country, supplier | T110 to T113, T115 | Each report against its page: `test_t110_c5_…` and `test_t110_c46_…` in `test_reports_all.py`, `test_t112_c5_…` in `test_report_projection.py`, `test_t113_c5_…` in `test_report_buying.py`, `test_t111_c5_…` in `test_report_requirements.py` |
| C19, C20, C24 in Projection; p15, p16, p41 | T112 | `test_report_projection.py` |
| QC hold impact, accepted by a person (p19) | T113, T115 | By hand: a material that is short, with stock on hold. On paper: short then, the part a release covers, what stays; the same for another month end; and Material Explorer shows the same balance as before. `test_t113_…` holds the figures |
| Verify supply, accepted by a person (p19) | T113, T115 | By hand: a material whose two totals differ. Its delivery lines in the file of the transfers come to “The deliveries say”; the stock file has “The stock report says”; no report says buy or expedite for it. `test_t113_…` holds the figures |
| I07 | T116, T121, T127 | A task changed, then the plan of yesterday: person, days, history, rights and accounts stay. The rows: `test_i07_…` in `test_team_tables.py` |
| I08 | T117, T118, T127 | Every address with every role, without the page: `test_t117_every_address_…` and `test_i08_…` in `test_rights.py`, `test_i08_…` in `test_accounts.py`; closing ends the session: `test_r056_closed_…`, `test_r054_…` |
| The clock test of p22 | T121 | 6 days in all, 3 with the last, and the same a day later |
| p22, handing over before closing | T118, T127 | The account closes with its tasks handed over |
| P058, the action ring | by itself | `test_ring.py`: each their own, only addresses of Nexus, the limits, two windows. `src/ring/ring.test.tsx`: what it is about, what stands in it, macros, rights. `e2e/ring.spec.ts`: the wheel, the keys, a finger, the edges, light and dark |
| P062 to P064: marks, stars, notes | T150 | `test_marks.py`: which plan it is held against, better and worse, an excluded material in none of them, one notice for all, sent twice, whose note it is. `src/pages/marks.test.tsx`: every page that has them, the star that goes back when it is refused, the page Following. `e2e/marks.spec.ts`: light and dark, a desk and a phone, keys and a finger |
| P066, reports changed by words | T152 | `test_report_look.py`: every report with a set-up, its figures against its rows, colours and bars, the same in Excel, Undo, Original, two windows, a plan without the column. `test_ai_report_changes.py`: what is refused and with which words, whose numbers, whose names, one step at a time, stopped, asked twice, an excluded material. `test_report_answers.py`: the answers the pages are tried on are those of the server. `src/run/reports.test.tsx`: each step seen on the page, stopped, refused, another window, off the list and back. `e2e/my-reports.spec.ts`: light and dark, a desk, a low window and a phone |
| P067, reports built by words and shown to everyone | T153 | `test_ai_report_new.py`: every row of 40 made-up plans against the rows of its page counted another way, every table as a report, what counts another table, Requirements, Excel, the first of many, limits and names that nobody said, stopped half way, one Undo, who sees it, two Super Admins, one in the place of the other, off for everyone, views, tasks, names that stay private, an excluded material, days that were said, a state that is not that of the other table. `test_rights.py`: every address. `src/run/built.test.tsx`: each step on the page, what a colleague sees, every state of the strip, a long report, what is asked for again. `e2e/my-reports.spec.ts`: light and dark, a desk and a phone |
| P070, the tour | by itself | `src/tour.test.tsx`: when it comes, each step and its page, back, skipped, once, by right, where its card stands. `e2e/tour.spec.ts`: what is lit on three screens, light and dark, by keyboard. `e2e/nexus.spec.ts`: once at the running Nexus, also at another computer |
| P071, what a person set | by itself | `test_own.py`: each their own, also who only looks, the limits, taken back. `src/own.test.ts`: sent once and in turn, tried again, also when the page is closed, nothing for whoever signs in next, what this browser had before |
| P072, text and spacing | by itself | `src/size.test.tsx`: chosen, kept, set back, and a pulled column that keeps its place in every size. `e2e/size.spec.ts`: every page in the largest letters, on a desk and a phone. `e2e/overview.spec.ts`: Overview on paper, as many sheets in the largest letters, and its drawing there |
| P074, the story of a page | by itself | `src/stories.test.tsx`: all nine told to the end, also with no order, one order and nothing short; its figures against those of the page, its ways against the rows they open, the next chapter with the same months, keys, a failed answer. `e2e/story.spec.ts`: whole and readable on three screens, in the dark, in the largest letters |
| P076, ticked rows | by itself | `src/ticks.test.tsx`: the sums, what is not known, the file and its order, the one task and its length, a supplier ticked whole, filters, no ticks on a phone; by right in `src/rights.test.tsx`. `e2e/ticks.spec.ts`: whole and over nothing on five lists, from 700 to 1440, in the dark, in the largest letters, on paper, by keyboard |
