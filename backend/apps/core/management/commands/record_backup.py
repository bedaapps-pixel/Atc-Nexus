"""Note a finished backup, so that Settings can show when the last one was made. Called by scripts/backup.sh."""

from django.core.management.base import BaseCommand

from apps.audit.services import record
from apps.core.views import BACKUP_ACTION


class Command(BaseCommand):
    help = "Record a finished backup in the activity log."

    def add_arguments(self, parser):
        parser.add_argument("name")
        parser.add_argument("--bytes", type=int, required=True)

    def handle(self, *args, **opts):
        record(BACKUP_ACTION, actor_name="server", target_type="backup", target_label=opts["name"],
               detail={"bytes": opts["bytes"]})
