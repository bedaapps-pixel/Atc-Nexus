"""Makes an account, or gives an existing one a new password. The password is read from the input, never an argument.

echo 'temporary password' | python manage.py account NAME --full-name "Full Name"
"""

import sys

from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand

from planning.models import User


class Command(BaseCommand):
    help = "Makes an account, or gives an existing one a new temporary password"

    def add_arguments(self, parser):
        parser.add_argument("name")
        parser.add_argument("--full-name", default="")

    def handle(self, *args, name: str, full_name: str, **options):
        password = sys.stdin.readline().rstrip("\n")
        user = User.objects.filter(username=name).first() or User(username=name, is_superuser=True)
        if full_name:
            user.first_name = full_name
        validate_password(password, user)
        user.set_password(password)
        user.must_change = True
        user.save()
        self.stdout.write(f"{name} signs in with this password and is asked for a new one.")
