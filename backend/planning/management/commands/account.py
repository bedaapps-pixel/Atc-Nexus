"""Makes an account, or gives an existing one a new password. The password is read from the input, never an argument.
What is done here stands in the activity as done “at the server” (R062).

echo 'temporary password' | python manage.py account NAME --full-name "Full Name" [--may-publish | --super-admin]
python manage.py account NAME --close
python manage.py account NAME --let-in      others keep trying this name: it can be used in a new browser, now
echo 'pbkdf2_sha256$…' | python manage.py account NAME --hashed      the password as another Django kept it
"""

import sys
from contextlib import contextmanager

from django.contrib.auth.hashers import identify_hasher
from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand, CommandError

from planning.models import SignInTry, User
from planning.web import counted_as, not_done, note
from team.accounts import ROLES, profile_of, sign_out_everywhere, touched
from team.acts import AT_THE_SERVER
from team.models import Grant
from team.rights import may, one_super_admin_stays, role
from team.turns import held_by

LAST = "This is the last Super Admin who can sign in, so nothing was changed. Give another account the right first."
OPEN_TASKS = (
    "{name} has open tasks: {n}, so nothing was changed. Close it on the page Accounts: it asks who takes them."
)


class Command(BaseCommand):
    help = "Makes an account, gives an existing one a new temporary password, or closes one"

    def add_arguments(self, parser):
        parser.add_argument("name")
        parser.add_argument("--full-name", default="")
        right = parser.add_mutually_exclusive_group()
        right.add_argument(
            "--may-publish", action="store_true", default=None, help="An Engineer who uploads and publishes"
        )
        right.add_argument("--super-admin", action="store_true", help="May do everything, accounts too")
        right.add_argument("--may-not-publish", action="store_false", dest="may_publish", help="Only reads")
        parser.add_argument("--close", action="store_true", help="Ends the account. A new password opens it again")
        parser.add_argument("--let-in", action="store_true", help="Forgets the wrong tries for this name")

        parser.add_argument(
            "--hashed", action="store_true", help="The input is what the Nexus before this one kept: nobody sees a word"
        )

    @staticmethod
    def wrote(what: str, user: User, **detail) -> None:
        note(AT_THE_SERVER, what, user.shown, ref=user.pk, name=user.username, **detail)

    @staticmethod
    @contextmanager
    def may_not(what: str, user: User):
        """What is refused in here stands in the activity too, after all of it is undone."""
        try:
            yield
        except CommandError as e:
            not_done(AT_THE_SERVER, what, "last" if str(e) == LAST else "hand_to", user.shown, ref=user.pk or "")
            raise

    def handle(
        self,
        *args,
        name: str,
        full_name: str,
        may_publish: bool | None,
        super_admin: bool,
        close: bool,
        hashed: bool,
        let_in: bool,
        **options,
    ):
        user = User.objects.filter(username__iexact=name).first()
        if let_in and (close or hashed or full_name or super_admin or may_publish is not None):
            raise CommandError("--let-in goes by itself: nothing was done.")
        if close:
            if not user:
                raise CommandError(f"There is no account {name}.")
            with self.may_not("account_closed", user), one_super_admin_stays(CommandError(LAST)):
                user = User.objects.select_for_update(no_key=True).get(pk=user.pk)
                if n := len(held_by(user)):  # who hands them over signs it, and nobody is signed in here (R056)
                    raise CommandError(OPEN_TASKS.format(name=name, n=n))
                user.is_active = False
                user.save(update_fields=["is_active"])
                sign_out_everywhere(user)
                touched(profile_of(user))
                self.wrote("account_closed", user)
            self.stdout.write(f"{name} is closed.")
            return
        if let_in:
            if not user:
                raise CommandError(f"There is no account {name}.")
            if not user.is_active:
                raise CommandError(f"{name} is closed. A new password opens it again.")
            SignInTry.objects.filter(name=counted_as(user.username)).delete()
            self.wrote("let_in", user)
            self.stdout.write(f"The tries for {name} are forgotten: sign in now.")
            return
        user, new = user or User(username=name), user is None
        was, was_open, was_named = role(user), user.is_active, user.first_name
        if full_name:
            user.first_name = full_name
        # Who is a Super Admin publishes already. Nobody becomes one by a word that speaks of publishing alone (R057).
        gets = may_publish and not user.is_superuser
        if super_admin:
            user.is_superuser, user.engineer = True, False
        elif gets:
            user.engineer = True
        elif may_publish is False:
            user.is_superuser = False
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
        lowered = not new and role(user) > was
        with (
            self.may_not("rights_changed" if lowered else "password_given", user),
            one_super_admin_stays(CommandError(LAST)),
        ):
            # Only what was asked for: a right that somebody else took away meanwhile does not come back.
            named = {
                "first_name": full_name,
                "is_superuser": super_admin or may_publish is False,
                "engineer": super_admin or gets,
            }
            changed = ["password", "must_change", "is_active", *(field for field, on in named.items() if on)]
            user.save(update_fields=None if new else changed)
            had = [] if new else sorted(Grant.objects.filter(user=user).values_list("right", flat=True))
            if gets:
                Grant.objects.get_or_create(user=user, right="publish")
            elif super_admin:  # has them all; a row would count again after the role is lowered
                Grant.objects.filter(user=user).delete()
            elif may_publish is False:
                Grant.objects.filter(user=user, right="publish").delete()
            has = sorted(Grant.objects.filter(user=user).values_list("right", flat=True))
            sign_out_everywhere(user)
            touched(profile_of(user))
            if new:
                self.wrote("account_made", user, role=ROLES[role(user)], given=has)
            else:
                self.wrote("password_given", user)
                if (role(user), has) != (was, had):
                    before, after = {"role": ROLES[was], "given": had}, {"role": ROLES[role(user)], "given": has}
                    self.wrote("rights_changed", user, before=before, after=after)
                if user.first_name != was_named:
                    self.wrote("account_changed", user, fullName=[was_named, user.first_name])
                if not was_open:
                    self.wrote("account_opened", user)
        SignInTry.objects.filter(name=counted_as(user.username)).delete()  # with a new password no browser is known
        reads = "reads and takes Excel files" if may(user, "export") else "only reads, without Excel files"
        does = (
            "may do everything" if user.is_superuser else "reads, uploads and publishes" if user.may_publish else reads
        )
        way = "with the password they have" if hashed else "with this password and is asked for a new one"
        self.stdout.write(f"{name} signs in {way}. This account {does}.")
