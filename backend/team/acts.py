"""What is written down when somebody does something (R062): the name of each act in `Event`, what kind it is, and how
the page and the file of the activity say it. An act that does not stand here cannot be written."""

from __future__ import annotations

from typing import NamedTuple

from django.core.exceptions import ImproperlyConfigured

NEXUS = "Nexus"  # who did it, when it was the worker by itself
AT_THE_SERVER = "at the server"  # who did it, when it was a command there: a blank stands in no name of an account
UNKNOWN = "an unknown name"  # who tried to sign in with a name that no account has

KINDS = {
    "sign_in": "Signing in",
    "accounts": "Accounts",
    "rights": "Rights",
    "plan": "Files and plans",
    "materials": "Excluded materials",
    "twice": "Written twice",
    "notes": "Reasons, messages and notes",
    "tasks": "Tasks",
    "files": "Excel files",
    "dashboards": "Dashboards",
    "reports": "Reports for everyone",
    "refused": "Not allowed",
}


class Act(NamedTuple):
    kind: str
    words: str


ACTS = {
    "signed_in": Act("sign_in", "Signed in"),
    "signed_out": Act("sign_in", "Signed out"),
    "changed_password": Act("sign_in", "Changed their password"),
    "account_made": Act("accounts", "Made an account"),
    "account_changed": Act("accounts", "Changed an account"),
    "account_closed": Act("accounts", "Closed an account"),
    "account_opened": Act("accounts", "Opened an account again"),
    "password_given": Act("accounts", "Gave a new temporary password"),
    "let_in": Act("accounts", "Forgot the wrong tries for a name"),
    "answer_shared": Act("notes", "Shared an answer of the assistant"),
    "ai_changed": Act("accounts", "Changed the limits of the assistant"),
    "ai_voice": Act("accounts", "Opened or closed speaking to the assistant"),
    "profile_changed": Act("accounts", "Changed what is said of themselves"),
    "photo_changed": Act("accounts", "Changed their photo"),
    "rights_changed": Act("rights", "Changed a role or rights"),
    "uploaded": Act("plan", "Uploaded files"),
    "withdrew": Act("plan", "Dropped an upload"),
    "published": Act("plan", "Published a plan"),
    "odd_right": Act("plan", "Said whether something odd in the files is right"),
    "used_again": Act("plan", "Went back to another plan"),
    "worked_again": Act("plan", "Worked out the steps of a plan"),
    "judged_again": Act("materials", "Judged a plan again"),
    "excluded": Act("materials", "Excluded materials"),
    "counted_again": Act("materials", "Brought materials back"),
    "taken_off": Act("twice", "Took off a need that is written twice"),
    "two_needs": Act("twice", "Kept both needs"),
    "undone": Act("twice", "Undid a decision"),
    "taken_off_worked": Act("twice", "Worked the deductions into a plan"),
    "taken_back": Act("twice", "Took a deduction back"),
    "wrote_reason": Act("notes", "Wrote a reason"),
    "copied_message": Act("notes", "Copied a message"),
    "note_written": Act("notes", "Wrote a note"),
    "note_taken_back": Act("notes", "Took a note back"),
    "promise_kept": Act("notes", "Kept what a supplier promised"),
    "promise_back": Act("notes", "Took back what a supplier promised"),
    "task_given": Act("tasks", "Gave a task"),
    "task_handed": Act("tasks", "Handed over a task"),
    "task_changed": Act("tasks", "Changed a task"),
    "task_done": Act("tasks", "Completed a task"),
    "exported": Act("files", "Took an Excel file"),
    "dashboard_shown": Act("dashboards", "Changed who sees their dashboard"),
    "report_shown": Act("reports", "Showed a report to everyone as they have it"),
    "report_own": Act("reports", "Took their report back from everyone"),
    "report_off": Act("reports", "Took a report off the list for everyone"),
    "report_back": Act("reports", "Brought a report back for everyone"),
    "asked": Act("refused", "Asked for what their account may not do"),
}


# Why something was refused, by the code of the refusal (`web.Stop`). The words of a refusal itself can name what a file
# holds or what somebody typed, so they stand in no line.
WHY = {
    "wrong": "wrong password", "old": "wrong password", "wait": "too many wrong tries", "new": "not a password to take",
    "new_password": "the temporary password first", "sign_in": "signed out meanwhile", "not_allowed": "not allowed",
    "changed": "somebody else was quicker", "stale": "the plan changed meanwhile", "compare": "to be compared again",
    "busy": "another upload was worked out", "theirs": "files of somebody else waited", "gone": "not there any more",
    "not_yours": "files of somebody else", "cutoff": "the day of the files", "same": "the same as in use",
    "files": "the files", "stopped": "the calculation stopped twice", "fault": "Nexus failed",
    "no_plan": "no plan yet", "steps_pending": "the plan was being worked out",
    "steps_never": "the plan could not be worked out", "working": "the plan was being worked out",
    "decided": "decided already", "not_needed": "nothing to take off", "last": "the last Super Admin",
    "closed": "the account is closed", "open": "the account is open", "own": "one's own account",
    "given": "not with this role", "name": "a name that cannot be taken", "fullName": "no name of the person",
    "email": "no e-mail address", "position": "the position cannot be read",
    "department": "the department cannot be read", "photo": "no photo", "too_large": "too large",
    "too_many": "too many", "had": "had already", "why": "without a reason", "words": "the words", "codes": "the list",
    "choice": "the reason", "orders": "the list", "proof": "without proof", "bad_request": "not readable",
    "method": "not readable", "off": "nothing to take off", "empty": "nothing to show",
    "never": "the plan cannot be worked out again",
    "quantity": "the quantity",
    "month": "the limit of the month", "day": "the limit of a day", "many": "as many files as a day may have",
    "same_row": "the same line twice", "material": "not the same material",
    "same_person": "the person who has it already", "who": "nobody who can sign in", "done": "completed already",
    "not_open": "the assistant is not open for them", "title": "no title", "due": "no day",
    "hand_to": "open tasks that nobody takes",
    "kind": "a kind of file that is not read", "file": "a file that cannot be read", "row": "a day or a quantity",
    "twice": "the same lines twice", "chain": "reduced already", "kept": "more than there is",
}  # fmt: skip


def known(act: str) -> str:
    if act not in ACTS:
        raise ImproperlyConfigured(f"There is no act “{act}”. The list is in team/acts.py.")
    return act
