"""Works out the uploads that wait, and keeps the house in order. One of these runs beside the server."""

import logging
import signal
import time
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import OperationalError, close_old_connections
from django.utils import timezone

from planning import jobs
from planning.models import Site

log = logging.getLogger("nexus.work")
SAY_SO_EVERY, CLEAN_EVERY = 30, 300
ALIVE = Path("/tmp/alive")  # noqa: S108  read by the check of the container (compose.yaml)


class Command(BaseCommand):
    help = "Works out uploads until it is stopped"

    def handle(self, *args, **options):
        stop = []
        for s in (signal.SIGTERM, signal.SIGINT):
            signal.signal(s, lambda *_: stop.append(True))
        jobs.take_up_again()
        said = cleaned = float("-inf")
        while not stop:
            try:
                now = time.monotonic()
                if now - said > SAY_SO_EVERY:
                    Site.objects.filter(pk=1).update(worker_seen=timezone.now())
                    ALIVE.touch()
                    said = now
                if batch := jobs.next_batch():
                    log.info("working out batch %s", batch.pk)
                    jobs.work_out(batch)
                    continue
                if now - cleaned > CLEAN_EVERY:
                    jobs.clean_up()
                    cleaned = now
            except OperationalError:
                log.warning("the database does not answer, trying again")
                close_old_connections()
                time.sleep(4)
            time.sleep(1)
