"""Database helpers."""

from contextlib import contextmanager

from django.db import connection, transaction


@contextmanager
def consistent_read():
    """Every query inside sees one moment. An overlap approval replaces the rows of the active data in place, so
    several queries for one answer could otherwise mix old and new numbers."""
    if connection.in_atomic_block:  # the isolation level can only be chosen before the first query
        yield
        return
    with transaction.atomic():
        with connection.cursor() as cur:
            cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
        yield
