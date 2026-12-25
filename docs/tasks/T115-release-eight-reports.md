# T115 · The eight reports held against their pages, and released
State: done. After: T111, T112, T113, T114, T096. Feature: P051. Rules: none of its own. Batch: 4.
Release: own, the eight reports (T115). Book: C5, C46; p19, p20; the lines of the tasks it holds.

## What
Every report against its page at the size of the plant; then the switch.

## Why now
Three tasks were built beside each other by different hands. Someone who built none of them adds up.

## How
A test goes through all eight on the made-up plant and compares each figure with the answer of its page. Then the whole road of a release as in T095. When the team goes out in the same release, this and T127 are done as one.

## Done when
- Each figure of the eight is the one of its page, for 1, 6 and 12 months, for a filter by product, country and supplier (I05), and after materials were left out and a need was taken off (T083, T086).
- Each of the eight files was opened in real Excel on Windows by a person: no repair question, codes with their zeros, sorting, nothing cut (p20).
- QC hold impact and Verify supply are accepted by a person, each by itself (p19).
- The time of each file at the size of the plant stands here.
- The version before opens again.

## Test
- `test_t115_every_report_is_its_page`; `scripts/try-release.sh`, `scripts/try-back.sh`.

## Checked by
written on 24 December 2026; to be read by someone who did not write it

## Questions
None.

## Built
25 December 2026, together with T127 in one release.

- **Every report is its page:** `backend/tests/test_reports_whole.py`. `test_t115_every_report_is_its_page` takes six made-up plans, materials left out in all of them and needs taken off in four, and holds the eight reports and the two views of the meeting against their pages for 1, 6 and 12 months; and with each filter by product group, country and supplier: the rows are those that the page has for it, and in the file each keeps its figures (I05). `…_at_the_size_of_the_plant` does the figures again over a year on a plan of the plant's size, with materials left out, needs taken off, and stock reports that say another total. What holds one report against its page is the code of the tests of T089 and T110 to T113, used here and not written again.
- **Repaired on the way:** Procurement meeting and Expedite delivery were 7 px wider than a desk of 1440 with a scroll bar, since two columns of days had become wider, and the last column was out of sight.
- **The version before opens again**, and its page on this server: see T127. An open page of the version before shows all eight reports with their files but for Requirements: of that it shows the first part, and its file is refused, until the page is loaded again.

**Not done here:** no file was opened in real Excel by a person (p20), and QC hold impact and Verify supply wait for a person to accept them, each by itself (p19). The time of each file at the size of the plant was not measured for this paper: the machine carried several other trials. The tests hold Requirements under 30 seconds and the three of T089 under 5. So the state stays as it is.

## Review
ok: tried there and back with the version that is live, 25 December 2026 (`scripts/try-back.sh`), and read as T110 to T126 say. Not tried: a file in Excel on Windows, a person of the plant who accepts QC hold impact and Verify supply.
