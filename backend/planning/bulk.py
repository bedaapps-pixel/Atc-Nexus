"""Many rows at once: written with COPY, and held against what is there already."""

from __future__ import annotations

from collections.abc import Collection, Iterable, Sequence

from django.db import connection, models
from psycopg import sql


def _names(columns: Iterable[str]) -> sql.Composed:
    return sql.SQL(", ").join(map(sql.Identifier, columns))


def _all(table: type[models.Model]) -> list[str]:
    return [f.column for f in table._meta.local_concrete_fields]


def copy(table: type[models.Model], rows: Iterable[tuple]) -> None:
    """Every column of the table, in its order."""
    _copy(sql.Identifier(table._meta.db_table), _all(table), rows)


def _copy(table: sql.Identifier, columns: Sequence[str], rows: Iterable[tuple]) -> None:
    with (
        connection.wrap_database_errors,  # Django does not see what goes wrong in here: a lost connection, a full disk
        connection.cursor() as cursor,
        cursor.copy(sql.SQL("COPY {} ({}) FROM STDIN").format(table, _names(columns))) as out,
    ):
        for row in rows:
            out.write_row(row)


def count(tables: Iterable[type[models.Model]]) -> None:
    """Has PostgreSQL look at what was just written. By itself it does that up to a minute later, and until then it
    takes a plan it has not seen for a single row and reads its 100,000 lines over and over. Asked for after the
    transaction that wrote them; nobody who reads or writes waits for it."""
    with connection.cursor() as cursor:
        cursor.execute(sql.SQL("ANALYZE {}").format(_names(t._meta.db_table for t in tables)))


class Beside:
    """Rows that were worked out again, in a table that ends with the transaction. The database compares them: it
    rounds them as it rounded those that are kept."""

    def __init__(self, table: type[models.Model], rows: Iterable[tuple], columns: Sequence[str] = ()):
        columns = columns or _all(table)
        self.kept = sql.Identifier(table._meta.db_table)
        self.name = sql.Identifier(f"again_{table._meta.db_table}")
        self._do("DROP TABLE IF EXISTS pg_temp.{again}")
        self._do("CREATE TEMP TABLE {again} ON COMMIT DROP AS SELECT {columns} FROM {kept} WITH NO DATA", columns)
        _copy(self.name, columns, rows)

    def same(
        self,
        batch: int,
        columns: Sequence[str],
        added: Sequence[str] = (),
        without: tuple[str, Collection[int]] = ("n", ()),
    ) -> bool:
        """Whether the batch holds these very rows, no more and no less. `added`: columns that are held against each
        other as their sum. `without`: a column, and the values of it whose rows are passed by."""
        differ = """
            WITH kept AS (SELECT {columns}, {added} FROM {kept} WHERE batch_id = %(batch)s AND {by} <> ALL(%(passed)s)),
                 again AS (SELECT {columns}, {added} FROM {again} WHERE {by} <> ALL(%(passed)s))
            SELECT EXISTS (TABLE kept EXCEPT ALL TABLE again) OR EXISTS (TABLE again EXCEPT ALL TABLE kept)"""
        total = sql.SQL(" + ").join([sql.SQL("0"), *map(sql.Identifier, added)])
        by, passed = without
        return not self._do(differ, columns, batch, list(passed), added=total, by=sql.Identifier(by))[0]

    def put(self, batch: int, columns: Sequence[str]) -> None:
        """These columns of the rows that are kept take the new values. The row is found by its `n`."""
        values = sql.SQL(", ").join(sql.SQL("{0} = again.{0}").format(sql.Identifier(c)) for c in columns)
        update = """
            UPDATE {kept} AS kept SET {values} FROM {again} AS again
            WHERE kept.batch_id = %(batch)s AND kept.n = again.n"""
        self._do(update, batch=batch, values=values)

    def _do(
        self, text: str, columns: Sequence[str] = (), batch: int = 0, passed: Sequence[int] = (), **more: sql.Composable
    ) -> tuple:
        said = sql.SQL(text).format(kept=self.kept, again=self.name, columns=_names(columns), **more)
        with connection.cursor() as cursor:
            cursor.execute(said, {"batch": batch, "passed": passed})
            return cursor.fetchone() if cursor.description else ()
