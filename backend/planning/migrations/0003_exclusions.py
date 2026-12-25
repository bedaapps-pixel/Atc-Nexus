# Only added: tables, columns with a default in the database, one index. The version before runs on it (try-back.sh).

import django.db.models.deletion
import django.db.models.functions.comparison
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0002_steps"),
    ]

    operations = [
        migrations.CreateModel(
            name="Deduction",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("keep_n", models.PositiveIntegerField()),
                ("reduce_n", models.PositiveIntegerField()),
                ("qty", models.DecimalField(decimal_places=20, max_digits=40)),
                ("proof", models.TextField()),
                ("at", models.DateTimeField(default=django.utils.timezone.now)),
            ],
        ),
        migrations.CreateModel(
            name="Excluded",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("code", models.TextField()),
                ("uom", models.TextField()),
                ("why", models.TextField()),
                ("at", models.DateTimeField(default=django.utils.timezone.now)),
                ("version", models.PositiveIntegerField()),
            ],
        ),
        migrations.CreateModel(
            name="KeptView",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("page", models.CharField(max_length=20)),
                ("name", models.TextField()),
                ("state", models.JSONField()),
                ("opens", models.BooleanField(default=False)),
                ("version", models.PositiveIntegerField(default=1)),
                ("at", models.DateTimeField(default=django.utils.timezone.now)),
            ],
        ),
        migrations.CreateModel(
            name="Pair",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("so_line", models.TextField()),
                ("product", models.TextField()),
                ("order_ref", models.TextField()),
                ("reservation_ref", models.TextField()),
                (
                    "decision",
                    models.CharField(
                        choices=[("look", "Look"), ("both", "Both"), ("off", "Off")],
                        default="look",
                        max_length=4,
                    ),
                ),
                ("at", models.DateTimeField(null=True)),
                ("version", models.PositiveIntegerField(default=1)),
            ],
        ),
        migrations.AddField(
            model_name="batch",
            name="due",
            field=models.BooleanField(db_default=False, default=False),
        ),
        migrations.AddField(
            model_name="batch",
            name="judged",
            field=models.IntegerField(db_default=0, default=0),
        ),
        migrations.AddField(
            model_name="batch",
            name="written",
            field=models.PositiveIntegerField(db_default=0, default=0),
        ),
        migrations.AddField(
            model_name="finding",
            name="excluded",
            field=models.BooleanField(db_default=False, default=False),
        ),
        migrations.AddField(
            model_name="idle",
            name="excluded",
            field=models.BooleanField(db_default=False, default=False),
        ),
        migrations.AddField(
            model_name="material",
            name="excluded",
            field=models.BooleanField(db_default=False, default=False),
        ),
        migrations.AddField(
            model_name="order",
            name="left_out",
            field=models.PositiveIntegerField(null=True),
        ),
        migrations.AddField(
            model_name="receipt",
            name="excluded",
            field=models.BooleanField(db_default=False, default=False),
        ),
        migrations.AddField(
            model_name="site",
            name="exclusions",
            field=models.PositiveIntegerField(db_default=0, default=0),
        ),
        migrations.AddIndex(
            model_name="order",
            index=models.Index(
                condition=models.Q(("left_out", None)),
                fields=["batch"],
                name="order_not_judged",
            ),
        ),
        migrations.AddField(
            model_name="deduction",
            name="batch",
            field=models.ForeignKey(
                db_constraint=False,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="+",
                to="planning.batch",
            ),
        ),
        migrations.AddField(
            model_name="deduction",
            name="by",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="excluded",
            name="by",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="keptview",
            name="user",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="+",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="pair",
            name="batch",
            field=models.ForeignKey(
                db_constraint=False,
                on_delete=django.db.models.deletion.CASCADE,
                related_name="+",
                to="planning.batch",
            ),
        ),
        migrations.AddField(
            model_name="pair",
            name="by",
            field=models.ForeignKey(
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="+",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.AddField(
            model_name="deduction",
            name="pair",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="deductions",
                to="planning.pair",
            ),
        ),
        migrations.AddConstraint(
            model_name="excluded",
            constraint=models.UniqueConstraint(
                fields=("code", "uom"), name="one_exclusion"
            ),
        ),
        migrations.AddConstraint(
            model_name="keptview",
            constraint=models.UniqueConstraint(
                condition=models.Q(("opens", True)),
                fields=("user", "page"),
                name="one_view_opens",
            ),
        ),
        migrations.AddConstraint(
            model_name="pair",
            constraint=models.UniqueConstraint(
                fields=("batch", "so_line", "product", "order_ref", "reservation_ref"),
                name="one_pair",
            ),
        ),
        migrations.AddConstraint(
            model_name="deduction",
            constraint=models.CheckConstraint(
                condition=models.Q(("qty__gt", 0)), name="deduction_above_0"
            ),
        ),
        migrations.AddConstraint(
            model_name="deduction",
            constraint=models.CheckConstraint(
                condition=models.Q(("keep_n", models.F("reduce_n")), _negated=True),
                name="deduction_of_two_rows",
            ),
        ),
        migrations.AddConstraint(
            model_name="deduction",
            constraint=models.UniqueConstraint(
                models.F("batch"),
                django.db.models.functions.comparison.Least("keep_n", "reduce_n"),
                django.db.models.functions.comparison.Greatest("keep_n", "reduce_n"),
                name="one_deduction",
            ),
        ),
    ]
