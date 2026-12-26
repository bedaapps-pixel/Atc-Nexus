# T132 · My dashboard
State: done. After: T129, the assistant. Rules: R090, R091. Promise: P061.
Release: with the chats of Ask AI and its steps on the page.

## What
A third view of Overview that each person makes for themselves.

- **Cards** stand in rows that are always full: a figure, a chart, or a table with exactly the columns that were asked for. Thirteen are ready, each with the figures of a page that is there. Others are laid down by Ask AI in the person's words.
- **Arranging:** a card is pulled beside another or into a row of its own, the line between two shares the width, the line under a row gives it its height. All of it is in the menu of a card too, and Undo takes back thirty steps.
- **Slicers** over the whole of it: supplier, product group, state, month of Start, several choices in each. A card that knows nothing of one says so.
- **Shown to colleagues:** they look at it and change nothing. They hear of it in their notices, and may copy it to their own.

## Why
The owner asked for a tab that everybody builds by words, with tables and slicers, and chose that it can be shown (A061).

## How
- `backend/team/dashboards.py`: what is kept and for whom. Two tables; the whole is sent with the version it was read in. `add`, `take_off`, `change`, `move` and `slicer` are for Ask AI (`backend/ai/boards.py`; `ai.md`, “My dashboard, by words”).
- `backend/ai/cards.py`: `POST /api/dashboard/look` works every card out when somebody looks, by the same questions as Ask AI (`ai/query.py`), but without the provider. Nothing of a figure is kept. `team` asks it one thing alone, whether a card can be asked at all: the only place where it knows of `ai` (D029).
- One look has an end (`WORK_MOST`): a card that asks for more than is left is refused, and the others stand. The long report of requirements is read row by row, by one person at a time. A question that a later Nexus cannot ask any more is refused on its own card, and may stay where it is.
- A ring is offered only where each thing counts once and none is left out, and a chart that a limit cut says how many there are. The materials cover three months where one was asked for, as on the first page.
- **It cannot hold the server up.** One look of a person is worked out at a time, 24 cards at most. A second one waits three seconds and is then told to come again, which the page does by itself. A card that was refused only for the moment comes again with its button or the next change.
- A month in which nothing falls is 0 only between the first and the last month that the filters of the card let through.
- `past` holds what stood there before the last changes of Ask AI, so Undo has it in any window.
- Showing it is a change like any other: the version rises, so a window that has not heard of it neither gives nor takes.
- `frontend/src/dashboard.ts`: the arranging, without a page. `keeping.ts`: seen at once and sent in turn. `cards.ts`: what a card shows and where it leads. `pages/MyDashboard.tsx` and the `Dashboard*.tsx` beside it: the page.
- What is chosen stands in the address: `view=mine`, `of` (a colleague), `by-supplier`, `by-group`, `by-state`, `by-month`.
- The page offers to ask only when `adds` is on (`switches.ts`). What is typed there, or asked while it is open, is meant for it (`board` of the place of a question).

## Into the time
The two ready cards over dates are gone into as every other chart (A146, A167): the wheel, two fingers, + and −, and the line under the drawing. `InTime` in `pages/DashboardCard.tsx`; a card of one's own words is not.
- The orders by half month, week and day of their Start come from `look` with `near` (`_from_near` in `ai/cards.py`): the same rows as the months, under the same slicers and in the same states, so the parts of a month add up to it.
- The materials below zero go from the weeks into the days of one month, read where “Week by week” reads them (`/api/overview/weeks?near=`).
- A month that is gone into has no link: MO Readiness filters a Start by its month, and by nothing finer. Under a slicer that leaves months that do not follow each other the card stays as it is. As a table or lying bars it shows the whole.
- Where one stands is not in the address, because a dashboard has many cards: a page that is loaded anew shows the whole.
- A row that holds a drawing, a list or a ring goes no lower than 200 px (`highOf` in `dashboard.ts`), one of figures alone 120: lower, the drawing would lie over the words under it. A row kept lower by an older version is drawn at that.

## Done when
- Each ready card says the figure of the page it is taken from, and a link stands only where that page lists the very rows.
- A change of another window is never written over, and what was changed here meanwhile is one Undo away.
- After figures that did not come, none of other choices or months stand there.
- Whoever is not shown a dashboard is not told whether it is there.

## Test
`backend/tests/test_dashboards.py`, `test_dashboard_cards.py`, `test_dashboard_answers.py`, `test_ai_boards.py`; `frontend/src/dashboard.test.ts`, `cards.test.ts`, `keeping.test.tsx`; `frontend/src/pages/dashboard.test.tsx`; `frontend/e2e/dashboard.spec.ts`.
