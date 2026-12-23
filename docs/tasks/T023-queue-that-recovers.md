# T023 · An upload cannot get stuck, and only a fresh preview is published
After: T019. Piece: 1. Found by: the review (T019).

## Why
The database went away for six seconds in the middle of a calculation, and every later upload was refused until the server was started again. A preview could be published after its hour, or over a newer plan than the one it was compared with.

## Done when
- After a database outage the worker takes the upload up again by itself.
- An upload that only waits can be dropped.
- A preview older than an hour, or compared with another plan than the one in use, is not published.

## Test
`test_t023_…` in `test_server.py`

## Built
Not yet.
