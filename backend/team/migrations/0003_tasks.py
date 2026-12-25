# Only added: two columns that the version before does not know, one with a default in the database and one that may stay
# empty, and two indexes on a table that has no rows before this release.

from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("team", "0002_rights_of_today"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="taskline",
            name="detail",
            field=models.JSONField(db_default={}, default=dict),
        ),
        migrations.AddField(
            model_name="taskline",
            name="key",
            field=models.UUIDField(null=True, unique=True),
        ),
        migrations.AddIndex(
            model_name="task",
            index=models.Index(
                fields=["touched_at"], name="team_task_touched_2b3066_idx"
            ),
        ),
        migrations.AddIndex(
            model_name="task",
            index=models.Index(
                fields=["about_kind", "about"], name="team_task_about_k_2c95a0_idx"
            ),
        ),
    ]
