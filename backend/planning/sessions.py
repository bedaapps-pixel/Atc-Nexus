"""Sessions in the database under the digest of their key, so a copy of the database signs nobody in (p21)."""

import hashlib

from django.contrib.sessions.backends.db import SessionStore as Base
from django.utils import timezone


def digest(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()[:40]


class SessionStore(Base):
    def _get_session_from_db(self):
        row = self.model.objects.filter(session_key=digest(self.session_key), expire_date__gt=timezone.now()).first()
        if row is None:
            self._session_key = None  # an unknown key is dropped, so nobody can choose their own
        return row

    def exists(self, session_key):
        return super().exists(digest(session_key))

    def create_model_instance(self, data):
        row = super().create_model_instance(data)
        row.session_key = digest(row.session_key)
        return row

    def delete(self, session_key=None):
        if key := session_key or self.session_key:
            super().delete(digest(key))
