# Before there were roles, whoever could publish stood in the database as a Super Admin. From now on that role also makes
# accounts, gives rights and sees the activity, and nobody but the owner said yes to that. So the first open one stays:
# the owner's account, which was there before any other. Every other open one becomes an Engineer who uploads and
# publishes, and a closed one a Viewer: where it is not certain, the smaller right (R057). Where there is no open one
# nothing is changed, and nobody loses the last way in (R055). Each change stands in the activity.

from django.db import migrations

ONE = """
DO $$
DECLARE
    owner bigint := (SELECT min(id) FROM planning_user WHERE is_superuser AND is_active);
BEGIN
    IF owner IS NOT NULL THEN
        INSERT INTO team_grant (user_id, "right", at, by_id)
        SELECT id, 'publish', now(), NULL FROM planning_user WHERE is_superuser AND is_active AND id <> owner
        ON CONFLICT DO NOTHING;
        INSERT INTO planning_event (at, who, what, kind, target, ref, detail)
        SELECT now(), 'at the server', 'rights_changed', 'rights',
               coalesce(nullif(trim(first_name || ' ' || last_name), ''), username), id::text,
               jsonb_build_object(
                   'name', username,
                   'before', jsonb_build_object('role', 'super_admin', 'given', '[]'::jsonb),
                   'after', CASE WHEN is_active
                       THEN jsonb_build_object('role', 'engineer', 'given', '["publish"]'::jsonb)
                       ELSE jsonb_build_object('role', 'viewer', 'given', '[]'::jsonb) END)
        FROM planning_user WHERE is_superuser AND id <> owner ORDER BY id;
        UPDATE planning_user SET is_superuser = false, engineer = is_active WHERE is_superuser AND id <> owner;
    END IF;
END $$
"""


class Migration(migrations.Migration):

    dependencies = [
        ("team", "0004_unread_notices"),
        ("planning", "0007_activity"),
    ]

    operations = [
        migrations.RunSQL(ONE, migrations.RunSQL.noop),
    ]
