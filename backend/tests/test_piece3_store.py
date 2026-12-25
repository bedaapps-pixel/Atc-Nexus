"""The tables of piece 3 (T082), one test for each line of its “Done when”: the excluded materials, the pairs and the
deductions, and the kept views."""

from datetime import timedelta
from decimal import Decimal

import pytest
from django.db import IntegrityError, connection, transaction
from django.utils import timezone

from planning import jobs, steps
from planning.models import (
    BATCH_TABLES,
    KEPT_WITH_PLAN,
    Batch,
    Deduction,
    Event,
    Excluded,
    KeptView,
    Order,
    Pair,
    Site,
    User,
)
from tests.test_server import fresh, more, person, post, publish, send, work  # noqa: F401

pytestmark = pytest.mark.django_db


def pair(batch, **more_):
    names = dict(so_line="S-1", product="[FG-X] Test", order_ref="P/MO/00001", reservation_ref="P/PCON/00001")
    return Pair.objects.create(batch=batch, **(names | more_))


def deduct(of, keep=1, reduce=2, qty=4):
    return Deduction.objects.create(
        batch=of.batch, pair=of, keep_n=keep, reduce_n=reduce, qty=Decimal(qty), proof="Drawing 7", by=User.objects.first()
    )  # fmt: skip


def test_t082_the_list_the_views_and_the_history_belong_to_no_plan():
    """Going back to an older plan, dropping an upload and cleaning up leave them as they are."""
    c = person()
    plans = [publish(c, more(n)) for n in range(1, 13)]
    user = User.objects.get()
    Excluded.objects.create(code="RM-02", uom="KG", why="Bought by the workshop", by=user, version=1)
    KeptView.objects.create(user=user, page="orders", name="For the Sunday call", state={"columns": ["ref"]})
    there = lambda: (list(Excluded.objects.values()), list(KeptView.objects.values()))  # noqa: E731
    before, told = there(), Event.objects.count()
    assert post(c, f"/api/plans/{plans[5].pk}/use", revision=12).status_code == 200
    send(c, more(20))
    assert post(c, f"/api/uploads/{work().pk}/withdraw").status_code == 200
    send(c, more(21))
    Batch.objects.filter(pk=work().pk).update(ready_at=timezone.now() - timedelta(hours=2))
    jobs.clean_up()
    assert Batch.objects.count() < 13 and there() == before and Event.objects.count() > told


def test_t082_a_plan_takes_its_pairs_and_deductions_with_it_and_keeps_them_when_it_is_written_again():
    c = person()
    gone, stays = publish(c), publish(c, more(9))
    for b in (gone, stays):
        deduct(pair(b))
    Batch.objects.filter(pk=stays.pk).update(rules=0)
    Order.objects.filter(batch=stays).update(step="")
    assert jobs.fill_steps() and Deduction.objects.count() == Pair.objects.count() == 2
    gone.delete()
    assert [x.batch_id for table in KEPT_WITH_PLAN for x in table.objects.all()] == [stays.pk] * 2
    assert not {*KEPT_WITH_PLAN} & {*BATCH_TABLES}  # `store.save` empties those


def test_t082_the_version_before_deletes_a_plan_and_the_next_clean_up_takes_what_it_did_not_know():
    batch = publish(person())
    deduct(pair(batch))
    with connection.cursor() as c:
        for table in BATCH_TABLES:
            c.execute(f"delete from {table._meta.db_table} where batch_id = %s", [batch.pk])
        c.execute("delete from planning_sourcefile where batch_id = %s", [batch.pk])
        c.execute("update planning_site set active_id = null")
        c.execute("delete from planning_batch where id = %s", [batch.pk])
        c.execute("set constraints all immediate")  # nothing in the database holds the plan
    assert Deduction.objects.count() == 1
    steps.sweep()
    assert not Deduction.objects.exists() and not Pair.objects.exists()


def refused(make):
    with pytest.raises(IntegrityError) as e, transaction.atomic():
        make()
    return str(e.value)


def test_t082_what_the_database_itself_refuses():
    batch = publish(person())
    user = User.objects.get()
    one = pair(batch)
    assert "one_pair" in refused(lambda: pair(batch))
    deduct(one)
    assert "deduction_above_0" in refused(lambda: deduct(one, 3, 4, 0))
    assert "deduction_of_two_rows" in refused(lambda: deduct(one, 3, 3))
    assert "one_deduction" in refused(lambda: deduct(one)) and "one_deduction" in refused(lambda: deduct(one, 2, 1))
    new = dict(code="RM-01", why="x", by=user, version=1)
    Excluded.objects.create(uom="KG", **new)
    Excluded.objects.create(uom="PC", **new)
    assert "one_exclusion" in refused(lambda: Excluded.objects.create(uom="KG", **new))
    view = dict(user=user, page="orders", state={})
    for name, opens in (("a", True), ("b", False), ("c", False)):
        KeptView.objects.create(name=name, opens=opens, **view)
    assert "one_view_opens" in refused(lambda: KeptView.objects.create(name="d", opens=True, **view))
    KeptView.objects.create(name="a", opens=True, **(view | {"page": "materials"}))


def test_t082_every_new_column_has_its_default_in_the_database():
    """The version before writes its rows without them, while both run side by side."""
    with connection.cursor() as c:
        c.execute(
            "select table_name || '.' || column_name from information_schema.columns "
            "where table_schema = 'public' and is_nullable = 'NO' and column_default is null and (table_name, column_name) in "
            "(('planning_batch','written'), ('planning_batch','judged'), ('planning_batch','due'), "
            " ('planning_site','exclusions'), ('planning_material','excluded'), ('planning_receipt','excluded'), "
            " ('planning_finding','excluded'), ('planning_idle','excluded'), ('planning_order','left_out'))"
        )
        assert c.fetchall() == []
    batch = publish(person())
    batch.refresh_from_db()
    assert (batch.written, batch.judged, batch.due, Site.objects.get().exclusions) == (1, 0, False, 0)
    assert {*Order.objects.values_list("left_out", flat=True)} == {0}
