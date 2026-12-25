"""Answers the questions that wait, a few at a time, and makes the reports that somebody wants at an hour. It runs in a
container of its own, the only one with the key of the provider: when it is down, or has no key, everything else in
Nexus goes on (compose.yaml)."""

import logging
import signal
import sys
import threading
import time
from collections.abc import Callable
from datetime import timedelta
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, close_old_connections, connection, transaction
from django.utils import timezone

from ahead import reading
from ai import provider, regular
from ai.asker import answer
from ai.models import KEPT_FOR, Ask, Paper, Setting, Talk
from team import faults

log = logging.getLogger("nexus.ai")
AT_ONCE = 3  # questions
SAY_SO_EVERY, CLEAN_EVERY, LOOK_EVERY = 30, 600, 15  # seconds
LEFT_ALONE = timedelta(minutes=12)  # longer than any question can take: whoever had it is gone
LEAVE_WITHIN = 50  # seconds that an answer still has when the container is told to stop
ALIVE = Path("/tmp/alive")  # noqa: S108  read by the check of the container (compose.yaml)


def take() -> Ask | None:
    """The one that has waited longest. Two who look at once never take the same."""
    with transaction.atomic():
        waiting = Ask.objects.select_for_update(skip_locked=True, of=("self",)).filter(state=Ask.State.WAITING)
        ask = waiting.select_related("talk__user").order_by("pk").first()
        if ask:
            ask.state, ask.began_at = Ask.State.WORKING, timezone.now()
            ask.save(update_fields=["state", "began_at"])
        return ask


def clean_up() -> None:
    now = timezone.now()
    lost = Ask.objects.filter(state=Ask.State.WORKING, began_at__lt=now - LEFT_ALONE)
    lost.update(state=Ask.State.FAILED, why="away", doing="", done_at=now)
    Ask.objects.filter(at__lt=now - KEPT_FOR).delete()
    Talk.objects.filter(at__lt=now - KEPT_FOR, asks=None).delete()
    Paper.objects.filter(at__lt=now - KEPT_FOR).delete()
    reading.clean_up()


class Assistant:
    def __init__(self, make: Callable[[], provider.Provider] | None):
        self.make = make  # None: there is no key, so nobody can ask
        self.stop = threading.Event()
        self.said = self.cleaned = float("-inf")
        self.has: set[int] = set()  # questions that are being answered here
        self.reads: set[int] = set()  # and replies that are being read

    def say_so(self) -> None:
        """The pages offer the assistant only while this is said."""
        now = time.monotonic()
        if now - self.said > SAY_SO_EVERY:
            Setting.now()
            Setting.objects.filter(pk=1).update(seen_at=timezone.now(), has_key=self.make is not None)
            ALIVE.touch()
            self.said = now
        if now - self.cleaned > CLEAN_EVERY:
            clean_up()
            self.cleaned = now

    def goes_on(self, one: Callable[[], object], every: float) -> None:
        """`one` again and again, whatever happens to it: at once while there was something to do, else after a rest."""
        while not self.stop.is_set():
            try:
                if one():
                    continue
            except DatabaseError:
                log.warning("the database did not answer as it should, trying again")
                close_old_connections()
            except Exception as e:
                faults.caught(e, "assistant")
                log.error("the assistant goes on after %s", type(e).__name__)
            self.stop.wait(every)
        connection.close()

    def answers(self) -> None:
        """One thread, with one question after the other."""
        of = self.make()

        def one() -> bool:
            if ask := take():
                self.has.add(ask.pk)
                answer(ask, of)
                self.has.discard(ask.pk)
                return True
            return reading.one(of, self.reads)

        self.goes_on(one, 1)

    def regulars(self) -> None:
        """Reports and alerts at their hour. In a thread of its own, so that a long one keeps nobody waiting; and it
        goes on without a key."""
        self.goes_on(regular.round_of, LOOK_EVERY)

    def run(self) -> None:
        threads = [threading.Thread(target=self.answers, daemon=True) for _ in range(AT_ONCE if self.make else 0)]
        threads.append(threading.Thread(target=self.regulars, daemon=True))
        for t in threads:
            t.start()
        while not self.stop.is_set():
            try:
                self.say_so()
            except DatabaseError:
                log.warning("the database did not answer as it should, trying again")
                close_old_connections()
            self.stop.wait(2)
        until = time.monotonic() + LEAVE_WITHIN
        for t in threads:
            t.join(max(0, until - time.monotonic()))
        # Whoever asked reads at once that it was cut off, and can ask again.
        left = Ask.objects.filter(pk__in=[*self.has], state=Ask.State.WORKING)
        left.update(state=Ask.State.FAILED, why="away", doing="", done_at=timezone.now())
        reading.cut_off(self.reads)


class Command(BaseCommand):
    help = "Answers questions to the assistant until it is stopped"

    def add_arguments(self, parser):
        parser.add_argument("--try-key", action="store_true", help="only try the key that comes in, for nothing")

    def handle(self, *args, **options):
        if options["try_key"]:
            return self.try_key(sys.stdin.readline().strip())
        key, model = provider.key(), provider.chosen_model()
        assistant = Assistant((lambda: provider.Claude(key, model)) if key else None)
        for s in (signal.SIGTERM, signal.SIGINT):
            signal.signal(s, lambda *_: assistant.stop.set())
        log.info("the assistant is here, %s", f"with {model}" if key else "without a key")
        assistant.run()

    def try_key(self, key: str) -> None:
        """For scripts/server/ai-key.sh. The key comes in by the input, and is never said again."""
        try:
            provider.Claude(key, model := provider.chosen_model()).tried()
        except provider.Away as e:
            said = {"away": "The provider did not answer. Try again in a while."}
            raise CommandError(said.get(e.why, "The provider does not take this key.")) from None
        self.stdout.write(f"The provider takes this key, with {model}.")
