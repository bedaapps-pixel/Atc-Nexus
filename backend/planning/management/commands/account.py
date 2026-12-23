"""Makes an account, or gives an existing one a new password. The password is read from the input, never an argument.

echo 'temporary password' | python manage.py account NAME --full-name "Full Name" [--may-publish]
python manage.py account NAME --close
"""

import sys

from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand, CommandError

from planning.models import User


class Command(BaseCommand):
    help = "Makes an account, gives an existing one a new temporary password, or closes one"

    def add_arguments(self, parser):
        parser.add_argument("name")
        parser.add_argument("--full-name", default="")
        right = parser.add_mutually_exclusive_group()
        right.add_argument("--may-publish", action="store_true", default=None, help="May upload and publish a plan")
        right.add_argument("--may-not-publish", action="store_false", dest="may_publish", help="Only reads")
        parser.add_argument("--close", action="store_true", help="Ends the account. A new password opens it again")

    def handle(self, *args, name: str, full_name: str, may_publish: bool | None, close: bool, **options):
        user = User.objects.filter(username=name).first()
        if close:
            if not user:
                raise CommandError(f"There is no account {name}.")
            user.is_active = False
            user.save(update_fields=["is_active"])
            self.stdout.write(f"{name} is closed.")
            return
        user = user or User(username=name)
        if full_name:
            user.first_name = full_name
        if may_publish is not None:  # the one right there is: without it a person only reads (I08)
            user.is_superuser = may_publish
        password = sys.stdin.readline().rstrip("\n")
        validate_password(password, user)
        user.set_password(password)
        user.must_change = user.is_active = True
        user.save()
        does = "reads, uploads and publishes" if user.may_publish else "only reads"
        self.stdout.write(f"{name} signs in with this password and is asked for a new one. This account {does}.")
