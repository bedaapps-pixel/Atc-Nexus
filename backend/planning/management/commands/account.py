"""Makes an account, or gives an existing one a new password. The password is read from the input, never an argument.

echo 'temporary password' | python manage.py account NAME --full-name "Full Name" [--may-publish]
python manage.py account NAME --close
python manage.py account NAME --let-in      others keep trying this name: it can be used in a new browser, now
echo 'pbkdf2_sha256$…' | python manage.py account NAME --hashed      the password as another Django kept it
"""

import sys

from django.contrib.auth.hashers import identify_hasher
from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand, CommandError

from planning.models import SignInTry, User
from planning.web import counted_as
from team.rights import may, one_super_admin_stays

LAST = "This is the last Super Admin who can sign in, so nothing was changed. Give another account the right first."


class Command(BaseCommand):
    help = "Makes an account, gives an existing one a new temporary password, or closes one"

    def add_arguments(self, parser):
        parser.add_argument("name")
        parser.add_argument("--full-name", default="")
        right = parser.add_mutually_exclusive_group()
        right.add_argument("--may-publish", action="store_true", default=None, help="May upload and publish a plan")
        right.add_argument("--may-not-publish", action="store_false", dest="may_publish", help="Only reads")
        parser.add_argument("--close", action="store_true", help="Ends the account. A new password opens it again")
        parser.add_argument("--let-in", action="store_true", help="Forgets the wrong tries for this name")

        parser.add_argument(
            "--hashed", action="store_true", help="The input is what the Nexus before this one kept: nobody sees a word"
        )

    def handle(
        self,
        *args,
        name: str,
        full_name: str,
        may_publish: bool | None,
        close: bool,
        hashed: bool,
        let_in: bool,
        **options,
    ):
        user = User.objects.filter(username__iexact=name).first()
        if let_in and (close or hashed or full_name or may_publish is not None):
            raise CommandError("--let-in goes by itself: nothing was done.")
        if close:
            if not user:
                raise CommandError(f"There is no account {name}.")
            with one_super_admin_stays(CommandError(LAST)):
                user.is_active = False
                user.save(update_fields=["is_active"])
            self.stdout.write(f"{name} is closed.")
            return
        if let_in:
            if not user:
                raise CommandError(f"There is no account {name}.")
            if not user.is_active:
                raise CommandError(f"{name} is closed. A new password opens it again.")
            SignInTry.objects.filter(name=counted_as(user.username)).delete()
            self.stdout.write(f"The tries for {name} are forgotten: sign in now.")
            return
        user = user or User(username=name)
        if full_name:
            user.first_name = full_name
        if may_publish is not None:  # the one right there is: without it a person only reads (I08)
            user.is_superuser = may_publish
        password = sys.stdin.readline().rstrip("\n")
        if hashed:
            try:
                identify_hasher(password)
            except ValueError:
                raise CommandError("This is not a password as Django keeps it.") from None
            user.password = password
        else:
            validate_password(password, user)
            user.set_password(password)
        user.must_change, user.is_active = not hashed, True
        with one_super_admin_stays(CommandError(LAST)):
            # Only what was asked for: a right that somebody else took away meanwhile does not come back.
            named = {"first_name": full_name, "is_superuser": may_publish is not None}
            changed = ["password", "must_change", "is_active", *(field for field, on in named.items() if on)]
            user.save(update_fields=changed if user.pk else None)
        SignInTry.objects.filter(name=counted_as(user.username)).delete()  # with a new password no browser is known
        reads = "reads and takes Excel files" if may(user, "export") else "only reads, without Excel files"
        does = "reads, uploads and publishes" if user.may_publish else reads
        way = "with the password they have" if hashed else "with this password and is asked for a new one"
        self.stdout.write(f"{name} signs in {way}. This account {does}.")
