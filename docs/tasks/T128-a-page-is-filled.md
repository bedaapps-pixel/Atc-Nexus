# T128 · What a page holds fills its width
State: done. After: T126. Rules: none.
Release: the next one.

## What
On six pages the content stood at the left and half of a wide screen was empty: Data, How Nexus counts, Who may do what, My account, Notices, Guide. Now it reaches from edge to edge on every page, and a new page is held to it.

## Why now
The owner asked for it, for every page and from now on (A031).

## How
`.nx-pairs` and `.nx-form-page` in `frontend/src/app.css`; no block of a page has a width of its own any more. “The width of a page” in `docs/design.md`.

## Done when
- At 1440, 1920 and 2560 nothing ends before the far edge while the rest of its row is empty.
- On a phone the pages are as they were.
- The order of reading and of the keyboard is as it was.

## Test
- `frontend/e2e/fills.spec.ts`. On the version before it named these six pages and no other.
