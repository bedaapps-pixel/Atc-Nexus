"""What a person does on the first day, one after the other: signs in, uploads, looks, publishes, takes the Excel.

    first-plan.py URL DOMAIN [DAY FOLDER]    the temporary password of the account `setup` on the input

Without a day it only looks. Prints what came out, and no row of the plan. Nothing but Python's own library.
"""

import hashlib
import json
import secrets
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

URL, DOMAIN, *PLAN = sys.argv[1:]
cookies: dict[str, str] = {}
token = ""


def ask(where: str, data=None, kind="application/json"):
    """As a browser at the address would. On the server itself the way in through Traefik is played."""
    head = {
        "Host": DOMAIN,
        "X-Forwarded-Proto": "https",
        "Origin": f"https://{DOMAIN}",
        "Referer": f"https://{DOMAIN}/",
        "Cookie": "; ".join(f"{k}={v}" for k, v in cookies.items()),
        "X-CSRFToken": token,
    }
    if data is not None:
        head["Content-Type"] = kind
        data = data if isinstance(data, bytes) else json.dumps(data).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(URL + where, data, head), timeout=120) as r:
            for c in r.headers.get_all("Set-Cookie") or []:
                k, _, v = c.split(";")[0].partition("=")
                cookies[k] = v
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"{where}: {e.code} {e.read()[:400].decode(errors='replace')}")


def person(where: str, data=None) -> dict:
    global token
    answer = json.loads(ask(where, data))
    token = answer["csrf"]
    return answer


first = sys.stdin.readline().strip()
person("/api/me")
person("/api/sign-in", {"name": "setup", "password": first})
person("/api/password", {"old": first, "new": secrets.token_hex(24)})
print("Signed in, with a password chosen anew.")

if PLAN:
    day, folder = PLAN
    line, body = secrets.token_hex(16), b""
    for p in sorted(Path(folder).iterdir()):
        body += f'--{line}\r\nContent-Disposition: form-data; name="files"; filename="{p.name}"\r\n\r\n'.encode()
        body += p.read_bytes() + b"\r\n"
    body += f'--{line}\r\nContent-Disposition: form-data; name="cutoff"\r\n\r\n{day}\r\n--{line}--\r\n'.encode()
    ask("/api/uploads", body, f"multipart/form-data; boundary={line}")
    print(f"Uploaded: the files of {day}.")
    for _ in range(120):
        upload = json.loads(ask("/api/data"))["upload"]
        if upload["state"] not in ("waiting", "working"):
            break
        time.sleep(2)
    if upload["state"] != "ready":
        sys.exit(f"The files are {upload['state']}: {json.dumps(upload.get('problems'))[:400]}")
    ask(f"/api/uploads/{upload['id']}/publish", {"revision": json.loads(ask("/api/revision"))["revision"]})
    print("Worked out and published.")

plan = json.loads(ask("/api/materials?months=6"))
rows = plan["rows"]
short = [r["n"] for r in rows if "short" in r["conditions"]]
mark = hashlib.md5(json.dumps(rows, sort_keys=True).encode()).hexdigest()
print(f"Materials over six months: {len(rows)}, of them short: {len(short)}, mark {mark}")
book = ask("/api/materials.xlsx", {"revision": plan["revision"], "months": 6, "rows": short, "shown": "Short"})
print("Excel of the short ones:", "opens as a workbook" if book[:2] == b"PK" else sys.exit("not a workbook"), len(book))
