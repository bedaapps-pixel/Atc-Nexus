# Only added: a column with a default in the database. The version before runs on it (try-back.sh).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0004_written_twice"),
    ]

    operations = [
        migrations.AddField(
            model_name="receipt",
            name="category",
            field=models.TextField(blank=True, db_default="", default=""),
        ),
    ]
