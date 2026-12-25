# Until today whoever was signed in could take the Excel files. From now on that is a right (R053), and a Viewer has it
# only by name. So every account of today that is not a Super Admin has it written down, a closed one too: it may be
# opened again. Nobody gave it, so `by` stays empty. No account is made here, and nobody gets more than they had (R057).

from django.db import migrations

TODAY = """
INSERT INTO team_grant (user_id, "right", at, by_id)
SELECT id, 'export', now(), NULL FROM planning_user WHERE NOT is_superuser
"""


class Migration(migrations.Migration):

    dependencies = [
        ("team", "0001_start"),
    ]

    operations = [
        migrations.RunSQL(TODAY, migrations.RunSQL.noop),
    ]
