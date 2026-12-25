# T083 · Excluded materials in the judgement
State: done. After: T082, T051, T055, T056, T081. Feature: P042, P043. Rules: R042, R043, R044. Batch: 3.
Release: 2. Book: C40, C41, C42, A47, A48, A49, I06; p12, p13.

## What
An excluded material raises no alert, holds no order and asks for no purchase. Its need, stock, deliveries and balances stay the same.

## Why now
Bolts that the workshop buys itself hold orders on the page that could start.

## How
`engine/readiness.py` and `engine/steps.py` take a set of codes and judge the rest. `engine/advice.py` gives no action for them, and the views of Materials (“runs short” and so on), the stored number of orders that wait, Call suppliers and Buy (T055), Today (T056), what if material changed hands (T051) and “newly short” in the preview (`store.summarise`, both plans by the list of now) leave them out; the report of late deliveries is held to it in T089. The view All of Materials shows them with “left out”. `engine/allocate.py` does not know them. After a change the worker judges the plans again by the road of T052, the one in use first; the revision does not change, `Site.exclusions` does, and exports ask for both (p23). `store.lines` keeps its rows by plan and months in each process of the server: its key gets `Batch.written`, since a published plan can now change in place. A page says that a plan is being judged again while its `judged` is not `Site.exclusions`.
Every road that works a plan out again (T052, this one, T086) goes through one function, and so does a new upload. It reads the files, the deductions of that plan and the excluded codes, works out, and writes with `Site` locked, all in one transaction: the rows, `written` one higher, `judged`. If the list or the deductions changed since it read them, it writes nothing and begins again. If the plan was `due`, that ends here, and when it is the plan in use the revision grows by one: whichever road came first, a figure never changes under the old revision.

## Done when
- Only one excluded code is short: the order is Ready Now, and says “1 material left out” with its code. The code stands in none of: runs short, Call suppliers, Buy, Today, “newly short”; each has its test. Its late delivery stays in the panel of the material. Taken back in without supply: Uncovered Shortage. Every quantity is the same before, between and after (A49, I06).
- Copper and a core are short as well: both alerts stay (A47).
- All materials of an order are excluded: “No material lines”, with the number that is left out (p12).
- The order still has a line that cannot be read: Data Issue as before; nobody can leave out what has no code.
- A parts order: its excluded materials do not hold its parent either.
- Deduct, then exclude, then a new version of the calculation: the deduction still holds after each.
- Both processes of the server answer with the new state after a change; a test asks each. One of them is asked after the list changed and before the worker is done: it does not keep the old rows.
- The list changes while the worker is working: the end is that of the newest list.
- While the plan is being judged again the pages say so, and no page mixes the old and the new state.

## Test
- `test_t083_…` in the new file `backend/tests/test_left_out.py`.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
On 24 December 2026. How it runs: `docs/system.md`, “Excluded materials”.
- **The word on the pages is “Excluded”**, also in the files (“1 material excluded”), as the book says it, where the papers and the drawing have “left out”. So T093 can speak with one word.
- `readiness.counting()` is the one place that knows which lines judge; `allocate.py` only marks what is excluded and gives stock and deliveries out as before. An order without a Start, or with a line that nobody can read, stays Data Issue.
- `jobs._written` is the one road of an upload and of a published plan. `store.judge` changes only what the list can change; no quantity is written again.
- A preview that waits is compared again with the new list, so “newly short” speaks of the list of now on both sides.
- The pages ask with the header `Nexus-Written`. When the plan was judged again meanwhile the answer is 409 `stale`, all of the page is read again, and it says so. The line with the day of the files says “being judged again” until then, and so does a file that is taken in between.
- An excluded material that is short stands in Material Explorer under All, in Material Plan and in Shortage Analysis for whoever looks for it; what would be red or amber about it has the quiet tone.
- With an empty list no answer and no file has a word or a figure more; only `/api/revision` says `written` and `judging`.

Run: `test_left_out.py` (35 with those of T084). The judgement against a slow and simple one of its own on 2,000 random plans, and against the plan without the material on 1,300. With an empty list 150 random plans and a made-up plant gave the same as the version before in 7,950 answers, 1,484 of them Excel files. At that size the list answers in under 0.1 s and the plan is judged again in 7 to 9 s; 73 changes in 25 s ended in the state of the last.

## Review
ok: read and tried by separate agents who did not build it, 25 December 2026. Nothing found that stops it: with an empty list every answer is the one of before. Later one state was told wrongly beside an excluded material; repaired in 4c3f91c and read again at 2e2eca0.
