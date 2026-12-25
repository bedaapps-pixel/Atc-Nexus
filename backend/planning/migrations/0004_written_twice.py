# Only added: columns with a default in the database. The version before runs on it (try-back.sh).

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0003_exclusions"),
    ]

    operations = [
        migrations.AddField(
            model_name="need",
            name="off",
            field=models.DecimalField(
                db_default=0, decimal_places=20, default=0, max_digits=40
            ),
        ),
        migrations.AddField(
            model_name="pair",
            name="again",
            field=models.JSONField(null=True),
        ),
        migrations.AddField(
            model_name="pair",
            name="work",
            field=models.CharField(
                blank=True,
                choices=[("due", "Due"), ("fail", "Failed")],
                db_default="",
                default="",
                max_length=4,
            ),
        ),
    ]
