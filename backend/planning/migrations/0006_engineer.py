# Only added: a column with a default in the database. The version before runs on it (try-back.sh). By itself, and the
# activity in a step of its own: a step that held both tables could wait for somebody who waits for it.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0005_receipt_category"),
    ]

    operations = [
        migrations.AddField(
            model_name="user",
            name="engineer",
            field=models.BooleanField(db_default=False, default=False),
        ),
    ]
