"""Accounts (T118): a Super Admin makes them, gives them a role and rights, a new temporary password, closes them and
opens them again; and everybody says of themselves what they like. An account is never deleted (R056).

Every change of an account is written in here one after the other, `manage.py account` too: whoever writes holds the
Super Admins that are open (`one_super_admin_stays`), and looks again whether they may.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from datetime import timedelta
from typing import Any

from django.contrib.auth.hashers import make_password
from django.contrib.auth.models import AbstractBaseUser
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Count
from django.http import HttpRequest, HttpResponse
from django.utils import timezone
from django.utils.crypto import salted_hmac

from planning import door
from planning.models import Event, SignInTry, User
from planning.sessions import SessionStore
from planning.web import UNREADABLE, Stop, body, call, counted_as, needs, note, one_address, readable, speaks_of, whole

from . import notices
from .acts import NEXUS
from .models import Grant, Photo, Profile, Turn
from .pictures import PHOTO_MOST, SIDE, NoPicture, picture
from .rights import GIVEN, RIGHT_WORDS, RIGHTS, one_super_admin_stays, rights_of, role
from .turns import hand_over, held_by, receiver

ROLES = ("super_admin", "engineer", "viewer")  # as the columns of `RIGHTS`
ROLE_WORDS = ("Super Admin", "Engineer", "Viewer")
NAME_MOST, SAID_MOST, EMAIL_MOST = 60, 100, 254
SAID = {"fullName": "The name", "position": "The position", "department": "The department"}
MADE_MOST = 30  # accounts and passwords in an hour by one person, so that a stolen session cannot fill the list
LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"  # none that is taken for another
LAST = "This is the last Super Admin who can sign in, so nothing was changed. Make somebody else a Super Admin first."
OTHER = "Somebody changed this account after this page read it, so nothing was done. Look at it as it is now."
GONE = "There is no such account."


# ------------------------------------------------------------------ what is told of an account


def profile_of(user: User) -> Profile:
    return Profile.objects.filter(user=user).first() or Profile(user=user, version=0)


def _shown(user: User, of: Profile, given: list[str], photo: Any) -> dict[str, Any]:
    """`version` grows with every change of the account, by whomever: it is 0 before the first one."""
    return {
        "id": user.pk,
        "name": user.username,
        "fullName": user.shown,
        "role": ROLES[role(user)],
        "given": given,
        "position": of.position,
        "department": of.department,
        "email": of.email,
        "photo": photo,
        "version": of.version,
    }


def stamp(at: Any) -> int | None:
    """Which photo it is, for its address: another one has another address."""
    return at and int(at.timestamp() * 1000)


def photos(**which: Any) -> dict[int, int | None]:
    return {pk: stamp(at) for pk, at in Photo.objects.filter(**which).values_list("user_id", "at")}


def accounts(**which: Any) -> list[dict[str, Any]]:
    """`given`: what was given by name and counts with this role. `last`: nobody else could give rights, so the role
    stays and the account stays open (R055)."""
    users = [*User.objects.filter(**which)]
    profiles = {p.user_id: p for p in Profile.objects.all()}
    given: dict[int, list[str]] = {}
    for user_id, right in Grant.objects.values_list("user_id", "right"):
        given.setdefault(user_id, []).append(right)
    tasks = dict(Turn.objects.filter(until=None).values_list("person").annotate(Count("pk")))
    pictures = photos()
    admins = {*User.objects.filter(is_superuser=True, is_active=True).values_list("pk", flat=True)}
    rows = []
    for u in users:
        has = [r for r, how in RIGHTS.items() if how[role(u)] == GIVEN and r in given.get(u.pk, ())]
        rows.append(
            _shown(u, profiles.get(u.pk) or Profile(user=u, version=0), has, pictures.get(u.pk))
            | {
                "state": "closed" if not u.is_active else "waits" if u.must_change else "open",
                "lastSignIn": u.last_login,
                "since": u.date_joined,
                "openTasks": tasks.get(u.pk, 0),
                "last": admins == {u.pk},
            }
        )
    return sorted(rows, key=lambda r: (r["state"] == "closed", r["fullName"].casefold(), r["id"]))


def _one(pk: int) -> dict[str, Any]:
    [row] = accounts(pk=pk)
    return row


# ------------------------------------------------------------------ what is sent


def _text(data: Mapping[str, Any], name: str, *, needed: bool = False) -> str:
    given = data.get(name, "")
    if not isinstance(given, str) or not readable(given):
        raise Stop(400, "bad_request", UNREADABLE)
    text = " ".join(given.split())
    if len(text) > SAID_MOST:
        raise Stop(400, name, f"{SAID[name]} has {SAID_MOST} letters at most.")
    if needed and not any(c.isalnum() for c in text):
        raise Stop(400, name, "Write the name of the person.")
    return text


def _email(data: Mapping[str, Any]) -> str:
    given = data.get("email", "")
    if not isinstance(given, str) or not readable(given):
        raise Stop(400, "bad_request", UNREADABLE)
    if email := given.strip():
        try:
            if len(email) > EMAIL_MOST:
                raise ValidationError("")
            validate_email(email)
        except ValidationError:
            raise Stop(400, "email", "This is no e-mail address. It may stay empty.") from None
    return email


def _said(data: Mapping[str, Any]) -> dict[str, str]:
    return {
        "fullName": _text(data, "fullName", needed=True),
        "position": _text(data, "position"),
        "department": _text(data, "department"),
        "email": _email(data),
    }


def _role(data: Mapping[str, Any]) -> tuple[int, list[str]]:
    """The role, and what is given beside it. What a role can never have, or has anyway, is no gift (R053)."""
    given = data.get("given", [])
    if data.get("role") not in ROLES or not isinstance(given, list) or not all(isinstance(r, str) for r in given):
        raise Stop(400, "bad_request", UNREADABLE)
    of = ROLES.index(data["role"])
    if any(r not in RIGHTS or RIGHTS[r][of] != GIVEN for r in given):
        raise Stop(
            400, "given", f"{ROLE_WORDS[of]}: one of these rights cannot be given there, so nothing was changed."
        )
    return of, [r for r in RIGHTS if r in given]


def _name(data: Mapping[str, Any]) -> str:
    """What one signs in with. A blank or a quotation mark in it could not be told from the words around it."""
    given = data.get("name")
    name = AbstractBaseUser.normalize_username(given.strip()) if isinstance(given, str) and readable(given) else ""
    fits = re.fullmatch(r"[\w.@+-]+", name) and any(c.isalnum() for c in name) and len(name) <= NAME_MOST
    if not fits or name.casefold() == NEXUS.casefold():
        raise Stop(
            400, "name", f"The name to sign in with has letters, digits and . _ - + @ only, {NAME_MOST} at most."
        )
    return name


def key_of(data: Mapping[str, Any], name: str = "key") -> uuid.UUID:
    """The press: a button that is pressed twice sends one key."""
    try:
        return uuid.UUID(data[name])
    except (KeyError, ValueError, TypeError, AttributeError):
        raise Stop(400, "bad_request", UNREADABLE) from None


def version_of(data: Mapping[str, Any]) -> int:
    if type(given := data.get("version")) is not int:
        raise Stop(400, "bad_request", UNREADABLE)
    return whole(given, "version", 0, 10**9)


# ------------------------------------------------------------------ writing


@contextmanager
def changing(by: User) -> Iterator[None]:
    """One change of an account after the other. Whoever was closed or lowered while they waited does nothing more."""
    with one_super_admin_stays(Stop(409, "last", LAST)):
        now = User.objects.filter(pk=by.pk).first()
        if now is None or not now.is_active:
            raise Stop(401, "sign_in", "Sign in to go on.")
        needs(now, "accounts")
        yield


def _read(pk: int, version: int | None) -> tuple[User, Profile]:
    """The account as the page read it, held until the change is written."""
    user = User.objects.select_for_update(no_key=True).filter(pk=pk).first()
    if user is None:
        raise Stop(404, "gone", GONE)
    profile = profile_of(user)
    if version is not None and profile.version != version:
        raise _with_account(Stop(409, "changed", OTHER), pk)
    return user, profile


def _with_account(stop: Stop, pk: int) -> Stop:
    """With the account as it is now, so that the page shows it and the person decides again."""
    stop.body["account"] = _one(pk)
    return stop


def touched(profile: Profile) -> None:
    profile.version += 1
    profile.save()


def sign_out_everywhere(user: User) -> None:
    """A session is kept under a digest and says inside whose it is, so each is looked at: there is one for each person
    who signed in within the last eight hours."""
    theirs = [
        s.pk
        for s in Session.objects.filter(expire_date__gt=timezone.now()).iterator()
        if SessionStore().decode(s.session_data).get("_auth_user_id") == str(user.pk)
    ]
    Session.objects.filter(pk__in=theirs).delete()


def _temporary(of: str, key: uuid.UUID) -> str:
    """The password that is shown once. It is made of the press and of the secret of this server, so that the second of
    two presses is told the same one and it still stands nowhere."""
    drawn = salted_hmac("nexus.temporary", f"{of}\n{key}", algorithm="sha256").digest()[:16]
    text = "".join(LETTERS[b % len(LETTERS)] for b in drawn)
    return "-".join(text[i : i + 4] for i in range(0, len(text), 4))


def _digest(by: User, password: str) -> str:
    """It keeps a processor busy, so it waits its turn as a sign-in does."""
    with door.turn(counted_as(by.username), own=True):
        return make_password(password)


def _is_that_press(by: User, user: User, password: str) -> bool:
    """Whether this very press made the password that the account has, and nobody has signed in with it yet."""
    if not user.is_active or not user.must_change:
        return False
    with door.turn(counted_as(by.username), own=True):
        return user.check_password(password)


def _not_too_many(by: User) -> None:
    since = timezone.now() - timedelta(hours=1)
    lately = Event.objects.filter(
        at__gt=since, who=by.username, what__in=("account_made", "password_given"), result=Event.Result.DONE
    )
    if lately.count() >= MADE_MOST:
        raise Stop(429, "too_many", f"{MADE_MOST} accounts and passwords in an hour are the most. Try again later.")


def _there(name: str) -> User | None:
    return User.objects.filter(username__iexact=name).first()


def make(by: User, name: str, of: int, given: list[str], said: dict[str, str], key: uuid.UUID) -> tuple[int, str]:
    password = _temporary(counted_as(name), key)

    def twice(there: User) -> tuple[int, str]:
        if _is_that_press(by, there, password):
            return there.pk, password
        raise Stop(409, "name", f"There is an account “{there.username}” already. Choose another name to sign in with.")

    _not_too_many(by)
    if there := _there(name):
        return twice(there)
    digest = _digest(by, password)
    with changing(by):
        _not_too_many(by)
        if (there := _there(name)) is None:
            user = User.objects.create(
                username=name,
                first_name=said["fullName"],
                password=digest,
                is_superuser=of == 0,
                engineer=of == 1,
                must_change=True,
            )
            _keep(user, Profile(user=user, version=0), said)
            Grant.objects.bulk_create(Grant(user=user, right=r, by=by) for r in given)
            note(by.username, "account_made", user.shown, ref=user.pk, name=name, role=ROLES[of], given=given)
            return user.pk, password
    return twice(there)  # the other of two presses was quicker


def _keep(user: User, profile: Profile, said: Mapping[str, str]) -> None:
    profile.position, profile.department, profile.email = said["position"], said["department"], said["email"]
    touched(profile)
    if user.shown != said["fullName"]:
        user.first_name, user.last_name = said["fullName"], ""
        user.save(update_fields=["first_name", "last_name"])


def _differs(user: User, profile: Profile, said: Mapping[str, str]) -> dict[str, Any]:
    """What is another one now, for the activity: before and after. Of an e-mail address only that it is another."""
    was = {"fullName": user.shown, "position": profile.position, "department": profile.department}
    other = {k: [was[k], said[k]] for k in was if was[k] != said[k]}
    return other | ({"email": True} if profile.email != said["email"] else {})


def rights_changed(by: User, user: User, before: dict[str, Any], after: dict[str, Any]) -> None:
    """Written in the activity, and told to whom it is about."""
    note(by.username, "rights_changed", user.shown, ref=user.pk, name=user.username, before=before, after=after)
    notices.tell([user], by, notices.RIGHTS, timezone.now(), **after)


def change(by: User, pk: int, version: int, of: int, given: list[str], said: dict[str, str]) -> None:
    with changing(by):
        user, profile = _read(pk, version)
        was_role, was_given = role(user), [*Grant.objects.filter(user=user).values_list("right", flat=True)]
        counted = [r for r in RIGHTS if r in was_given and RIGHTS[r][was_role] == GIVEN]
        other = _differs(user, profile, said)
        _keep(user, profile, said)
        if was_role != of:
            user.is_superuser, user.engineer = of == 0, of == 1
            user.save(update_fields=["is_superuser", "engineer"])
        Grant.objects.filter(user=user).exclude(right__in=given).delete()
        Grant.objects.bulk_create(Grant(user=user, right=r, by=by) for r in given if r not in was_given)
        if of > was_role:
            sign_out_everywhere(user)
        if other:
            note(by.username, "account_changed", user.shown, ref=pk, name=user.username, **other)
        if (was_role, counted) != (of, given):
            before, after = {"role": ROLES[was_role], "given": counted}, {"role": ROLES[of], "given": given}
            rights_changed(by, user, before, after)


def new_password(by: User, pk: int, version: int, key: uuid.UUID) -> str:
    if pk == by.pk:
        raise Stop(400, "own", "Change your own password under “My account”, with the one you have.")
    password = _temporary(f"{pk}", key)
    user, profile = User.objects.filter(pk=pk).first(), None
    if user is None:
        raise Stop(404, "gone", GONE)
    if (profile := profile_of(user)).version != version:
        if _is_that_press(by, user, password):
            return password
        raise _with_account(Stop(409, "changed", OTHER), pk)
    _not_too_many(by)
    digest, quicker = _digest(by, password), None
    with changing(by):
        _not_too_many(by)
        user, profile = _read(pk, None)
        if profile.version == version:
            if not user.is_active:
                raise Stop(409, "closed", "This account is closed. Open it first.")
            user.password, user.must_change = digest, True  # every session ends with this, and no browser is known
            user.save(update_fields=["password", "must_change"])
            sign_out_everywhere(user)
            SignInTry.objects.filter(name=counted_as(user.username)).delete()
            touched(profile)
            note(by.username, "password_given", user.shown, ref=pk, name=user.username)
        else:
            quicker = user
    if quicker and not _is_that_press(by, quicker, password):
        raise _with_account(Stop(409, "changed", OTHER), pk)
    return password


def close(by: User, pk: int, version: int, to: int | None) -> None:
    """`to`: who takes their open tasks, in the same step (R056). Who has none needs nobody."""
    with changing(by):
        user, profile = _read(pk, version)
        if not user.is_active:
            raise _with_account(Stop(409, "closed", "This account is closed already."), pk)
        tasks = held_by(user)
        if tasks and (to is None or to == pk):
            words = f"{user.shown} has open tasks: {len(tasks)}. Choose who takes them, then close the account."
            raise _with_account(Stop(409, "hand_to", words), pk)
        if tasks:
            person = receiver(to)
            for task in tasks:
                hand_over(task, person, by)
        user.is_active = False
        user.save(update_fields=["is_active"])
        sign_out_everywhere(user)
        touched(profile)
        note(by.username, "account_closed", user.shown, ref=pk, name=user.username)


def open_again(by: User, pk: int, version: int) -> None:
    """With the password and the rights it had. A session of before is not one of them."""
    with changing(by):
        user, profile = _read(pk, version)
        if user.is_active:
            raise _with_account(Stop(409, "open", "This account is open already."), pk)
        user.is_active = True
        user.save(update_fields=["is_active"])
        sign_out_everywhere(user)
        touched(profile)
        note(by.username, "account_opened", user.shown, ref=pk, name=user.username)


# ------------------------------------------------------------------ the addresses: accounts


def _about(request: HttpRequest, pk: int, what: str = "") -> None:
    user = User.objects.filter(pk=pk).first()
    speaks_of(request, user.shown if user else "", ref=pk, what=what)


@call("GET", right="accounts")
def listed(request: HttpRequest) -> dict[str, Any]:
    """With the table of rights: the page says what comes with a role, what can be given and what never."""
    table = [
        {"right": right, "words": RIGHT_WORDS[right], **dict(zip(ROLES, how, strict=True))}
        for right, how in RIGHTS.items()
    ]
    return {"accounts": accounts(), "rights": table}


@call("POST", right="accounts", act="account_made")
def add(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    name = _name(data)
    speaks_of(request, name)
    (of, given), said = _role(data), _said(data)
    pk, password = make(request.user, name, of, given, said, key_of(data))
    return {"account": _one(pk), "password": password}


either = one_address(listed, add)


@call("POST", right="accounts", act="account_changed")
def edit(request: HttpRequest, pk: int) -> dict[str, Any]:
    data = body(request)
    _about(request, pk)
    (of, given), said = _role(data), _said(data)
    before = next(iter(accounts(pk=pk)), None)
    if before and (before["role"], before["given"]) != (data["role"], given):
        _about(request, pk, "rights_changed")
    change(request.user, pk, version_of(data), of, given, said)
    return {"account": _one(pk)}


@call("POST", right="accounts", act="password_given")
def give_password(request: HttpRequest, pk: int) -> dict[str, Any]:
    data = body(request)
    _about(request, pk)
    password = new_password(request.user, pk, version_of(data), key_of(data))
    return {"account": _one(pk), "password": password}


@call("POST", right="accounts", act="account_closed")
def shut(request: HttpRequest, pk: int) -> dict[str, Any]:
    _about(request, pk)
    data = body(request)
    to = data.get("handTo")
    if to is not None:
        to = whole(to if type(to) is int else None, "handTo", 1, 2**31 - 1)
    close(request.user, pk, version_of(data), to)
    return {"account": _one(pk)}


@call("POST", right="accounts", act="account_opened")
def reopen(request: HttpRequest, pk: int) -> dict[str, Any]:
    _about(request, pk)
    open_again(request.user, pk, version_of(body(request)))
    return {"account": _one(pk)}


# ------------------------------------------------------------------ the addresses: oneself, and who is there


def _mine(user: User) -> dict[str, Any]:
    given = [r for r in rights_of(user) if RIGHTS[r][role(user)] == GIVEN]
    return _shown(user, profile_of(user), given, photos(user=user).get(user.pk)) | {"since": user.date_joined}


@call("GET", right="read")
def my_profile(request: HttpRequest) -> dict[str, Any]:
    return _mine(request.user)


@call("POST", right="read", act="profile_changed")
def set_profile(request: HttpRequest) -> dict[str, Any]:
    data = body(request)
    speaks_of(request, request.user.shown, ref=request.user.pk)
    said, version = _said(data), version_of(data)
    with transaction.atomic():
        user = User.objects.select_for_update(no_key=True).get(pk=request.user.pk)
        profile = profile_of(user)
        if profile.version != version:
            stop = Stop(409, "changed", OTHER)
            stop.body["profile"] = _mine(user)
            raise stop
        if other := _differs(user, profile, said):
            _keep(user, profile, said)
            note(user.username, "profile_changed", user.shown, ref=user.pk, name=user.username, **other)
    return _mine(user)


profile = one_address(my_profile, set_profile)


@call("POST", right="read", most=PHOTO_MOST + 1024, act="photo_changed", too_much="A photo has 100 KB at most.")
def set_photo(request: HttpRequest) -> dict[str, Any]:
    """The picture itself is what is sent. Nothing at all takes the one there is away."""
    user, data = request.user, request.body
    speaks_of(request, user.shown, ref=user.pk)
    if data:
        if len(data) > PHOTO_MOST:
            raise Stop(413, "too_large", "A photo has 100 KB at most.")
        try:
            kind, data = picture(data)
        except NoPicture:
            raise Stop(
                400,
                "photo",
                f"This is not a photo that Nexus takes: PNG, JPEG or WebP, {SIDE} by {SIDE}, and nothing else in it.",
            ) from None
        Photo.objects.update_or_create(user=user, defaults={"picture": data, "kind": kind, "at": timezone.now()})
    else:
        Photo.objects.filter(user=user).delete()
    note(user.username, "photo_changed", user.shown, ref=user.pk, name=user.username, taken_away=not data)
    return {"photo": photos(user=user).get(user.pk)}


@call("GET", right="read")
def people(request: HttpRequest) -> dict[str, Any]:
    """To whom something can be given: whoever has an open account. Neither their name to sign in with nor their
    e-mail stands here."""
    positions, pictures = dict(Profile.objects.values_list("user_id", "position")), photos()
    rows = [
        {"id": u.pk, "fullName": u.shown, "position": positions.get(u.pk, ""), "photo": pictures.get(u.pk)}
        for u in User.objects.filter(is_active=True)
    ]
    return {"people": sorted(rows, key=lambda r: (r["fullName"].casefold(), r["id"]))}


@call("GET", right="read")
def photo(request: HttpRequest, pk: int) -> HttpResponse:
    """Always as a picture: whatever is in it, a browser runs none of it."""
    found = Photo.objects.filter(user=pk).first()
    if found is None:
        raise Stop(404, "gone", "There is no photo.")
    response = HttpResponse(bytes(found.picture), content_type=f"image/{found.kind}")
    response["Content-Security-Policy"] = "default-src 'none'; sandbox"
    return response
