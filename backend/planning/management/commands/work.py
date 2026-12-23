"""Works out the uploads that wait, and keeps the house in order. One of these runs beside the server."""

import logging
import signal
import time
from pathlib import Path

from django.contrib.sessions.models import Session
from django.core.management.base import BaseCommand
from django.db import OperationalError, close_old_connections
from django.utils import timezone

from planning import jobs
from planning.models import Site

log = logging.getLogger("nexus.work")
CLEAN_EVERY = 300
ALIVE = Path("/tmp/alive")  # noqa: S108  read by the check of the container (compose.yaml)


class Command(BaseCommand):
    help = "Works out uploads until it is stopped"

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="work out what waits now, then end")

    def handle(self, *args, once: bool = False, **options):
        self.stop = False
        for s in (signal.SIGTERM, signal.SIGINT):
            signal.signal(s, lambda *_: setattr(self, "stop", True))
        jobs.take_up_again()
        cleaned = 0.0
        while not self.stop:
            try:
                Site.objects.filter(pk=1).update(worker_seen=timezone.now())
                ALIVE.touch()
                if batch := jobs.next_batch():
                    log.info("working out batch %s", batch.pk)
                    jobs.work_out(batch)
                    continue
                if once:
                    return
                if time.monotonic() - cleaned > CLEAN_EVERY:
                    jobs.clean_up()
                    Session.objects.filter(expire_date__lt=timezone.now()).delete()
                    cleaned = time.monotonic()
            except OperationalError:
                if once:
                    raise
                log.warning("the database does not answer, trying again")
                close_old_connections()
                time.sleep(4)
            time.sleep(1)
