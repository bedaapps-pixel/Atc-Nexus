# T151 · What’s new
State: done. After: T126. Feature: P065.
Release: joint, with the first release of reports changed by the assistant.

## What
- A window that opens by itself, once for each person and release, and says in plain words what they can do now, with the way there.
- “What’s new” in the menu of the account: every release, the newest first.
- A check that refuses a release which changes Nexus and has no entry.

## Why now
The owner asked for it on 26 December 2026, for every application.

## How
`frontend/src/words/news.ts` holds the entries, `unread.ts` says which of them a person is told, `News.tsx` when the window opens. The window is `WhatsNew` of `hadi-ui`. What was seen is kept at the account under `news` (`own.ts`): no new table and no new answer of the server. `scripts/says-news.py` is the check, in the job `release`.

- Whoever is new has the tour, and is told from the next release on, also when they came by a link past the tour. Whoever was here before this release is known by the tour, and is told of this one; the older ones stand in the menu.
- It waits for the next page while something is being written, a window is open or steps are carried out. It never comes over the large screen.
- No step of Ask AI begins under it, as under any other window (`run/writing.ts`).
- A window that is left open keeps no page from being loaded again (`newest.ts`): it comes again then.

## Done when
- It comes once, is kept as seen by the button, by Escape and by a way to a page, and stays away on another computer.
- Several releases that were missed come together, the newest first.
- What needs a right that the account lacks is not told.
- A branch that changes a page without an entry is refused with words that say what is missing; one that changes only papers or tests passes, and so does one that goes back a version.

## Test
`frontend/src/news.test.tsx`, `frontend/e2e/news.spec.ts`, `backend/tests/test_says_news.py`.

## Left over
- A tab that was left open with the window from before a release, and closed after the newer one was seen elsewhere, brings the newer one once more. Harmless.
- For the library, with the Hadi project: that every application has this window, and the sign and the button that stands still in `WhatsNew`.
