# Only added, and empty in the rows that are there. The version before does not know it, and what it writes has none.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0008_ring"),
    ]

    operations = [
        migrations.AddField(
            model_name="finding",
            name="uom",
            field=models.TextField(null=True),
        ),
    ]
