"""Works out the uploads that wait, and keeps the house in order. One of these runs beside the server."""

import logging
import signal
import time
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import DatabaseError, InterfaceError, OperationalError, close_old_connections
from django.utils import timezone

from ahead import history
from planning import jobs
from planning.models import Site
from team import faults

log = logging.getLogger("nexus.work")
SAY_SO_EVERY, CLEAN_EVERY = 30, 300
ALIVE = Path("/tmp/alive")  # noqa: S108  read by the check of the container (compose.yaml)


class Worker:
    """One round after another. Whatever the database does in between, the next round starts from what it holds."""

    def __init__(self) -> None:
        self.said = self.cleaned = self.fill_from = float("-inf")
        self.lost = True  # nobody knows yet what was being worked out when the program or the database stopped

    def round(self) -> None:
        now = time.monotonic()
        try:
            if self.lost:
                jobs.take_up_again()
                self.lost = False
            if now - self.said > SAY_SO_EVERY:
                Site.objects.filter(pk=1).update(worker_seen=timezone.now())
                ALIVE.touch()
                self.said = now
            if batch := jobs.next_batch():
                log.info("working out batch %s", batch.pk)
                jobs.work_out(batch)
                return
            if now - self.cleaned > CLEAN_EVERY:
                jobs.clean_up()
                self.cleaned = now
            # When nobody waits for anything else.
            if now > self.fill_from and (jobs.fill_steps() or history.learn()):
                return
        except DatabaseError as e:
            log.warning("the database did not answer as it should, trying again", exc_info=True)
            self.lost = True
            self.fill_from = now + CLEAN_EVERY  # it is tried three times: not all of them in the same bad moment
            close_old_connections()
            if not isinstance(e, (OperationalError, InterfaceError)):  # it is there: then the fault is ours
                faults.caught(e, "worker")
            time.sleep(4)
        except Exception as e:
            faults.caught(e, "worker")
            raise  # the container starts it again
        time.sleep(1)


class Command(BaseCommand):
    help = "Works out uploads until it is stopped"

    def handle(self, *args, **options):
        stop = []
        for s in (signal.SIGTERM, signal.SIGINT):
            signal.signal(s, lambda *_: stop.append(True))
        worker = Worker()
        while not stop:
            worker.round()
