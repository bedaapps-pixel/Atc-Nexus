# Only added: columns with a default in the database, and two triggers that refuse what no version does. The version
# before writes its lines on it (try-back.sh). What it wrote was done, and that is what the default says.

from django.db import migrations, models

STAYS = """
CREATE FUNCTION nexus_stays() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'A line of % stays as it was written: nobody changes or deletes one.', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END $$;
CREATE TRIGGER line_stays BEFORE UPDATE OR DELETE ON planning_event FOR EACH ROW EXECUTE FUNCTION nexus_stays();
CREATE TRIGGER lines_stay BEFORE TRUNCATE ON planning_event FOR EACH STATEMENT EXECUTE FUNCTION nexus_stays();
"""
GOES = """
DROP TRIGGER lines_stay ON planning_event;
DROP TRIGGER line_stays ON planning_event;
DROP FUNCTION nexus_stays();
"""


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0006_engineer"),
    ]

    operations = [
        migrations.AddField(
            model_name="event",
            name="kind",
            field=models.CharField(blank=True, db_default="", default="", max_length=20),
        ),
        migrations.AddField(
            model_name="event",
            name="ref",
            field=models.CharField(blank=True, db_default="", default="", max_length=40),
        ),
        migrations.AddField(
            model_name="event",
            name="result",
            field=models.CharField(
                choices=[("done", "Done"), ("refused", "Refused")],
                db_default="done",
                default="done",
                max_length=7,
            ),
        ),
        migrations.RunSQL(STAYS, GOES),
    ]
