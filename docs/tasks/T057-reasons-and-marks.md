# T057 · Why an order did not start, and which message was copied
State: done. After: T052. Feature: P029, P026. Rules: R032. Batch: 2.
Release: 1. Book: p21 (the server decides who may, the record of changes), p22 (two people at once); the reason itself is not in the book.

## What
Whoever may publish writes a reason to one order or to many at once, and the copy of a message leaves its day.

## Why now
915 ready orders have a start that has passed. Without a reason they look the same every day.

## How
New file `backend/planning/notes.py`. Written with the version that was read; `Event` says who, when and what it was before. A reason stays with the number of the order over later uploads.

## Calls
`POST /api/notes/reasons {orders: [{ref, version}], choice, words}` and `POST /api/notes/messages {supplier, version}` → the new notes: `{notes: [{about, choice, words, by, at, version}]}`, in the order that was sent. `version` is the one that was read, 0 where there was none; `supplier` is the key of the call, as in `GET /api/buying`. 403 `not_allowed` without the right to publish; 409 `changed` with the note that stands there now, `{code, message, notes}`, one for each that changed; 404 `gone` for an order or a supplier that is not in the plan in use. Choices: `waits`, `started`, `postponed`, `not_needed`, `other`, `back`: waits for a part or a machine; started, Odoo is not up to date; postponed; not needed any more; another reason (with words). 400 for more than 500 orders, an unknown choice or words over 300 letters. Taking a reason back is a choice of its own (`back`): the note stays, with who and when, and a page shows no reason then.

## Done when
- Two people write a reason to one order: the second sees what the first wrote and nothing is lost.
- 20 orders, one of them changed by now: none is written, and the answer names the one.
- Whoever only reads sees reasons and marks and has no button for a reason. Copying a message works for everyone; it leaves its mark only when whoever may publish copies it.
- After the next upload the reason still stands at the order.
- `Event` holds the reason before and after.
- Each scenario named in “Book” has a test here with the book's own figures, on this answer and not only on the calculation.

## Test
- `test_t057_…` in the new file `backend/tests/test_notes.py`, the first line with two connections at once.

## Checked by
ok: an independent reader who did not write the plan, 24 December 2026. A second reader went through the repairs, and what was found is repaired too.

## Questions
None.

## Built
`backend/planning/notes.py` and two lines in `nexus/urls.py`. `standing(kind, about)` gives the notes and `shown(note)` what a page is told of one: T053, T054 and T055 read them there. What it writes to 500 orders it writes with as many questions to the database as to one.

Chosen where the text left it open:
- All or none is one transaction. The rows are locked in one order, so two who write to the same orders wait for each other; two first reasons at the same moment are told apart by the database (`one_note`), and the second is told.
- 404 `gone` is new: a reason is only written to an order of the plan in use, a mark only for a supplier with a delivery that counts. Notes are never deleted, so nonsense would stay for good.
- “Another reason” needs words; the other choices may have some. Blanks at the ends are cut off.
- `Event` has a line for each order (`wrote_reason`, the number as its target) and for each mark (`copied_message`), with the note before and after.
- The same press twice: the second is told what stands there, and nothing is written twice.
- The right is asked for where all are (`call(publish=True)`), so its sentence is the one of every change: “Your account cannot change the plan.”

Found on the way: read together with the lock, a note that somebody else had just written was missing in the answer to the second, since its writer is another one by then. It is locked first and read after it.

Run on 24 December 2026: 34 tests in `test_notes.py`, two of them with two connections at once (the first reason, a later one); 17 faults put in one at a time, each noticed. With a made-up plan of 9,040 orders: a reason to 500 orders 52 to 70 ms, a mark 17 ms.
Left to the answers that show them: that whoever only reads sees the reason is tested with the list of orders (T053), the mark with the calls (T055).

## Review
ok: read and tried by separate agents who did not build it. On 24 December 2026 two of them at f59c2fc, one the server and one the pages; what they found is repaired in 99ea25a. On 25 December one held every line of the book against the joined program (afee7eb), and another read the program with what was repaired since (2e2eca0): nothing left of this task.
