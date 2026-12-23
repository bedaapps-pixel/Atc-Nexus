import os

os.environ.update(NEXUS_DEBUG="1", NEXUS_PROXIES="1")  # whatever this computer is set to
from nexus.settings import *  # noqa: F403

PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]  # the tests sign in often
