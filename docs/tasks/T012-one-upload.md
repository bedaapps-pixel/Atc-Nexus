# T012 · A refused upload does not come back
After: T004, T008. Piece: 1.

## Why
Files are refused, better ones are uploaded and published, and then “The last files were not taken” stands on the page again, for up to a day.

## How
There is one place for an upload that is not published. A new one takes it, whatever became of the one before, and the database allows no second.

## Done when
- After a refused upload and then a published one, the page shows no upload.
- An upload that is being worked out is still not pushed aside.

## Test
`test_t012_…` in `test_server.py`

## Built
Not yet.
