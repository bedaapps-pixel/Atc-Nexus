# Review 1: security

My own copy, commit 35da1c1, at http://localhost:8022. Tests green first: backend 147 passed, frontend 59 passed, hadi-check clean. Requests sent straight to the server, not through a page. Accounts: ann and omar may publish, rita only reads.

## What I saw

- **Every action as nobody, and with the temporary password.** As nobody, all of me, revision, data, findings, materials, material, materials.xlsx, uploads, publish, withdraw, use are 401 "sign in"; only health, me and the static page are open. With a fresh account that has not changed its password, every one of those is 403 "new_password"; only /api/password is let through. So no figure leaves without a sign-in, and a temporary password opens nothing but its own change (P10).
- **Every change as the reader (rita).** upload, publish, withdraw, use again, and findings-of-an-upload are all 403 "not_allowed", server-side, with no page needed (I08). The reader can still read materials and export Excel.
- **A record of someone else by its number.** /api/materials/<n>, /api/uploads/<n>/publish, /api/plans/<n>/use with other, huge (10^23) and negative numbers: a bad id is 404/409/400, never a leak or a 500. No id is a path to another batch; `n` is scoped to the batch in every table.
- **How the server knows who is asking, and whether it can be forged.** The session cookie is a random key; the row is kept under its sha256 digest (I confirmed the stored session_key is the digest of my cookie, and the DB holds only pbkdf2 hashes). A key I chose before signing in was not kept (no fixation). A changed cookie, or a password change, ends the session; closing an account and removing the publish grant both force a new sign-in. No X-Remote-User / Remote-User / Basic header is believed. CSRF: a POST with no token, or a foreign Origin, is 403; an evil Host header is 400.
- **Typed text that comes back as code.** I uploaded a plan whose every text cell, order ref, supplier, file name and the "shown" export label carried <script>, <img onerror>, =HYPERLINK, @SUM, +cmd and template markers. On the materials list, the panel, the data page (refused and preview) and the findings list the strings came back as literal text (React escaped them; the only <img>/<script> in the DOM is the app's own mark.svg logo). In the .xlsx the same strings are written with write_string, strings_to_formulas and strings_to_urls off, so "=1+1" and "=HYPERLINK(...)" are inert text; the file is served attachment, nosniff, with the spreadsheet type.
- **Uploads too large, of another kind, or built to harm.** Three files -> refused; six -> refused; a file over 32 MB and a zip that expands past 300 MB -> refused; formulas or error cells in a sheet -> refused; a non-xlsx -> refused. A 200 MB body sent with no sign-in got 403; container memory stayed ~135/768 MB and /tmp was cleaned, so the body is streamed to a temp file and dropped, not held in memory.
- **What errors, logs, exports and the repository give away.** 500s return a fixed {"code":"fault"} with no stack, even with NEXUS_DEBUG=1 (the wrapper catches every exception itself). /api/health gives only ok/version/worker. The repo holds no secret (.env is ignored, .env.example is blank, CI uses a dummy key, backups are AES256, pip-audit and npm audit run in CI). The container runs as uid 999, read-only root (I could not write /app), cap_drop ALL, no-new-privileges.

## Findings

1. **list.** Malformed input raises an unhandled 500 instead of a clean 400: a NUL byte in a name or in ?kind= (reaches psycopg), a lone surrogate in a name or "shown", Infinity/1e400 for months, and a deeply nested JSON array (RecursionError). Nothing leaks and the server stays up, but these are user input and should be refused at the door. Stage that should have caught it: input checks in `planning/web.whole`/`body` and `views` (no test feeds these).
2. **list.** A read-only account receives the pending upload's summary and its source file names through /api/data (the findings *detail* of an upload is correctly 403). Pre-publication data is visible to a viewer. Low: the plan defers the team and per-account visibility to piece 4. Stage: the `data` view returns the upload block to every signed-in user.
3. **list.** The sign-in limit is counted per client address across all names (20 in 15 min). A wrong-password flood from one address then returns 429 to everyone at that address, the correct password included, for a quarter of an hour; users behind one shared NAT share the budget. It is a safe-by-default choice, but it is a self-inflicted lock-out window worth naming. Stage: `web.let_try`; no test covers the right password after the limit trips.

## Not seen

- XSS and CSP in a real browser: there is none here. Tested with jsdom and by reading the sent CSP header (it allows 'unsafe-inline' for style only, which hadi-ui needs). Read, not seen for the live header under HTTPS.
- X-Forwarded-For trust behind the real Traefik: the trial runs with NEXUS_PROXIES=0, so the address comes from REMOTE_ADDR. I read the code: with PROXIES=1 it takes the last entry, which Traefik appends and a client cannot forge. Read, not seen.
- TLS, secure cookies and HSTS in effect: the trial is HTTP (NEXUS_HTTPS=0). The settings turn them on when HTTPS=1. Read, not seen.
- Backup encryption and the key kept off the server: no server here.

## For the others

- USE: a read-only account can export the Excel file (materials.xlsx is only "authenticated"); the spec wants a viewer's export to be "by grant", which the plan openly leaves to piece 4.
- CODE: a quantity over 10^12 or a date outside 2000-2099 is refused as a slip; worth a both-sides case in the engine table.
- LOOK: the CSP keeps 'unsafe-inline' for style; check it does not hide a contrast or colour-only signal.

## Verdict

ok (three list items, no stops).
