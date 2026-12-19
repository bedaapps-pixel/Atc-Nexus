"""Database sessions that store only a SHA-256 digest of the cookie key.

A stolen database copy therefore cannot be replayed as a cookie. Each row also
records the user so sessions can be revoked on logout, reset and deactivation.
"""

import hashlib

from django.contrib.sessions.backends.db import SessionStore as DbStore
from django.utils import timezone


def digest(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


class SessionStore(DbStore):
    @classmethod
    def get_model_class(cls):
        from .models import UserSession

        return UserSession

    def _get_session_from_db(self):
        if not self.session_key:
            return None
        try:
            return self.model.objects.get(session_key=digest(self.session_key), expire_date__gt=timezone.now())
        except self.model.DoesNotExist:
            self._session_key = None
            return None

    async def _aget_session_from_db(self):
        if not self.session_key:
            return None
        try:
            return await self.model.objects.aget(
                session_key=digest(self.session_key), expire_date__gt=timezone.now()
            )
        except self.model.DoesNotExist:
            self._session_key = None
            return None

    def exists(self, session_key):
        return self.model.objects.filter(session_key=digest(session_key)).exists()

    async def aexists(self, session_key):
        return await self.model.objects.filter(session_key=digest(session_key)).aexists()

    def create_model_instance(self, data):
        user_id = data.get("_auth_user_id")
        return self.model(
            session_key=digest(self._get_or_create_session_key()),
            session_data=self.encode(data),
            expire_date=self.get_expiry_date(),
            user_id=int(user_id) if user_id else None,
        )

    async def acreate_model_instance(self, data):
        user_id = data.get("_auth_user_id")
        return self.model(
            session_key=digest(await self._aget_or_create_session_key()),
            session_data=self.encode(data),
            expire_date=await self.aget_expiry_date(),
            user_id=int(user_id) if user_id else None,
        )

    def delete(self, session_key=None):
        key = session_key or self.session_key
        if key:
            self.model.objects.filter(session_key=digest(key)).delete()

    async def adelete(self, session_key=None):
        key = session_key or self.session_key
        if key:
            await self.model.objects.filter(session_key=digest(key)).adelete()
