"""Container health probe of the worker: its own clock must have run a job in the last minutes."""

import os
import sys

sys.path.insert(0, "/app")
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from django.core.cache import cache  # noqa: E402

from apps.core.tasks import HEARTBEAT_KEY  # noqa: E402

try:
    sys.exit(0 if cache.get(HEARTBEAT_KEY) else 1)
except Exception:
    sys.exit(1)
