# Only added: a table of its own. The version before does not know it, and nothing hangs on it.

import django.db.models.deletion
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0009_finding_unit"),
        ("team", "0008_follows_and_remarks"),
    ]

    operations = [
        migrations.CreateModel(
            name="MyReports",
            fields=[
                (
                    "user",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.PROTECT,
                        primary_key=True,
                        related_name="+",
                        serialize=False,
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
                ("looks", models.JSONField(default=dict)),
                ("removed", models.JSONField(default=list)),
                ("version", models.PositiveIntegerField(default=1)),
                ("at", models.DateTimeField(default=django.utils.timezone.now)),
                ("past", models.JSONField(default=list)),
            ],
            options={
                "abstract": False,
            },
        ),
    ]
