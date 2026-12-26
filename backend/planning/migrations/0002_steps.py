# Only added: tables, columns with a default in the database, one index. The version before runs on it (try-back.sh).

import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


def key():
    return models.CompositePrimaryKey("batch_id", "n", blank=True, editable=False, primary_key=True, serialize=False)


def batch():
    return models.ForeignKey(
        db_constraint=False,
        db_index=False,
        on_delete=django.db.models.deletion.CASCADE,
        related_name="+",
        to="planning.batch",
    )


def quantity():
    return models.DecimalField(decimal_places=20, max_digits=40, null=True)


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0001_start"),
    ]

    operations = [
        migrations.CreateModel(
            name="Part",
            fields=[
                ("pk", key()),
                ("batch", batch()),
                ("n", models.PositiveIntegerField()),
                ("parent_n", models.PositiveIntegerField()),
                ("child_n", models.PositiveIntegerField()),
            ],
            options={"abstract": False},
        ),
        migrations.CreateModel(
            name="Wait",
            fields=[
                ("pk", key()),
                ("batch", batch()),
                ("n", models.PositiveIntegerField()),
                ("order_n", models.PositiveIntegerField()),
                ("via_n", models.PositiveIntegerField()),
                ("need_n", models.PositiveIntegerField(null=True)),
                ("kind", models.CharField(max_length=8)),
                ("key", models.TextField()),
                ("material_n", models.PositiveIntegerField(null=True)),
                ("receipt_n", models.PositiveIntegerField(null=True)),
                ("supplier", models.TextField(blank=True)),
                ("qty", quantity()),
            ],
            options={"abstract": False},
        ),
        migrations.CreateModel(
            name="Idle",
            fields=[
                ("pk", key()),
                ("batch", batch()),
                ("n", models.PositiveIntegerField()),
                ("code", models.TextField()),
                ("uom", models.TextField()),
                ("name", models.TextField()),
                ("on_hand", quantity()),
                ("held", quantity()),
            ],
            options={"abstract": False},
        ),
        migrations.CreateModel(
            name="Note",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("kind", models.CharField(choices=[("reason", "Reason"), ("message", "Message")], max_length=8)),
                ("about", models.TextField()),
                ("choice", models.CharField(blank=True, max_length=20)),
                ("words", models.TextField(blank=True)),
                ("at", models.DateTimeField(default=django.utils.timezone.now)),
                ("version", models.PositiveIntegerField(default=1)),
                (
                    "by",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT, related_name="+", to=settings.AUTH_USER_MODEL
                    ),
                ),
            ],
            options={"constraints": [models.UniqueConstraint(fields=("kind", "about"), name="one_note")]},
        ),
        # The orders before the batches: the worker of the version before takes them in this turn when it writes an
        # upload, and the other way round each would wait for the other.
        migrations.AddField(
            model_name="order", name="step", field=models.CharField(db_default="", default="", max_length=8)
        ),
        migrations.AddField(model_name="order", name="alone", field=models.TextField(db_default="", default="")),
        migrations.AddField(
            model_name="order", name="held", field=models.PositiveIntegerField(db_default=0, default=0)
        ),
        migrations.AddIndex(
            model_name="order",
            index=models.Index(condition=models.Q(("step", "")), fields=["batch"], name="order_without_step"),
        ),
        migrations.AddField(
            model_name="batch", name="rules", field=models.SmallIntegerField(db_default=0, default=0)
        ),
        migrations.AddField(
            model_name="batch", name="begun", field=models.PositiveSmallIntegerField(db_default=0, default=0)
        ),
    ]
