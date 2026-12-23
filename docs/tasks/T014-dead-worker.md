# T014 · A release with a dead worker is a failed release
After: T009. Piece: 1.

## Why
The release asks whether a worker was seen in the last five minutes. The answer is still yes from the worker of the version before, so a new one that dies at once passes, and the way back never starts.

## How
The worker's own container says whether it lives, from a sign that only it writes. The release waits for it like for the application.

## Done when
- `docker compose up --wait` fails when the worker cannot run.
- It succeeds with the real one.

## Test
`scripts/try-worker.sh`, part of the job `whole`

## Built
Before: a worker that ends at once passed, because the one before it was seen a moment ago. After: it stops the start.

`scripts/try-worker.sh` said “A worker that dies at once was taken for a good one” before, and passes now. It runs in the job `whole`.
