#!/usr/bin/env bash
# Proves, on the stack of try.sh, that nobody fills or stops Nexus from outside: requests that are too large, that are cut
# off, that stop in the middle; and that strangers who sign in all the time keep nobody out. And that an upload of the
# largest files that are allowed goes through.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/try.env
trap 'docker compose exec -T app python manage.py account limits --close >/dev/null' EXIT
echo 'Try-Limits-2030' | docker compose exec -T app python manage.py account limits --super-admin >/dev/null
started() { docker compose logs --no-color app | grep -c "Booting worker"; } # one more for each that was killed
BEFORE=$(started)

python3 - "$NEXUS_PORT" <<'PY'
import datetime, http.client, itertools, json, os, re, socket, subprocess, sys, threading, time

PORT, MB, PASSWORD = int(sys.argv[1]), 1024 * 1024, "Try-Limits-2030"
EDGE = "limits-of-the-trial"
cookies = {}


def ask(method, url, body=(b"",), kind="application/json", length=0, cut=False):
    """One request on a connection of its own, the body in pieces. With `cut` it is hung up before the answer."""
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=60)
    c.putrequest(method, url)
    c.putheader("Cookie", "; ".join(f"{k}={v}" for k, v in cookies.items() if k != "token"))
    c.putheader("X-CSRFToken", cookies.get("token", ""))
    c.putheader("Content-Type", kind)
    c.putheader("Content-Length", str(length))
    c.endheaders()
    sent = 0
    try:
        for piece in body:
            c.send(piece)
            sent += len(piece)
    except OSError:
        pass  # the server has answered and hung up
    if cut:
        return c.close()
    r = c.getresponse()
    for one in r.headers.get_all("Set-Cookie") or []:
        name, value = re.match(r"([^=]+)=([^;]*)", one).groups()
        cookies[name] = value
    return r.status, json.loads(r.read()), sent


def say(url, **data):
    """What a page sends, and then the token of its next request."""
    body = json.dumps(data).encode()
    answer = ask("POST", url, [body], length=len(body))
    cookies["token"] = ask("GET", "/api/me")[1]["csrf"]
    return answer


def files(*sizes):
    """An upload: its length, and its pieces. No Excel files, so the worker refuses them, and no plan is made."""
    day = f'--{EDGE}\r\nContent-Disposition: form-data; name="cutoff"\r\n\r\n{datetime.date.today()}\r\n'.encode()
    head = '--%s\r\nContent-Disposition: form-data; name="files"; filename="%d.xlsx"\r\n\r\n'
    heads, end, piece = [(head % (EDGE, i)).encode() for i in range(len(sizes))], f"--{EDGE}--\r\n".encode(), os.urandom(MB)

    def pieces():
        yield day
        for n, size in enumerate(sizes):
            yield heads[n]
            for _ in range(size):
                yield bytes([n]) + piece[1:]  # no two files are the same
            yield b"\r\n"
        yield end

    return sum(sizes) * MB + len(day) + sum(len(h) + 2 for h in heads) + len(end), pieces()


def upload(*sizes, url="/api/uploads", cut_after=None):
    length, pieces = files(*sizes)
    if cut_after:
        pieces = itertools.islice(pieces, cut_after)
    return ask("POST", url, pieces, f"multipart/form-data; boundary={EDGE}", length, cut=bool(cut_after))


def inside(what):
    return subprocess.run(["docker", "compose", "exec", "-T", "app", "sh", "-c", what], capture_output=True, text=True, check=True).stdout


def wants(what, good, seen):
    print("ok:" if good else "FAILED:", what, seen, flush=True)
    if not good:
        sys.exit(1)


def empty(after):
    for _ in range(20):  # a cut request is noticed a moment later
        left = inside("find /tmp -type f")
        if not left:
            break
        time.sleep(0.5)
    wants(f"/tmp is empty after {after}", not left, left)


