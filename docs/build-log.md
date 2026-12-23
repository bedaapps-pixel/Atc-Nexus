# What went wrong while building piece 1

Plainly, for the factory: each with the stage that should have caught it. The dates are 23 December 2026.

## Defects that were in the code when I called it built

Found by the simplifying (T010 to T017), before anyone else had looked:

| Defect | Should have been caught by |
|---|---|
| The steps under an action counted orders outside the months on the page | A task with “Done when: the action is the sum of its steps” |
| “No delivery is open” stood above an open delivery | The same page read with awkward data, not only the easy sample |
| A refused upload came back after a better one was published | The plan: it said that a bad file replaces nothing, and not what happens to the bad one |
| A fault of the orders pointed to the stock file | A test that asks for the file and row, not only for the kind of fault |
| A release was called good while the worker was dead | The task of the release: play the failure, not only the success |
| The Data page said that it had read the plan again, and had not | Two windows in the test sheet, which did not exist |
| The Excel file ignored the sorting and the filter of the table | A promise in words (“Excel is the screen”) without a test |
| Two searches with two rules, and none on a phone | The drawing of the pages, which did not exist |

Found by the two reviewers (T023 to T033): 38 findings. The ones of weight: a line without a category disappeared (T024), “Enough” while an order waited (T025), a day in the past to ask a supplier for (T026), another material in the open panel after a new plan (T027), a hold file with nothing in it stopped every upload (T029), a release that could not go back over a change of the tables (T032). Nearly all are of one kind: **the easy case was right, and nobody had written down the awkward ones.** A list of awkward cases for each task (two people at once, the same thing twice, an empty file, something that is gone tomorrow) would have caught them before the code.

Found by comparing what the first comparison had left out: “Review hold” gave a figure that is not the one of the specification (T034). I had written “0 differences” over a comparison that did not cover the holds, the late deliveries and the checks. A comparison has to say what it does not compare.

Found by the look at safety: every account could publish. The rule was in the plan; the command that makes accounts was not read against it.

Found by testing the tests: 43 of 132 small faults put into the calculation were noticed by no test. The calculation was right at each of them.

Found by the check of the whole piece, by two readers who built none of it (`check-1-figures.md`, `check-1-pages.md`; T035 to T039): 9 and 15 findings, two of them heavy. They said “not ready”, after I had said it was done.

| Defect | Should have been caught by |
|---|---|
| A release that is cut off leaves Nexus down, and nobody is told | The task of the release. It played failures, and never an interruption. Now it is cut off at each of its steps |
| A full disk could empty the file with the secrets | The same list of awkward cases: “the disk is full” was not on it |
| Before publishing nobody saw what was found in the new files | Reading the plan line by line. Page 5 of the specification says “warnings”; my line P3 did not |
| Two of the four measures of a shortage were not given. The tests worked them out themselves and so passed whatever the program did | A test has to ask the program. A figure worked out inside a test proves nothing |
| Every overdue delivery was to be asked about, and 67 were not. I had seen it in the comparison, and written it into a comment of the tool only | A difference goes to the document with its rule, or it is a defect |
| Unknown shown as 0, in two places | The rule stood in the plan. It was repaired for deliveries (T024) and not looked for anywhere else: when a fault is found, look for its brothers |
| 22 of 29 faults in the server and the Excel file noticed by no test | I had tested the tests of the calculation only |
| Cut headings, again, in the panel. The test looked at the large table alone | The same: look for its brothers |
| On a phone the theme, the password and signing out could not be pressed: the menu lay behind the drawer. A fault of the library. Three readers and I had looked at the phone, and nobody pressed there; the browser test did when it was given the phone in the dark (T038) | The test sheet: “Account, in the menu” had no row for the phone |
| Sentences untrue in a state I had not looked at | A table of the states of each page, before the sentences are written |

## What I did wrong as the builder

- Piece 1 was built in one go, without a list of tasks. The method asks for one. The owner noticed.
- `build-line` and `arrange-screens` of the method were opened only after the pages were written, and `arrange-screens` again, whole, only before T038; `plan-app` was not opened, `plan-system` only for T042. `hadi` and `hadi-look` were read at the start.
- No drawing was shown before the code.
- Twice a task was recorded while a test was red, because the script that ran them did not stop. It does now.
- The tests on the server read a setting from my own shell and passed or failed with it. The tests now set it themselves.
- Made-up Excel files differed from one second to the next, by their date of making, so a test failed now and then.
- `umask` in the release would have made the files of the image unreadable to it. The release test caught it in the same minute, because it had just been told to look at the rights of files.
- One browser test sent the same file four times. After T031 the page rightly refused to send it, and the test hung: I had run the other tests and not this one, which only runs on GitHub.
- On a phone the page Data was wider than the screen, and “Publish” stood out of sight. The test asked only whether the window could be moved sideways, and there the page moves inside a box of its own. I had the picture and did not look at it until the pictures of all states were looked at one by one. The test now measures the box.
- Columns were made narrower by arithmetic, and their headings were cut. Only the picture showed it.

- A real code of a material went into a task file, as an example. A search for them before each commit would have caught it.
- A test for a rule was called done when it passed. Whether it fails without the rule was tried for the calculation only after a reader broke 27 rules and nothing noticed.
- Nothing asked what one person without an account can do to the whole server.

## What helped

- The comparison with the old results on the plant's own files after every change of the calculation: no figure moved without being meant to.
- Failing test first, for every repair.
- Reviewers who were not told what I thought.
- Pictures from the checks. This place has no browser, so without them nobody would have looked at a page.
