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
Not yet.
