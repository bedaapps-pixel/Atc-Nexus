"""The first question of a page that opens."""

from . import kept
from .views import data_of, me_of
from .web import call


@call("GET", open_to_all=True)
def start(request):
    """All that a page has to know before it asks for its figures, in one answer: who is there (`me`), the plans
    (`data`) and the kept views of every page (`views`). It is asked for before the program is there. Whoever could not
    ask for a part of it by itself does not find it here either."""
    out = {"me": me_of(request), "data": None, "views": None}
    if request.user.is_authenticated and not request.user.must_change and "read" in out["me"]["rights"]:
        out |= {"data": data_of(request), "views": kept.of_every_page(request.user)}
    return out
