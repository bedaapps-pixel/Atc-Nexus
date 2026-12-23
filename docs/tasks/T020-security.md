# T020 · Sign-in, upload and export are looked at for safety
After: T019. Piece: 1.

## Why
The company's planning data stands behind this.

## How
A look at the whole branch with that one question.

## Done when
- No finding of weight is left open.
- What is accepted is said.

## Test
The log

## Built
One reader who did not build this read the whole branch for safety (Claude Code's own security review, 23 December 2026). No finding of high weight; one of medium weight, repaired: every account made on the server could publish. Now an account only reads unless it is given the right.

Also done from its list: an account can be closed with one command, the files of the pages carry the same protection as the pages, a release writes the secrets file so that nobody else can read it for a moment, keeps its log on the server, and its lock is no longer in the shared folder for temporary files. Three tests failed before and pass now; the release test now looks at the rights of the files.

For T021: the key is locked with `restrict,command=`, and stands in a GitHub environment that only main can use. Left for the piece with accounts: a temporary password that ends by itself.

Not looked at, since it is on the server: Traefik's own settings, the rights of the folders, the other containers on its network.
