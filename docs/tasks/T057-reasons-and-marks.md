# T057 · Why an order did not start, and which message was copied
State: planned. After: T052. Feature: P029, P026. Rules: R032. Batch: 2.
Release: 1. Book: p21 (the server decides who may, the record of changes), p22 (two people at once); the reason itself is not in the book.

## What
Whoever may publish writes a reason to one order or to many at once, and the copy of a message leaves its day.

## Why now
915 ready orders have a start that has passed. Without a reason they look the same every day.

## How
New file `backend/planning/notes.py`. Written with the version that was read; `Event` says who, when and what it was before. A reason stays with the number of the order over later uploads.

## Calls
`POST /api/notes/reasons {orders: [{ref, version}], choice, words}` and `POST /api/notes/messages {supplier, version}` → the new notes. 403 without the right to publish, 409 `changed` with the note that stands there now, Choices: waits for a part or a machine; started, Odoo is not up to date; postponed; not needed any more; another reason (with words). 400 for more than 500 orders, an unknown choice or words over 300 letters. Taking a reason back is a choice of its own.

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
ok: an independent reader who did not write the plan, 24 December 2026. The findings of the last reading are repaired; the repairs themselves were not read again.

## Questions
None.

## Built

## Review