cookies["token"] = ask("GET", "/api/me")[1]["csrf"]
for url, says in (("/api/uploads", 401), ("/api/sign-in", 413)):
    status, _, sent = upload(1000, url=url)
    wants(f"1,000 MB from nobody to {url}: refused before it is read", status == says and sent < 50 * MB, (status, f"{sent // MB} MB went out"))
empty("two of 1,000 MB from nobody")

say("/api/sign-in", name="limits", password=PASSWORD)
say("/api/password", old=PASSWORD, new=PASSWORD + "-own")
status, _, sent = upload(33, 33, 33, 33, 33)
wants("five files that are too large together: refused before they are read", status == 413 and sent < 50 * MB, status)
before = ask("GET", "/api/data")[1]["upload"]
for arrived in (60, 100, 150):  # the last one after four whole files: enough for an upload, had nobody looked
    upload(31, 31, 31, 31, 31, cut_after=arrived)
empty("three uploads that were cut")
wants("no upload came of them", ask("GET", "/api/data")[1]["upload"] == before, "")
t = time.time()
status, answer, _ = upload(31, 31, 31, 31, 31)
wants("five files of 31 MB are taken", status == 200, (status, answer, f"{time.time() - t:.1f} s"))
empty("the upload")
for _ in range(60):
    if ask("GET", "/api/data")[1]["upload"]["state"] == "refused":
        break
    time.sleep(0.5)
say(f"/api/uploads/{answer['id']}/withdraw")

head = f"POST /api/sign-in HTTP/1.1\r\nHost: localhost\r\nCookie: nexus_csrf={cookies['nexus_csrf']}\r\nX-CSRFToken: {cookies['token']}\r\n"
for what, start in (("that send nothing", ""), ("that stop in the head", head), ("that stop in the body", head + "Content-Length: 90\r\n\r\n{")):
    held = [socket.create_connection(("127.0.0.1", PORT)) for _ in range(40)]
    for s in held:
        s.sendall(start.encode())
    time.sleep(0.5)
    waits = []
    for _ in range(4):
        t = time.time()
        try:
            ask("GET", "/api/health")
        except OSError:
            pass
        waits.append(round(time.time() - t, 1))
    for s in held:
        s.close()
    wants(f"forty requests {what} keep nobody waiting", max(waits) < 5, (waits, "s"))

# Sixty strangers who sign in without a pause, and somebody who has used this browser before.
own, on, said = dict(cookies), True, []
new = {k: v for k, v in cookies.items() if k in ("nexus_csrf", "token")}


def stranger(n):
    head = {"Cookie": f"nexus_csrf={new['nexus_csrf']}", "X-CSRFToken": new["token"], "Content-Type": "application/json"}
    for i in itertools.count():
        if not on:
            return
        try:
            c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=60)
            c.request("POST", "/api/sign-in", json.dumps({"name": f"stranger-{n}-{i}", "password": "no"}), head)
            said.append(json.loads(c.getresponse().read())["code"])
        except OSError:
            said.append("nothing")
        time.sleep(0.2)


crowd = [threading.Thread(target=stranger, args=(n,)) for n in range(60)]
for one in crowd:
    one.start()
time.sleep(3)
waits, came = [], []
for _ in range(5):
    t = time.time()
    ask("GET", "/api/health")
    waits.append(round(time.time() - t, 1))
    cookies.pop("nexus_session", None)
    t = time.time()
    came.append((say("/api/sign-in", name="limits", password=PASSWORD + "-own")[0], round(time.time() - t, 1)))
on = False
for one in crowd:
    one.join()
seen = {code: said.count(code) for code in set(said)}
wants("sixty strangers who sign in all the time keep nobody waiting", max(waits) < 2, (waits, "s", seen))
wants("and who is known comes in", all(status == 200 and took < 15 for status, took in came), came)
wants("they are told so, one by one or at once", set(seen) == {"wrong", "busy"}, seen)
PY
[ "$(started)" = "$BEFORE" ] || { echo "FAILED: the application was killed and started again" >&2; exit 1; }
