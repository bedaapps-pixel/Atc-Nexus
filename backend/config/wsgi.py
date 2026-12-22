import os

from django.core.wsgi import get_wsgi_application
from django.urls import get_resolver

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
application = get_wsgi_application()

# Every screen's code is read now, not during the first request that this process answers.
get_resolver().url_patterns  # noqa: B018
