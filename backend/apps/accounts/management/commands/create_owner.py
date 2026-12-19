"""Create the first Super Admin on the server itself (no self-registration over the web).

    python manage.py create_owner --username owner --full-name "Planning Owner"

The password is read from the terminal (never from arguments or logs). Pass
--temporary to force a change at first sign-in.
"""

import getpass

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.capabilities import Role
from apps.accounts.models import User, normalize_username
from apps.audit.services import record


class Command(BaseCommand):
    help = "Create a Super Admin account from the server console."

    def add_arguments(self, parser):
        parser.add_argument("--username", required=True)
        parser.add_argument("--full-name", required=True)
        parser.add_argument("--temporary", action="store_true", help="Force a password change at first sign-in.")
        parser.add_argument("--password-stdin", action="store_true",
                            help="Read the password from standard input (for automation).")

    def handle(self, *args, **opts):
        username = normalize_username(opts["username"])
        if User.objects.filter(username=username).exists():
            raise CommandError(f"User '{username}' already exists.")
        if opts["password_stdin"]:
            import sys

            password = sys.stdin.readline().rstrip("\n")
        else:
            password = getpass.getpass("Password: ")
            if password != getpass.getpass("Repeat password: "):
                raise CommandError("Passwords do not match.")
        candidate = User(username=username, full_name=opts["full_name"])
        try:
            validate_password(password, candidate)
        except ValidationError as exc:
            raise CommandError(" ".join(exc.messages))
        user = User.objects.create_user(username, password, full_name=opts["full_name"], role=Role.SUPER_ADMIN,
                                        must_change_password=opts["temporary"])
        record("user.create", actor=None, actor_name="console", target=user,
               detail={"role": Role.SUPER_ADMIN, "source": "create_owner"})
        self.stdout.write(self.style.SUCCESS(f"Super Admin '{username}' created."))
