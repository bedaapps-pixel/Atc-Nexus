# T073 · An older day is always refused
State: done. After: none. Feature: P037. Rules: none of its own. Batch: 2.
Release: own. Book: p5; A45.

## What
Files with an earlier day than the plan in use are refused, the same files too. The page says why and what to do, and the day is plain to see before publishing.

## Why now
The owner, 24 December: as the book has it. T045 had let the same files through with an earlier day.

## How
`planning/views.py` (`_same_files` no longer opens the way in the upload and in `publish`; `_older` gets new words), the page Data and its preview. `docs/system.md`, `docs/design.md` and `docs/tests.md` promise the exception: put right with it. T045 gets a line that says what replaced it. The way out of a wrong day that is published: a kept plan whose day is not after the right one is used again, which the book allows (p5), then the files are sent with the right day. Going back brings the classification of that plan back too, so the fifth file is sent again when the two differ. A release of its own.

## Done when
- The same files and other files with an earlier day: both refused, on upload and on publishing; the plan in use stays.
- The same day with other files is allowed, as before; the same files with the same day are refused as before. The same files with a later day are allowed.
- The message says of which day the plan in use is, and which day was chosen; and what to do if the day in use is wrong: it names the newest kept plan (the one published last) whose day is not after the chosen one, to be used again, then these files with the right day, and the classification with them whenever the plan in use has another one than the plan it names, whichever upload brought it. When no kept plan is old enough, it says that only a day from the one in use on can be published.
- Before publishing the day stands large, as a weekday with its date and “9 days before today”, beside the day of the plan in use; the button says it too: “Publish the plan of Wed 16 Dec 2026”.
- A plan published with a day that is too late is put right in a test by those two steps, and the figures are those of the right day; once with a new classification, once when the plan before it carries the same wrong day, and once with both: the classification came with that plan between.

## Test
- `test_t073_…` in `backend/tests/test_review.py`, in place of the lines of `test_t045_…` and `test_t049_only_the_classification_…` that let the earlier day through; `frontend/src/pages/data.test.tsx`; the browser test of publishing.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
`_same_files` only finds the very files of the very day now; `_older` refuses every earlier day, on upload and on publishing, and names the plan to go back to out of the same list as the page (`kept_plans`). The classification is asked for when its content differs between the two plans, so it does not matter which upload brought it. The preview has the two days as `Figures`. No table changed; `/api/data` says two things more, `tooOld` of a preview and `otherClassification`.

Different from the plan: when the plan to go back to was made from these very files for this very day, using it again is all, and the message says that. A preview that became the older one says so before anybody presses, and has no button to publish; its files are not uploaded again, only compared. The message also says when the named plan was published, since two kept plans can have one day. The case “the page is told, and the preview stays” of a preview that became older has its own tests.

After going back, the page itself says that the plan which was left has another classification, over the form and in the preview, until the next plan is published (`otherClassification`). Every plan that was left since the last publication is looked at; it is named only when its classification was sent later than the one in use, and of several the one sent last. They are compared by their file: the same classification saved once more in Excel counts as another.

Left: when the upload that brought a classification is no longer kept (more than ten later publications), the page can miss it: 2 of 414 made-up cases. The hour in the message is that of Riyadh, the hour in the list that of the computer; they differ on a computer set to another zone.

Run on 24 December 2026: 332 tests of the server and 88 of the pages, nine of the first new ones seen failing before; `data.test.tsx` is new. The twelve browser tests, one of them new, with files of the plant's size. The preview and the refusal looked at in Chrome with made-up answers at 1440, 1280 and 390, light and dark: nothing moves sideways. The whole on this machine (PostgreSQL 16, gunicorn, the worker): a wrong day with a new classification was put right by hand in the browser, by the two steps of the message, at 1440, 1280 and 390, light and dark.

## Review
ok: four readings by people who did not build it, 24 December 2026; the first three each found something, and it is repaired. The last: 3,264 states over 181 random histories, never a false warning, and the plan that is named always has the newest classification.
