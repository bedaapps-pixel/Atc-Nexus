import os

os.environ.setdefault("NEXUS_DEBUG", "1")
from nexus.settings import *  # noqa: F403

PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]  # the tests sign in often
