# T021 · The road to the server, with a key that can only release Nexus
After: T014, T020. Piece: 1.

## Why
The owner asked for releases that happen by themselves after his yes, and said yes to the key on 23 December 2026.

## How
A key whose only power is to start `scripts/release.sh`. Nothing is released before his yes to this piece.

## Done when
- The key opens no shell and runs nothing else.
- The key itself stands only in the secrets of the repository.

## Test
Tried on the server

## Built
Changed on the way: no key that opens the server is made. GitHub moves the branch `live` when every check of main has passed, and the server looks for it every minute with a key that can only read this repository (`scripts/follow.sh`). A key that starts one command would still have been a door into a server on which the factory's own application runs.

Played with a stand-in for docker: a good version is taken once, a bad one is put back and not tried again, a version whose checks have not passed is left alone. The two clocks were written and taken away again in a folder for trying.

Waits for the owner's yes to this piece: making the reading key, installing on the server, moving `main`.
