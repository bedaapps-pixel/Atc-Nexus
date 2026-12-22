import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.accounts.capabilities import Role
from apps.accounts.models import User
from apps.core import monitoring

PASSWORD = "Strong-Pass-2026"


@pytest.fixture(autouse=True)
def _clear_cache(monkeypatch):
    cache.clear()
    monkeypatch.setattr(monitoring, "_paused_until", 0.0)
    yield
    cache.clear()


def make_user(username, role=Role.ENGINEER, must_change=False, grants=(), **extra):
    user = User.objects.create_user(username, PASSWORD, full_name=username.title(), role=role,
                                    must_change_password=must_change, **extra)
    for g in grants:
        user.grants.create(permission=g)
    return user


def signed_in(username, password=PASSWORD):
    client = APIClient()
    response = client.post("/api/v1/auth/login", {"username": username, "password": password}, format="json")
    assert response.status_code == 200, response.content
    return client


@pytest.fixture
def admin(db):
    return make_user("owner", Role.SUPER_ADMIN)


@pytest.fixture
def admin_client(admin):
    return signed_in("owner")
